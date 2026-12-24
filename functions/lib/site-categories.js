// functions/lib/site-categories.js
// 一个书签可以属于多个分类。
//
// 兼容策略：sites.catelog_id 仍然是「主分类」，负责排序、默认展示、导入导出和扩展同步；
// 附加分类只记在 site_categories 里，首页按分类筛选时用「主分类命中 OR 附加分类命中」。
// 这样老数据、老接口、备份文件都不用迁移，坏一处也不用回滚全站。

import { queryInChunks } from './d1-chunks';

export const MAX_CATEGORIES_PER_SITE = 8;

let ready = false;
let warned = false;

// 多分类是「增强」而不是「必需」：建表/回填任何一步失败都不能拖垮书签主流程，
// 主分类仍然写在 sites.catelog_id 上，页面照常能用。
// 但失败绝不能缓存成"已完成"——那会让多分类在这个 isolate 的整条生命周期里永久失效，
// 只留一行容易被忽略的日志。这里保持 ready=false，下次请求自动重试，日志只报一次。
export async function ensureSiteCategoryTable(env) {
  if (ready) return;

  const statements = [
    env.NAV_DB.prepare(`CREATE TABLE IF NOT EXISTS site_categories (
      site_id INTEGER NOT NULL,
      catelog_id INTEGER NOT NULL,
      create_time TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (site_id, catelog_id)
    )`),
    env.NAV_DB.prepare('CREATE INDEX IF NOT EXISTS idx_site_categories_catalog ON site_categories(catelog_id)'),
  ];

  try {
    // batch 缺失时逐条执行：两条 DDL 都是幂等的，语义等价，只是少一次往返
    if (typeof env.NAV_DB.batch === 'function') await env.NAV_DB.batch(statements);
    else for (const statement of statements) await statement.run();

    // 回填：已有书签把当前 catelog_id 作为初始成员。幂等，冷启动时跑一次即可。
    await env.NAV_DB.prepare(
      `INSERT OR IGNORE INTO site_categories (site_id, catelog_id)
       SELECT id, catelog_id FROM sites WHERE catelog_id IS NOT NULL`
    ).run();
  } catch (error) {
    if (!warned) {
      warned = true;
      console.warn('site_categories init failed, will retry on next request:', error?.message || error);
    }
    return;
  }

  ready = true;
}

/** 归一化分类 id 列表：支持数组或逗号分隔字符串，去重、限量。 */
export function normalizeCategoryIds(input) {
  const raw = Array.isArray(input) ? input : String(input ?? '').split(/[,，\s]+/);
  const seen = new Set();
  const ids = [];

  for (const item of raw) {
    const id = Number(String(item).trim());
    if (!Number.isFinite(id) || id <= 0) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }

  if (ids.length > MAX_CATEGORIES_PER_SITE) {
    return { ok: false, message: `单个书签最多属于 ${MAX_CATEGORIES_PER_SITE} 个分类` };
  }

  return { ok: true, value: ids };
}

/** 批量取每个书签的分类 id 列表。 */
export async function getCategoryIdsBySiteIds(env, siteIds) {
  const ids = [...new Set((siteIds || []).map(Number).filter(Number.isFinite))];
  const map = new Map();
  if (ids.length === 0) return map;

  try {
    await ensureSiteCategoryTable(env);

    // 并发拉取所有块：原来串行 for-await，书签多时首页要多排 N/50 次往返。
    const rows = await queryInChunks(ids, chunk => {
      const placeholders = chunk.map(() => '?').join(',');
      return env.NAV_DB.prepare(
        `SELECT site_id, catelog_id FROM site_categories WHERE site_id IN (${placeholders}) ORDER BY catelog_id ASC`
      ).bind(...chunk).all().then(result => result.results || []);
    }, { label: 'site categories load' });

    rows.forEach(row => {
      const siteId = Number(row.site_id);
      if (!map.has(siteId)) map.set(siteId, []);
      map.get(siteId).push(Number(row.catelog_id));
    });
  } catch (error) {
    console.warn('site_categories read skipped:', error?.message || error);
  }

  return map;
}

/** 覆盖式写入单个书签的分类成员。不存在的分类 id 会被 SELECT 自动跳过。 */
export async function setSiteCategories(env, siteId, categoryIds) {
  try {
    await ensureSiteCategoryTable(env);

    const statements = [env.NAV_DB.prepare('DELETE FROM site_categories WHERE site_id = ?').bind(siteId)];
    for (const catelogId of categoryIds) {
      statements.push(
        env.NAV_DB.prepare(
          'INSERT OR IGNORE INTO site_categories (site_id, catelog_id) SELECT ?, id FROM category WHERE id = ?'
        ).bind(siteId, catelogId)
      );
    }

    await env.NAV_DB.batch(statements);
  } catch (error) {
    console.warn('site_categories write skipped:', error?.message || error);
  }
}

/** 把一批书签的分类成员整体重置为「只属于某个分类」，供批量移分类使用。 */
export async function resetCategoriesForSites(env, siteIds, categoryId) {
  try {
    await ensureSiteCategoryTable(env);

    const statements = [];
    for (let i = 0; i < siteIds.length; i += 50) {
      const chunk = siteIds.slice(i, i + 50);
      const placeholders = chunk.map(() => '?').join(',');
      statements.push(env.NAV_DB.prepare(`DELETE FROM site_categories WHERE site_id IN (${placeholders})`).bind(...chunk));
    }
    for (const siteId of siteIds) {
      statements.push(
        env.NAV_DB.prepare(
          'INSERT OR IGNORE INTO site_categories (site_id, catelog_id) SELECT ?, id FROM category WHERE id = ?'
        ).bind(siteId, categoryId)
      );
    }

    if (statements.length > 0) await env.NAV_DB.batch(statements);
  } catch (error) {
    console.warn('site_categories reset skipped:', error?.message || error);
  }
}

/** 删除书签时清理分类成员。 */
export async function purgeSiteCategories(env, siteIds) {
  const ids = (siteIds || []).map(Number).filter(Number.isFinite);
  if (ids.length === 0) return;

  try {
    await ensureSiteCategoryTable(env);

    const statements = [];
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const placeholders = chunk.map(() => '?').join(',');
      statements.push(env.NAV_DB.prepare(`DELETE FROM site_categories WHERE site_id IN (${placeholders})`).bind(...chunk));
    }

    await env.NAV_DB.batch(statements);
  } catch (error) {
    console.warn('site_categories purge skipped:', error?.message || error);
  }
}

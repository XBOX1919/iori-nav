// functions/lib/site-tags.js
// 书签多标签 + 死链体检结果。
//
// 为什么用独立表而不是给 sites 加一列：
// 1. sites 表被导入导出、浏览器扩展双向同步、首页 SSR 多处读写，加列要同步改十几处；
// 2. 独立表能按标签反查（筛选某个标签下所有书签），加列只能 LIKE 全表扫描；
// 3. 删除书签时由调用方顺带清理关联行，历史数据无需迁移。

import { queryInChunks } from './d1-chunks';

export const MAX_TAGS_PER_SITE = 10;
export const MAX_TAG_LENGTH = 16;

// 系统标签：由程序写入，用户也可以手动加/去。
export const SYSTEM_TAG_DEAD = '死链';
export const SYSTEM_TAG_SKIP = '忽略体检';

// 一个 isolate 内只建一次表；D1 的 IF NOT EXISTS 是幂等的，多 isolate 并发也安全。
let tablesReady = false;

export async function ensureTagTables(env) {
  if (tablesReady) return;

  await env.NAV_DB.batch([
    env.NAV_DB.prepare(`CREATE TABLE IF NOT EXISTS site_tags (
      site_id INTEGER NOT NULL,
      tag TEXT NOT NULL,
      create_time TEXT DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (site_id, tag)
    )`),
    env.NAV_DB.prepare('CREATE INDEX IF NOT EXISTS idx_site_tags_tag ON site_tags(tag)'),
    env.NAV_DB.prepare(`CREATE TABLE IF NOT EXISTS site_health (
      site_id INTEGER NOT NULL,
      scope TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      ok INTEGER NOT NULL DEFAULT 0,
      status INTEGER,
      ms INTEGER,
      level TEXT NOT NULL,
      error TEXT,
      final_url TEXT,
      PRIMARY KEY (site_id, scope)
    )`),
  ]);

  tablesReady = true;
}

// 控制字符会破坏日志与前端渲染；标签本身是短文本，统一按字符白名单清洗。
function sanitizeTag(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
}

/**
 * 归一化标签输入。支持数组，或用中英文逗号/顿号/空格分隔的字符串。
 * 超长或超量的标签直接报错，不做静默截断——静默截断会让用户以为加成功了。
 */
export function normalizeTags(input) {
  if (input === undefined || input === null || input === '') {
    return { ok: true, value: [] };
  }

  const raw = Array.isArray(input)
    ? input
    : String(input).split(/[,，、\s]+/);

  const seen = new Set();
  const tags = [];

  for (const item of raw) {
    const tag = sanitizeTag(item);
    if (!tag) continue;

    if (tag.length > MAX_TAG_LENGTH) {
      return { ok: false, message: `标签「${tag.slice(0, MAX_TAG_LENGTH)}…」超过 ${MAX_TAG_LENGTH} 个字符` };
    }

    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }

  if (tags.length > MAX_TAGS_PER_SITE) {
    return { ok: false, message: `单个书签最多 ${MAX_TAGS_PER_SITE} 个标签` };
  }

  return { ok: true, value: tags };
}

/** 按书签 id 批量取标签，返回 Map<siteId, string[]>。 */
export async function getTagsBySiteIds(env, siteIds) {
  const ids = [...new Set((siteIds || []).map(Number).filter(Number.isFinite))];
  const map = new Map();
  if (ids.length === 0) return map;

  await ensureTagTables(env);

  // 并发拉取所有块（原来是串行 for-await，书签一多就要排十几次往返）。
  const rows = await queryInChunks(ids, chunk => {
    const placeholders = chunk.map(() => '?').join(',');
    return env.NAV_DB.prepare(
      `SELECT site_id, tag FROM site_tags WHERE site_id IN (${placeholders}) ORDER BY tag ASC`
    ).bind(...chunk).all().then(result => result.results || []);
  }, { label: 'site tags load' });

  rows.forEach(row => {
    const siteId = Number(row.site_id);
    if (!map.has(siteId)) map.set(siteId, []);
    map.get(siteId).push(row.tag);
  });

  return map;
}

/** 覆盖式写入单个书签的标签（先删后插，同一 batch 内完成）。 */
export async function setTags(env, siteId, tags) {
  await ensureTagTables(env);

  const statements = [env.NAV_DB.prepare('DELETE FROM site_tags WHERE site_id = ?').bind(siteId)];
  for (const tag of tags) {
    statements.push(
      env.NAV_DB.prepare('INSERT OR IGNORE INTO site_tags (site_id, tag) VALUES (?, ?)').bind(siteId, tag)
    );
  }

  await env.NAV_DB.batch(statements);
}

/** 给一批书签追加同一个标签。 */
export async function addTagToSites(env, siteIds, tag) {
  await ensureTagTables(env);

  const statements = [];
  for (const siteId of siteIds) {
    statements.push(
      env.NAV_DB.prepare('INSERT OR IGNORE INTO site_tags (site_id, tag) VALUES (?, ?)').bind(siteId, tag)
    );
  }

  if (statements.length > 0) await env.NAV_DB.batch(statements);
}

/** 从一批书签上移除同一个标签。 */
export async function removeTagFromSites(env, siteIds, tag) {
  await ensureTagTables(env);

  const statements = [];
  for (let i = 0; i < siteIds.length; i += 50) {
    const chunk = siteIds.slice(i, i + 50);
    const placeholders = chunk.map(() => '?').join(',');
    statements.push(
      env.NAV_DB.prepare(`DELETE FROM site_tags WHERE tag = ? AND site_id IN (${placeholders})`).bind(tag, ...chunk)
    );
  }

  if (statements.length > 0) await env.NAV_DB.batch(statements);
}

/** 删除书签时清理其标签与体检结果。 */
export async function purgeSiteRelations(env, siteIds) {
  await ensureTagTables(env);

  const ids = (siteIds || []).map(Number).filter(Number.isFinite);
  if (ids.length === 0) return;

  const statements = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const placeholders = chunk.map(() => '?').join(',');
    statements.push(env.NAV_DB.prepare(`DELETE FROM site_tags WHERE site_id IN (${placeholders})`).bind(...chunk));
    statements.push(env.NAV_DB.prepare(`DELETE FROM site_health WHERE site_id IN (${placeholders})`).bind(...chunk));
  }

  await env.NAV_DB.batch(statements);
}

/** 全部标签及使用次数，供后台筛选下拉与首页标签云使用。 */
export async function listTagsWithCounts(env) {
  await ensureTagTables(env);

  const { results = [] } = await env.NAV_DB.prepare(
    `SELECT tag, COUNT(*) AS count FROM site_tags GROUP BY tag ORDER BY count DESC, tag ASC`
  ).all();

  return results.map(row => ({ tag: row.tag, count: Number(row.count) }));
}

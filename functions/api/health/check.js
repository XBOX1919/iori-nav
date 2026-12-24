// functions/api/health/check.js
// 国外视角（Worker 侧）链接体检入口。
//
// 国内视角无法由 Worker 代表：Worker 出网在境外，看到的连通性不代表国内用户。
// 国内侧由后台页面在浏览器里探测（no-cors，只能判「有没有 TCP/TLS 握手成功」，拿不到状态码）。
// 两侧结果分别落在 site_health 的 scope='server' / scope='browser' 两行，四象限判读在建站后台完成。
import { isAdminAuthenticated, errorResponse, jsonResponse } from '../../_middleware';
import {
  ensureTagTables,
  addTagToSites,
  getTagsBySiteIds,
  SYSTEM_TAG_DEAD,
  SYSTEM_TAG_SKIP,
} from '../../lib/site-tags';
import { probeBatch, isConfirmedDead, MAX_SITES_PER_REQUEST } from '../../lib/link-health';
import { serverErrorResponse } from '../../lib/utils';

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }
  if (!env.NAV_DB) {
    return errorResponse('NAV_DB binding is missing', 500);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const autoTag = body.autoTag !== false;
    const maxCount = Math.min(
      Math.max(Number(body.limit) || MAX_SITES_PER_REQUEST, 1),
      MAX_SITES_PER_REQUEST
    );

    await ensureTagTables(env);

    let sites = [];

    if (Array.isArray(body.ids) && body.ids.length > 0) {
      const ids = [...new Set(body.ids.map(Number).filter(Number.isFinite))].slice(0, maxCount);
      if (ids.length === 0) return errorResponse('ids 无效', 400);

      const placeholders = ids.map(() => '?').join(',');
      const { results = [] } = await env.NAV_DB.prepare(
        `SELECT id, name, url FROM sites WHERE id IN (${placeholders})`
      ).bind(...ids).all();
      sites = results;
    } else {
      // 游标式全量分批：客户端带上一次的 nextAfterId 继续，天然避开子请求上限。
      const afterId = Number(body.afterId) || 0;
      const { results = [] } = await env.NAV_DB.prepare(
        `SELECT s.id, s.name, s.url FROM sites s
         WHERE s.id > ?
           AND s.id NOT IN (SELECT site_id FROM site_tags WHERE tag = ?)
         ORDER BY s.id ASC LIMIT ?`
      ).bind(afterId, SYSTEM_TAG_SKIP, maxCount).all();
      sites = results;
    }

    if (sites.length === 0) {
      return jsonResponse({
        code: 200,
        data: { checked: 0, results: [], summary: emptySummary(), nextAfterId: null },
      });
    }

    const probes = await probeBatch(sites.map(site => site.url), { concurrency: 6 });

    const checkedAt = new Date().toISOString();
    const statements = [];
    const results = [];
    const deadIds = [];

    sites.forEach((site, index) => {
      const probe = probes[index] || { level: 'error', status: null, ms: 0, error: 'no_result', finalUrl: null };

      statements.push(
        env.NAV_DB.prepare(
          `INSERT INTO site_health (site_id, scope, checked_at, ok, status, ms, level, error, final_url)
           VALUES (?, 'server', ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(site_id, scope) DO UPDATE SET
             checked_at = excluded.checked_at,
             ok = excluded.ok,
             status = excluded.status,
             ms = excluded.ms,
             level = excluded.level,
             error = excluded.error,
             final_url = excluded.final_url`
        ).bind(
          site.id,
          checkedAt,
          probe.level === 'ok' ? 1 : 0,
          probe.status,
          probe.ms,
          probe.level,
          probe.error,
          probe.finalUrl
        )
      );

      results.push({
        id: site.id,
        name: site.name,
        url: site.url,
        level: probe.level,
        status: probe.status,
        ms: probe.ms,
        error: probe.error,
      });

      if (isConfirmedDead(probe.level)) deadIds.push(site.id);
    });

    await env.NAV_DB.batch(statements);

    // 只有「确认死链」（DNS 失败 / 404 / 410 / 空 URL）才自动打标，5xx、超时、403 交给人工判断。
    let tagged = 0;
    if (autoTag && deadIds.length > 0) {
      const tagMap = await getTagsBySiteIds(env, deadIds);
      const targets = deadIds.filter(id => !(tagMap.get(id) || []).includes(SYSTEM_TAG_SKIP));
      if (targets.length > 0) {
        await addTagToSites(env, targets, SYSTEM_TAG_DEAD);
        tagged = targets.length;
      }
    }

    const nextAfterId = sites.length >= maxCount ? sites[sites.length - 1].id : null;

    return jsonResponse({
      code: 200,
      data: {
        checked: sites.length,
        tagged,
        results,
        summary: summarize(results),
        nextAfterId,
      },
    });
  } catch (e) {
    return serverErrorResponse('链接体检失败', e);
  }
}

function emptySummary() {
  return { ok: 0, blocked: 0, error: 0, dead: 0, timeout: 0 };
}

function summarize(results) {
  const summary = emptySummary();
  results.forEach(item => {
    if (summary[item.level] !== undefined) summary[item.level] += 1;
  });
  return summary;
}

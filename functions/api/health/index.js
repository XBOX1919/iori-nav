// functions/api/health/index.js
// 体检结果查询：默认返回出国视角的结果，并按站点名/URL 关联出书签信息。
import { isAdminAuthenticated, errorResponse, jsonResponse } from '../../_middleware';
import { ensureTagTables } from '../../lib/site-tags';

const LEVELS = new Set(['ok', 'blocked', 'error', 'dead', 'timeout']);

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  try {
    await ensureTagTables(env);

    const url = new URL(request.url);
    const scope = url.searchParams.get('scope') === 'browser' ? 'browser' : 'server';
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 200, 1), 500);

    const levelFilter = (url.searchParams.get('level') || '')
      .split(',')
      .map(item => item.trim())
      .filter(item => LEVELS.has(item));

    const where = ['h.scope = ?'];
    const binds = [scope];

    if (levelFilter.length > 0) {
      where.push(`h.level IN (${levelFilter.map(() => '?').join(',')})`);
      binds.push(...levelFilter);
    }

    const sql = `
      SELECT h.site_id AS id, s.name, s.url, s.catelog_name, h.level, h.status, h.ms,
             h.error, h.final_url, h.checked_at
      FROM site_health h
      LEFT JOIN sites s ON s.id = h.site_id
      WHERE ${where.join(' AND ')}
      ORDER BY CASE h.level
        WHEN 'dead' THEN 0 WHEN 'error' THEN 1 WHEN 'timeout' THEN 2 WHEN 'blocked' THEN 3 ELSE 4 END,
        h.checked_at DESC
      LIMIT ?`;

    const { results = [] } = await env.NAV_DB.prepare(sql).bind(...binds, limit).all();

    const summary = { ok: 0, blocked: 0, error: 0, dead: 0, timeout: 0 };
    results.forEach(row => {
      if (summary[row.level] !== undefined) summary[row.level] += 1;
    });

    return jsonResponse({ code: 200, data: { scope, summary, total: results.length, results } });
  } catch (e) {
    return errorResponse(`Failed to load health results: ${e.message}`, 500);
  }
}

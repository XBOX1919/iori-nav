// functions/api/health/browser.js
// 国内视角回写：后台页面在自己的网络里探测后，把「能不能连上」写回 D1。
//
// 浏览器侧只能 no-cors 探测，拿不到状态码，所以这里只有两种结论：
//   ok   = 本地网络能建立连接
//   fail = 本地网络连不上（可能被墙、也可能是死链，需与国外视角合并判读）
import { isAdminAuthenticated, errorResponse, jsonResponse } from '../../_middleware';
import { ensureTagTables } from '../../lib/site-tags';
import { serverErrorResponse } from '../../lib/utils';

const MAX_ITEMS = 200;

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  try {
    const body = await request.json().catch(() => ({}));
    const items = Array.isArray(body.results) ? body.results.slice(0, MAX_ITEMS) : [];
    if (items.length === 0) return errorResponse('results 不能为空', 400);

    await ensureTagTables(env);

    const checkedAt = new Date().toISOString();
    const statements = [];
    let failCount = 0;

    for (const item of items) {
      const id = Number(item?.id);
      if (!Number.isFinite(id)) continue;

      const reachable = item?.reachable === true;
      if (!reachable) failCount += 1;

      const ms = Number(item?.ms);

      statements.push(
        env.NAV_DB.prepare(
          `INSERT INTO site_health (site_id, scope, checked_at, ok, status, ms, level, error, final_url)
           VALUES (?, 'browser', ?, ?, NULL, ?, ?, ?, NULL)
           ON CONFLICT(site_id, scope) DO UPDATE SET
             checked_at = excluded.checked_at,
             ok = excluded.ok,
             ms = excluded.ms,
             level = excluded.level,
             error = excluded.error`
        ).bind(id, checkedAt, reachable ? 1 : 0, Number.isFinite(ms) ? ms : null, reachable ? 'ok' : 'fail', reachable ? null : 'unreachable')
      );
    }

    if (statements.length === 0) return errorResponse('没有可写入的有效结果', 400);

    await env.NAV_DB.batch(statements);

    return jsonResponse({
      code: 200,
      data: { saved: statements.length, ok: statements.length - failCount, fail: failCount },
    });
  } catch (e) {
    return serverErrorResponse('保存国内视角结果失败', e);
  }
}

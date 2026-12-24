// functions/api/tags/index.js
// 标签总览与全局删除。单条书签的标签写入走 /api/config 与 /api/config/batch。
import { isAdminAuthenticated, errorResponse, jsonResponse, markHomeCacheDirty } from '../../_middleware';
import { listTagsWithCounts, normalizeTags, removeTagFromSites, ensureTagTables } from '../../lib/site-tags';
import { serverErrorResponse } from '../../lib/utils';

export async function onRequestGet(context) {
  const { request, env } = context;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  try {
    const tags = await listTagsWithCounts(env);
    return jsonResponse({ code: 200, data: tags });
  } catch (e) {
    return serverErrorResponse('Failed to list tags', e);
  }
}

// 彻底删除一个标签（从所有书签上摘掉）。用于清理误建的标签。
export async function onRequestDelete(context) {
  const { request, env } = context;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  try {
    const url = new URL(request.url);
    const raw = url.searchParams.get('tag');
    const result = normalizeTags([raw]);
    if (!result.ok) return errorResponse(result.message, 400);

    const tag = result.value[0];
    if (!tag) return errorResponse('tag is required', 400);

    await ensureTagTables(env);
    const { results = [] } = await env.NAV_DB.prepare(
      'SELECT site_id FROM site_tags WHERE tag = ?'
    ).bind(tag).all();

    const ids = results.map(row => Number(row.site_id));
    await removeTagFromSites(env, ids, tag);
    await markHomeCacheDirty(env, 'all');

    return jsonResponse({ code: 200, message: '标签已删除', affected: ids.length });
  } catch (e) {
    return serverErrorResponse('Failed to delete tag', e);
  }
}

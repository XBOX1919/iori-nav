// functions/api/config/[id].js
import { isAdminAuthenticated, errorResponse, jsonResponse, normalizeSortOrder, markHomeCacheDirty } from '../../_middleware';
import { serverErrorResponse, buildFaviconUrl, normalizeUrlKey } from '../../lib/utils';
import { findSitesByUrlKeys, isSiteUrlConflict, normalizeStoredBookmarkUrl } from '../../lib/site-url';
import { normalizeBookmarkDesc, normalizeBookmarkLogo, normalizeBookmarkName } from '../../lib/validators';
import { getTagsBySiteIds, normalizeTags, purgeSiteRelations, setTags } from '../../lib/site-tags';
import {
  getCategoryIdsBySiteIds,
  normalizeCategoryIds,
  purgeSiteCategories,
  setSiteCategories,
} from '../../lib/site-categories';


export async function onRequestGet(context) {
  const { request, env, params } = context;
  const id = params.id;
  const { results } = await env.NAV_DB.prepare(`SELECT id, name, url, logo, desc, catelog_id,
    catelog_name, sort_order, is_private, create_time, update_time FROM sites WHERE id = ?`).bind(id).all();
  if (results.length === 0) {
    return errorResponse('config not found', 404);
  }
  const config = results[0];
  
  // 私密站点需要认证才能访问
  if (config.is_private && !(await isAdminAuthenticated(request, env))) {
    return errorResponse('config not found', 404);
  }

  let tags = [];
  try {
    const tagMap = await getTagsBySiteIds(env, [config.id]);
    tags = tagMap.get(Number(config.id)) || [];
  } catch { /* 标签表尚未创建时按空标签返回，不影响主数据 */ }

  let catelogIds = config.catelog_id ? [Number(config.catelog_id)] : [];
  try {
    const categoryMap = await getCategoryIdsBySiteIds(env, [config.id]);
    const merged = categoryMap.get(Number(config.id)) || [];
    if (merged.length > 0) catelogIds = merged;
  } catch { /* 关联表尚未创建时退回主分类 */ }

  return jsonResponse({
    code: 200,
    data: { ...config, tags, catelog_ids: catelogIds }
  });
}

export async function onRequestPut(context) {
  const { request, env, params } = context;
  const id = params.id;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }
  
  try {
    const existing = await env.NAV_DB.prepare('SELECT url, is_private FROM sites WHERE id = ?').bind(id).first();
    if (!existing) {
      return errorResponse('config not found', 404);
    }

    const config = await request.json();
    const { name, url, logo, desc, catelog_id, sort_order, is_private } = config;

    const nameResult = normalizeBookmarkName(name);
    if (!nameResult.ok) return errorResponse(nameResult.message, 400);

    const urlResult = normalizeStoredBookmarkUrl(url);
    if (!urlResult.ok) return errorResponse(urlResult.message, 400);

    const logoResult = normalizeBookmarkLogo(logo, { nullIfEmpty: true });
    if (!logoResult.ok) return errorResponse(logoResult.message, 400);

    const descResult = normalizeBookmarkDesc(desc, { nullIfEmpty: true });
    if (!descResult.ok) return errorResponse(descResult.message, 400);

    // tags 未出现在请求体时不改动已有标签（兼容旧调用方与扩展同步）。
    const tagsProvided = Object.prototype.hasOwnProperty.call(config, 'tags');
    const tagsResult = tagsProvided ? normalizeTags(config.tags) : { ok: true, value: null };
    if (!tagsResult.ok) return errorResponse(tagsResult.message, 400);

    const sanitizedName = nameResult.value;
    const sanitizedUrl = urlResult.value;
    let sanitizedLogo = logoResult.value;
    const sanitizedDesc = descResult.value;
    const sortOrderValue = normalizeSortOrder(sort_order);

    // 多分类：catelog_ids 的第一个是主分类。只传 catelog_id 的旧调用照常可用。
    const rawCatelogIds = config.catelog_ids ?? config.catelogIds ?? catelog_id;
    const catIdsResult = normalizeCategoryIds(rawCatelogIds);
    if (!catIdsResult.ok) return errorResponse(catIdsResult.message, 400);

    const categoryIds = catIdsResult.value;
    if (categoryIds.length === 0) {
      return errorResponse('Catelog is required', 400);
    }
    const primaryCategoryId = categoryIds[0];

    // 原样提交时保留历史原文和键（包括 NULL）。显式修正默认端口、空格等也要落库。
    const isUrlChanged = url !== existing.url && sanitizedUrl !== existing.url;
    const urlKey = isUrlChanged ? normalizeUrlKey(sanitizedUrl) : null;
    if (isUrlChanged) {
      const matches = await findSitesByUrlKeys(env.NAV_DB, [urlKey], id);
      if (matches.has(urlKey)) {
        return errorResponse('该 URL 已存在，请勿重复添加', 409);
      }
    }

    const iconAPI = env.ICON_API || 'https://faviconsnap.com/api/favicon?url=';
    sanitizedLogo = buildFaviconUrl(sanitizedUrl, sanitizedLogo, iconAPI);

    const categoryResult = await env.NAV_DB.prepare('SELECT is_private FROM category WHERE id = ?').bind(primaryCategoryId).first();
    if (!categoryResult) {
      return errorResponse('Category not found.', 400);
    }

    // If category is private, force site to be private
    let finalIsPrivate = is_private ? 1 : 0;
    if (categoryResult.is_private === 1) {
      finalIsPrivate = 1;
    }

    const update = await env.NAV_DB.prepare(`
      UPDATE sites
      SET name = ?, logo = ?, desc = ?, catelog_id = c.id, catelog_name = c.catelog, sort_order = ?,
        is_private = MAX(?, COALESCE(c.is_private, 0)),
        ${isUrlChanged ? 'url = ?, url_key = ?,' : ''} update_time = CURRENT_TIMESTAMP
      FROM category c WHERE sites.id = ? AND sites.url = ? AND c.id = ?
    `).bind(sanitizedName, sanitizedLogo, sanitizedDesc,
      sortOrderValue, finalIsPrivate, ...(isUrlChanged ? [sanitizedUrl, urlKey] : []), id, existing.url, primaryCategoryId).run();
    if (update.meta?.changes === 0) return errorResponse('书签已变化，请刷新后重试', 409);

    await setSiteCategories(env, id, categoryIds);

    if (tagsResult.value !== null) {
      await setTags(env, id, tagsResult.value);
    }

    const dirtyScope = (existing.is_private === 1 && finalIsPrivate === 1) ? 'private' : 'all';
    await markHomeCacheDirty(env, dirtyScope);

    return jsonResponse({
      code: 200,
      message: 'Config updated successfully',
      update
    });
  } catch (e) {
    if (isSiteUrlConflict(e)) return errorResponse('该 URL 已存在，请勿重复添加', 409);
    return serverErrorResponse('Failed to update config', e);
  }
}

export async function onRequestDelete(context) {
  const { request, env, params } = context;
  const id = params.id;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  try {
    const existing = await env.NAV_DB.prepare('SELECT id, is_private FROM sites WHERE id = ?').bind(id).first();
    if (!existing) {
      return errorResponse('config not found', 404);
    }

    const del = await env.NAV_DB.prepare('DELETE FROM sites WHERE id = ?').bind(id).run();

    // 关联表不留孤儿行，否则删掉的死链会一直被统计进标签计数。
    try {
      await purgeSiteRelations(env, [id]);
      await purgeSiteCategories(env, [id]);
    } catch { /* 关联表不存在时忽略 */ }

    await markHomeCacheDirty(env, existing.is_private ? 'private' : 'all');

    return jsonResponse({
      code: 200,
      message: 'Config deleted successfully',
      del
    });
  } catch (e) {
    return serverErrorResponse('Failed to delete config', e);
  }
}

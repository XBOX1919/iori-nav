// functions/api/config/index.js
import { isAdminAuthenticated, errorResponse, jsonResponse, normalizeSortOrder, markHomeCacheDirty } from '../../_middleware';
import { serverErrorResponse, escapeLikePattern, buildFaviconUrl, normalizeUrlKey, parsePagination } from '../../lib/utils';
import { findSitesByUrlKeys, isSiteUrlConflict, normalizeStoredBookmarkUrl } from '../../lib/site-url';
import { normalizeBookmarkDesc, normalizeBookmarkLogo, normalizeBookmarkName } from '../../lib/validators';
import { getTagsBySiteIds, normalizeTags, setTags } from '../../lib/site-tags';
import {
  getCategoryIdsBySiteIds,
  normalizeCategoryIds,
  setSiteCategories,
} from '../../lib/site-categories';

const MAX_CONFIG_SEARCH_KEYWORD_LENGTH = 100;
const MAX_PUBLIC_PAGE_SIZE = 200;
const MAX_ADMIN_PAGE_SIZE = 10000;

export async function onRequestGet(context) {
  const { request, env } = context;

  const url = new URL(request.url);
  const catalog = url.searchParams.get('catalog');
  const catalogId = url.searchParams.get('catalogId');
  const keyword = (url.searchParams.get('keyword') || '').trim();

  if (keyword.length > MAX_CONFIG_SEARCH_KEYWORD_LENGTH) {
    return errorResponse(`搜索关键词不能超过 ${MAX_CONFIG_SEARCH_KEYWORD_LENGTH} 个字符`, 400);
  }

  const isAuthenticated = await isAdminAuthenticated(request, env);
  const includePrivate = isAuthenticated ? 1 : 0;
  // 与 categories/index.js 一致：管理员可一次拉全量（后台「全部」与跨页拖拽排序依赖），匿名仍限 200
  const maxPageSize = isAuthenticated ? MAX_ADMIN_PAGE_SIZE : MAX_PUBLIC_PAGE_SIZE;
  const { page, pageSize, offset } = parsePagination(url.searchParams, { maxPageSize });

  try {
    // 基础查询：不再关联 category，直接查 sites 表，提高性能
    // 注意：始终筛选 (is_private = 0 OR includePrivate = 1)
    let queryBase = `FROM sites s WHERE (s.is_private = 0 OR ? = 1)`;
    let queryBindParams = [includePrivate];

    if (catalogId) {
      queryBase += ` AND s.catelog_id = ?`;
      queryBindParams.push(catalogId);
    } else if (catalog) {
      queryBase += ` AND s.catelog_name = ?`;
      queryBindParams.push(catalog);
    }

    if (keyword) {
      const escaped = escapeLikePattern(keyword);
      queryBase += ` AND (name LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\' OR catelog_name LIKE ? ESCAPE '\\' OR s.desc LIKE ? ESCAPE '\\')`;
      queryBindParams.push(`%${escaped}%`, `%${escaped}%`, `%${escaped}%`, `%${escaped}%`);
    }

    const query = `SELECT id, name, url, logo, desc, catelog_id, catelog_name, sort_order, is_private,
      create_time, update_time ${queryBase} ORDER BY sort_order ASC, create_time DESC LIMIT ? OFFSET ?`;
    const countQuery = `SELECT COUNT(*) as total ${queryBase}`;

    // 列表与总数互不依赖，并行执行省一次 D1 往返
    const fullBindParams = [...queryBindParams, pageSize, offset];
    const [{ results }, countResult] = await Promise.all([
      env.NAV_DB.prepare(query).bind(...fullBindParams).all(),
      env.NAV_DB.prepare(countQuery).bind(...queryBindParams).first(),
    ]);
    const total = countResult ? countResult.total : 0;

    // 标签走独立表：这里只追加一次按 id 批量取标签的查询，再在 JS 里合并，
    // 不动上面的主查询，避免影响已有的分页/搜索/隐私过滤语义。
    let data = results;
    if (results.length > 0) {
      try {
        const tagMap = await getTagsBySiteIds(env, results.map(row => row.id));
        data = results.map(row => ({ ...row, tags: tagMap.get(Number(row.id)) || [] }));
      } catch {
        data = results.map(row => ({ ...row, tags: [] }));
      }

      // 多分类：附加分类同理由关联表补一次，并在 JS 里拼成 [{id,name}] 方便后台直接渲染。
      try {
        const [categoryMap, nameMap] = await Promise.all([
          getCategoryIdsBySiteIds(env, results.map(row => row.id)),
          env.NAV_DB.prepare('SELECT id, catelog FROM category').all(),
        ]);
        const names = new Map(
          (nameMap.results || []).map(row => [Number(row.id), row.catelog])
        );

        data = data.map(row => {
          const ids = categoryMap.get(Number(row.id)) || [];
          const merged = ids.length > 0 ? ids : (row.catelog_id ? [Number(row.catelog_id)] : []);
          return {
            ...row,
            catelog_ids: merged,
            categories: merged.map(id => ({ id, name: names.get(id) || `分类 #${id}` })),
          };
        });
      } catch {
        data = data.map(row => ({
          ...row,
          catelog_ids: row.catelog_id ? [Number(row.catelog_id)] : [],
          categories: row.catelog_id ? [{ id: Number(row.catelog_id), name: row.catelog_name || '' }] : [],
        }));
      }

      // 死链标：以体检结果为准（site_health 里 scope=server、level=dead），
      // 标签只作为兜底，这样即使标签写入失败，卡片上也能看到红色「死链」。
      let deadIds = new Set();
      try {
        const ids = data.map(row => Number(row.id)).filter(Number.isFinite);
        if (ids.length > 0) {
          const placeholders = ids.map(() => '?').join(',');
          const { results: deadRows = [] } = await env.NAV_DB.prepare(
            `SELECT site_id FROM site_health WHERE scope = 'server' AND level = 'dead' AND site_id IN (${placeholders})`
          ).bind(...ids).all();
          deadIds = new Set(deadRows.map(row => Number(row.site_id)));
        }
      } catch {
        deadIds = new Set();
      }

      data = data.map(row => ({
        ...row,
        is_dead: deadIds.has(Number(row.id))
          || (Array.isArray(row.tags) && row.tags.includes('死链')),
      }));
    }

    return jsonResponse({
      code: 200,
      data,
      total,
      page,
      pageSize
    });
  } catch (e) {
    return serverErrorResponse('Failed to fetch config data', e);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  
  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  try {
    const config = await request.json();
    const { name, url, logo, desc, catelogId, sort_order, is_private } = config;
    const iconAPI = env.ICON_API || 'https://faviconsnap.com/api/favicon?url=';

    const nameResult = normalizeBookmarkName(name);
    if (!nameResult.ok) return errorResponse(nameResult.message, 400);

    const urlResult = normalizeStoredBookmarkUrl(url);
    if (!urlResult.ok) return errorResponse(urlResult.message, 400);

    const logoResult = normalizeBookmarkLogo(logo, { nullIfEmpty: true });
    if (!logoResult.ok) return errorResponse(logoResult.message, 400);

    const descResult = normalizeBookmarkDesc(desc, { nullIfEmpty: true });
    if (!descResult.ok) return errorResponse(descResult.message, 400);

    const tagsResult = normalizeTags(config.tags);
    if (!tagsResult.ok) return errorResponse(tagsResult.message, 400);

    const sanitizedName = nameResult.value;
    const sanitizedUrl = urlResult.value;
    let sanitizedLogo = logoResult.value;
    const sanitizedDesc = descResult.value;
    const sortOrderValue = normalizeSortOrder(sort_order);

    // 多分类：catelog_ids 的第一个是主分类，其余作为附加成员。
    const rawCatelogIds = config.catelog_ids ?? config.catelogIds ?? catelogId;
    const catIdsResult = normalizeCategoryIds(rawCatelogIds);
    if (!catIdsResult.ok) return errorResponse(catIdsResult.message, 400);

    const categoryIds = catIdsResult.value;
    if (categoryIds.length === 0) {
      return errorResponse('Catelog is required', 400);
    }
    const primaryCategoryId = categoryIds[0];

    // 主分类必须存在；附加分类由 site_categories 的 INSERT ... SELECT 自动跳过不存在的 id。
    const categoryResult = await env.NAV_DB.prepare('SELECT id FROM category WHERE id = ?').bind(primaryCategoryId).first();
    if (!categoryResult) {
      return errorResponse('Category not found.', 400);
    }

    const isPrivateValue = is_private ? 1 : 0;

    const urlKey = normalizeUrlKey(sanitizedUrl);
    const matches = await findSitesByUrlKeys(env.NAV_DB, [urlKey]);
    if (matches.has(urlKey)) {
      return errorResponse('该 URL 已存在，请勿重复添加', 409);
    }

    sanitizedLogo = buildFaviconUrl(sanitizedUrl, sanitizedLogo, iconAPI);

    const insert = await env.NAV_DB.prepare(`
      INSERT INTO sites (name, url, logo, desc, catelog_id, catelog_name, sort_order, is_private, url_key)
      SELECT ?, ?, ?, ?, id, catelog, ?, MAX(?, COALESCE(is_private, 0)), ?
      FROM category WHERE id = ?
    `).bind(sanitizedName, sanitizedUrl, sanitizedLogo, sanitizedDesc, sortOrderValue,
      isPrivateValue, urlKey, primaryCategoryId).run();
    if (insert.meta?.changes === 0) return errorResponse('Category not found or changed.', 409);

    const newSiteId = insert.meta?.last_row_id;
    if (newSiteId) {
      await setSiteCategories(env, newSiteId, categoryIds);
      if (tagsResult.value.length > 0) {
        await setTags(env, newSiteId, tagsResult.value);
      }
    }

    // 分类可能在预检后改变隐私状态；用全量标记避免按过期状态漏刷公开首页缓存。
    await markHomeCacheDirty(env, 'all');

    return jsonResponse({
      code: 201,
      message: 'Config created successfully',
      insert
    }, 201);
  } catch (e) {
    if (isSiteUrlConflict(e)) return errorResponse('该 URL 已存在，请勿重复添加', 409);
    return serverErrorResponse('Failed to create config', e);
  }
}

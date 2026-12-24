// functions/index.js
import { isAdminAuthenticated, getHomeCacheKey, getHomeStaleCacheKey, clearHomeCacheDirtyIfValue, markHomeCacheDirty, getHomeCacheDirtyValue, getGraphCacheGeneration, writeHomeCacheIfUnchanged, readHomeEdgeCache, writeHomeEdgeCache } from './_middleware';
import { FONT_MAP, HOME_STALE_CACHE_TTL } from './constants';
import { escapeHTML, sanitizeUrl, getStyleStr, sanitizeStyleColor } from './lib/utils';
import { getSettingsKeys, parseSettings } from './lib/settings-parser';
import { renderHorizontalMenu } from './lib/menu-renderer';
import { renderSearchBox } from './lib/search-renderer';
import { renderSiteCards, renderEmptyState } from './lib/card-renderer';
import { groupSitesByCategory, renderHomeSections } from './lib/home-groups';
import { buildCardHydrationState } from './lib/card-model';
import { ensureSchemaReady } from './lib/schema-migration';
import { resolveWallpaperUrl } from './lib/wallpaper-defaults';
import { withD1Retry } from './lib/db-retry';
import {
  ensureSiteCategoryTable,
  getCategoryIdsBySiteIds,
} from './lib/site-categories';
// 外观（主题/列数/风格类名）、分类树与侧栏分别拆到独立模块，onRequest 只留编排。
import {
  sanitizeBackgroundUrl,
  getThemeClasses,
  normalizeCssPixelValue,
  buildCardGridLayout,
} from './lib/home-layout';
import {
  buildCategoryTree,
  resolveCatalogId,
  collectCategoryAndDescendantIds,
  buildSiteIdsByCategory,
} from './lib/home-categories';
import { renderRail, renderHorizontalAllLink } from './lib/home-rail';

// 首页兜底快照：数据库抖动 / 免费额度打满 / 渲染查询失败时，用它保证页面仍可打开。
// 只读不写失败不影响主流程，读不到就交给上层按原来的错误路径处理。
async function readStaleHomeHtml(env, scope) {
  try {
    return await env.NAV_AUTH.get(getHomeStaleCacheKey(scope));
  } catch (e) {
    console.warn('Failed to read home stale snapshot:', e);
    return null;
  }
}

function buildStaleHomeResponse(staleHtml, isAuthenticated) {
  return new Response(staleHtml, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // 兜底页不进入浏览器/CDN 长缓存，避免故障恢复后还继续命中旧页面
      'Cache-Control': isAuthenticated ? 'private, no-store, max-age=0' : 'public, max-age=0, must-revalidate',
      'X-Cache': 'STALE',
      'X-Degraded': '1',
      'Retry-After': '60',
    },
  });
}

// 模板内容在 Worker 运行时实例生命周期内不变（部署会替换实例），缓存避免每次 MISS 重复 ASSETS.fetch
let cachedTemplateHtml = null;
async function getTemplateHtml(env, requestUrl) {
  if (cachedTemplateHtml !== null) return cachedTemplateHtml;
  const res = await env.ASSETS.fetch(new URL('/index.html', requestUrl));
  cachedTemplateHtml = await res.text();
  return cachedTemplateHtml;
}

export async function onRequest(context) {
  const { request, env } = context;

  const isAuthenticated = await isAdminAuthenticated(request, env);

  // === 1. 缓存检查 ===
  const url = new URL(request.url);
  const isHomePage = url.pathname === '/' && !url.search;
  const cacheScope = isAuthenticated ? 'private' : 'public';
  const cookies = request.headers.get('Cookie') || '';
  // 旧版本用这两个 cookie 让前端触发一次缓存刷新，现在没有任何写入路径了；
  // 保留读取分支只为清掉老浏览器里残留的值，可以随下次大版本一起移除。
  const hasLegacyStaleCookie = cookies.includes('iori_cache_stale=1');
  const hasPublicStaleCookie = hasLegacyStaleCookie || cookies.includes('iori_cache_public_stale=1');
  const hasPrivateStaleCookie = hasLegacyStaleCookie || cookies.includes('iori_cache_private_stale=1');
  // 匿名首页边缘缓存（见 _middleware.js readHomeEdgeCache）：只服务没有 admin_session cookie
  // 的匿名访客；带登录态（哪怕 session 可能已过期）的请求一律现场判断权限与私密内容。
  const canUseEdgeCache = isHomePage && !isAuthenticated
    && !cookies.includes('admin_session=')
    && !hasLegacyStaleCookie && !hasPublicStaleCookie;
  let shouldClearCookie = false;
  let cacheDirty = false;
  let cacheDirtyValue = null;
  let cacheGeneration = null;

  // === 1a. 边缘缓存命中：同一机房 30 秒内的重复匿名访问不再读 KV / D1 ===
  if (canUseEdgeCache) {
    const edgeHtml = await readHomeEdgeCache('public');
    if (edgeHtml) {
      return new Response(edgeHtml, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          // 浏览器每次回源校验；30 秒 TTL 只约束 Workers 边缘缓存本身
          'Cache-Control': 'public, max-age=0, must-revalidate',
          'X-Cache': 'EDGE-HIT',
        },
      });
    }
  }

  if (isHomePage) {
    if (isAuthenticated && (hasPublicStaleCookie || hasPrivateStaleCookie)) {
      if (hasPublicStaleCookie && hasPrivateStaleCookie) {
        await markHomeCacheDirty(env, 'all');
      } else if (hasPublicStaleCookie) {
        await markHomeCacheDirty(env, 'public');
      } else {
        await markHomeCacheDirty(env, 'private');
      }
      shouldClearCookie = true;
    }

    // generation 来自 D1，必须在 schema 就绪后读取；KV 只保存按版本隔离的 HTML。
    // 不把 generation 放进 KV，否则冷缓存的负缓存会阻止立即读回新 token。
    let cachedHtml = null;
    try {
      [cacheDirtyValue, cacheGeneration] = await Promise.all([
        getHomeCacheDirtyValue(env, cacheScope),
        ensureSchemaReady(env).then(() => getGraphCacheGeneration(env)),
      ]);
      if (cacheGeneration !== null) {
        cachedHtml = await env.NAV_AUTH.get(getHomeCacheKey(cacheScope, cacheGeneration));
      }
    } catch (e) {
      // 任一读失败都走 MISS 且跳过回填，避免把未知版本或未知 dirty 状态当作 HIT。
      console.warn('Failed to read home cache:', e);
      cachedHtml = null;
      cacheDirtyValue = null;
      cacheGeneration = null;
    }
    cacheDirty = !!cacheDirtyValue;

    if (!cacheDirty && cachedHtml) {
      const response = new Response(cachedHtml, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': isAuthenticated ? 'private, no-store, max-age=0' : 'public, max-age=0, must-revalidate',
          'X-Cache': 'HIT',
        }
      });

      if (shouldClearCookie) {
        response.headers.append('Set-Cookie', 'iori_cache_stale=; Path=/; Max-Age=0; SameSite=Lax');
        response.headers.append('Set-Cookie', 'iori_cache_public_stale=; Path=/; Max-Age=0; SameSite=Lax');
        response.headers.append('Set-Cookie', 'iori_cache_private_stale=; Path=/; Max-Age=0; SameSite=Lax');
      }

      // 匿名 HIT 顺手回填边缘缓存，后续同一机房的访问可以直接走边缘命中
      if (canUseEdgeCache) {
        context.waitUntil(writeHomeEdgeCache('public', cachedHtml));
      }

      return response;
    }
  }

  // === 2. 并行执行数据库查询 + 模板获取 ===
  // icon：分类自定义图标（category-icons.js 里的 key），为空时前台按分类名关键词自动匹配
  const categoryQuery = isAuthenticated
    ? 'SELECT id, catelog, sort_order, parent_id, is_private, icon FROM category ORDER BY sort_order ASC, id ASC'
    : 'SELECT id, catelog, sort_order, parent_id, icon FROM category WHERE is_private = 0 ORDER BY sort_order ASC, id ASC';

  const settingsKeys = getSettingsKeys();
  const settingsPlaceholders = settingsKeys.map(() => '?').join(',');
  // sort_order 仅用于 ORDER BY，不参与 SELECT（SQLite 允许）；前端不使用该字段。
  // 匿名与管理员拆成两条查询：匿名写死 `is_private = 0` 才能走 (is_private, sort_order)
  // 联合索引同时完成过滤与排序；原来的 `(is_private = 0 OR ? = 1)` 带参数 OR 条件
  // 会让 SQLite 退回整表扫描 + 临时排序。
  // 隐私语义不变：NULL 在两种写法里都不算公开（`NULL = 0` 为 NULL，不满足条件）。
  const sitesQuery = isAuthenticated
    ? 'SELECT id, name, url, logo, desc, catelog_id, catelog_name FROM sites ORDER BY sort_order ASC, create_time DESC'
    : 'SELECT id, name, url, logo, desc, catelog_id, catelog_name FROM sites WHERE is_private = 0 ORDER BY sort_order ASC, create_time DESC';

  // 设置随首页 HTML 一起缓存；查询失败交给中间件，避免缓存不完整页面。
  // D1 瞬时错误在这里重试两次：免费版并发上来以后偶发的限流/内部抖动重试即可恢复。
  let renderInputs;
  try {
    renderInputs = await withD1Retry(
      () => Promise.all([
        env.NAV_DB.prepare(categoryQuery).all(),
        env.NAV_DB.prepare(`SELECT key, value FROM settings WHERE key IN (${settingsPlaceholders})`).bind(...settingsKeys).all(),
        env.NAV_DB.prepare(sitesQuery).all(),
        getTemplateHtml(env, request.url)
      ]),
      { label: 'home-render', retries: 2 }
    );
  } catch (error) {
    // 重试后仍失败：首页（含 ?catalog= 直达链接）优先返回上一次成功渲染的快照，
    // 让访问者能打开页面；拿不到快照才把错误继续抛给中间件（由它统一出 500 并带 errorId）。
    if (url.pathname === '/') {
      const staleHtml = await readStaleHomeHtml(env, cacheScope);
      if (staleHtml) {
        console.error('Home render failed, serving stale snapshot:', error?.message || error);
        return buildStaleHomeResponse(staleHtml, isAuthenticated);
      }
    }
    throw error;
  }

  const [categoriesResult, settingsResult, sitesResult, templateHtml] = renderInputs;

  // === 3. 处理分类结果 — 构建分类树 ===
  const {
    categories,
    categoryMap,
    categoryIdMap,
    rootCategories,
    categoryPathMap,
  } = buildCategoryTree(categoriesResult.results || []);

  // === 4. 解析设置 ===
  const S = parseSettings(settingsResult.results || settingsResult);

  // === 5. 处理站点结果 ===
  let allSites = sitesResult.results || [];

  // 多分类：一个书签可以出现在多个分类下。这里补成员关系与分类名，
  // 让「按分类筛选」和「卡片上展示多个分类」都只依赖这一份数据。
  // 首页不再渲染标签（标签只做死链/忽略体检这类系统标记），所以省掉了原来那次
  // 按 id 批量取标签的查询 —— 每个书签 50 个一档，书签多了就是十几次串行往返。
  if (allSites.length > 0) {
    try {
      await ensureSiteCategoryTable(env);
      const membership = await getCategoryIdsBySiteIds(env, allSites.map(site => site.id));
      allSites = allSites.map(site => {
        const ids = membership.get(Number(site.id)) || [];
        const merged = ids.length > 0 ? ids : (site.catelog_id ? [Number(site.catelog_id)] : []);
        const names = merged
          .map(id => categoryMap.get(id)?.catelog)
          .filter(Boolean);
        return {
          ...site,
          categoryIds: merged,
          categoryNames: names,
          categoryPath: categoryPathMap.get(merged[0]) || site.catelog_name || '',
        };
      });
    } catch {
      allSites = allSites.map(site => ({
        ...site,
        categoryIds: site.catelog_id ? [Number(site.catelog_id)] : [],
        categoryNames: site.catelog_name ? [site.catelog_name] : [],
      }));
    }
  }

  // === 6. 确定目标分类 ===
  const catalogIndex = { categoryMap, categoryIdMap };
  const requestedCatalogValue = (url.searchParams.get('catalog') || '').trim();
  let requestedCatalogId = resolveCatalogId(requestedCatalogValue, catalogIndex);

  // 共享首页缓存仅基于稳定的默认分类渲染，避免用户的 iori_last_category
  // 影响公共 KV HTML。记住上次分类的恢复逻辑仅在前端执行。
  if (!requestedCatalogValue) {
    const defaultCat = (S.home_default_category || '').trim();
    requestedCatalogId = resolveCatalogId(defaultCat, catalogIndex, { allowName: true });
  }

  let targetCategoryIds = [];
  let currentCatalogName = '';
  const catalogExists = requestedCatalogId !== null;

  if (catalogExists) {
    const requestedCategory = categoryMap.get(requestedCatalogId);
    currentCatalogName = requestedCategory.catelog;
    // 选中父分类时把子分类的书签一起带出来：块内按子分类标签切换，
    // 否则「点父分类」只会剩父分类直挂的几本书签，块头的标签行也会消失。
    targetCategoryIds.push(...collectCategoryAndDescendantIds(requestedCategory));
  }

  const sites = targetCategoryIds.length > 0
    ? allSites.filter(site => {
        const ids = Array.isArray(site.categoryIds) && site.categoryIds.length > 0
          ? site.categoryIds
          : [Number(site.catelog_id)];
        return targetCategoryIds.some(id => ids.includes(Number(id)));
      })
    : allSites;

  // === 7. 壁纸处理 ===
  // 自定义壁纸优先；留空时使用当前桌面卡片风格的默认壁纸
  const resolvedWallpaperUrl = resolveWallpaperUrl(S.layout_custom_wallpaper, S.layout_card_style);
  const isCustomWallpaper = Boolean(resolvedWallpaperUrl);
  const themeClass = isCustomWallpaper ? 'custom-wallpaper' : '';

  // === 8. 计算主题样式 ===
  const themeClasses = getThemeClasses(isCustomWallpaper);
  const { headerClass, containerClass, titleColorClass, subTextColorClass } = themeClasses;

  // === 9. 生成导航 HTML ===
  const horizontalAllLink = renderHorizontalAllLink(catalogExists);
  const horizontalCatalogMarkup = horizontalAllLink + renderHorizontalMenu(rootCategories, currentCatalogName);
  // 左侧栏：图标 + 文字。父子层级、计数、选中态都在 home-rail 里统一处理。
  const siteIdsByCategory = buildSiteIdsByCategory(allSites);
  const catalogLinkMarkup = renderRail(rootCategories, {
    requestedCatalogId,
    catalogExists,
    siteIdsByCategory,
  });

  // === 10. 计算 Grid 列数与图标尺寸 ===
  // 列数档位、窄屏自动降级（md≤3 / lg≤5 / xl 用满）、风格类名都在 home-layout 里。
  const { gridClass, desktopIconSize, mobileIconSize } = buildCardGridLayout(S);

  // === 11. 生成首页分组区块 ===

  // === 11b. 生成首页分组区块 ===
  // 每个分类一块白卡（块头：主色竖条 + 分类名 + 数量），块内是紧凑卡片网格。
  // 卡片序号跨分组累计：只有整页前 8 张首屏图标拿 fetchpriority="high"，其余懒加载。
  const siteGroups = groupSitesByCategory(sites, rootCategories);
  let renderedCardCount = 0;
  let sitesGridMarkup = sites.length > 0
    ? renderHomeSections(siteGroups, gridClass, groupSites => {
        const groupMarkup = renderSiteCards(groupSites, S, { startIndex: renderedCardCount });
        renderedCardCount += groupSites.length;
        return groupMarkup;
      }, {
        activeCatalogId: catalogExists ? String(requestedCatalogId) : '',
      })
    : renderEmptyState(categories.length, S.home_hide_admin);
  // 前端按需重渲染时要用的分组骨架（暴露 id / 名称 / 子分类，站点数据继续走 IORI_SITES）。
  // 子分类书签归到根分类块，所以还要给前端一份「子 → 父」映射，让分组规则与 SSR 完全一致。
  const groupsJson = JSON.stringify(siteGroups.map(group => ({
    id: group.id,
    name: group.name,
    directCount: group.directCount || 0,
    children: group.children || [],
  }))).replace(/</g, '\\u003c');
  const categoryParentsJson = JSON.stringify(
    categories.reduce((acc, cat) => {
      acc[cat.id] = cat.parent_id || 0;
      return acc;
    }, {})
  ).replace(/</g, '\\u003c');

  // === 12. 计算文本和统计信息 ===
  const headingPlainText = currentCatalogName ? `${currentCatalogName} · ${sites.length} 个书签` : `全部收藏 · ${sites.length} 个书签`;
  const headingText = escapeHTML(headingPlainText);
  const headingDefaultAttr = escapeHTML(headingPlainText);
  const headingActiveAttr = catalogExists ? escapeHTML(currentCatalogName) : '';
  const submissionEnabled = String(env.ENABLE_PUBLIC_SUBMISSION) === 'true';
  const submissionClass = submissionEnabled ? '' : '!hidden';
  const siteName = S.home_site_name || env.SITE_NAME || '灰色轨迹';
  const siteDescription = S.home_site_description || env.SITE_DESCRIPTION || '一个优雅、快速、易于部署的书签（网址）收藏与分享平台，完全基于 Cloudflare 全家桶构建';
  const footerText = S.home_footer_text || env.FOOTER_TEXT || '曾梦想仗剑走天涯';
  const titleStyle = getStyleStr(S.home_title_size, S.home_title_color, S.home_title_font);
  const subtitleStyle = getStyleStr(S.home_subtitle_size, S.home_subtitle_color, S.home_subtitle_font);
  const statsStyle = getStyleStr(S.home_stats_size, S.home_stats_color, S.home_stats_font);
  const hitokotoStyle = getStyleStr(S.home_hitokoto_size, S.home_hitokoto_color, S.home_hitokoto_font);
  const hitokotoContent = S.home_hide_hitokoto ? '' : '疏影横斜水清浅,暗香浮动月黄昏。';
  const shouldRenderStatsRow = !S.home_hide_stats || !S.home_hide_hitokoto;
  const statsRowPyClass = shouldRenderStatsRow ? 'my-8' : 'hidden';
  const statsRowHiddenClass = shouldRenderStatsRow ? '' : 'hidden';

  // === 13. 搜索框 ===
  const searchBox = renderSearchBox(S, themeClasses);

  // === 14. Header HTML ===
  const safeSiteName = escapeHTML(siteName);
  const safeSiteDesc = escapeHTML(siteDescription);
  const horizontalTitleHtml = S.layout_hide_title ? '' : `<h1 class="text-3xl md:text-4xl font-bold tracking-tight mb-3 ${titleColorClass}" ${titleStyle}>${safeSiteName}</h1>`;
  const horizontalSubtitleHtml = S.layout_hide_subtitle ? '' : `<p class="${subTextColorClass} opacity-90 text-sm md:text-base" ${subtitleStyle}>${safeSiteDesc}</p>`;
  // S.home_category_position 已由 parseSettings 归一化过（含 above_description → top 的遗留映射，
  // 以及缺失值按 layout_menu_layout 回填），这里直接使用，不再维护第二份同样的规则。
  const categoryPosition = S.home_category_position;
  const isHorizontalCategoryLayout = categoryPosition !== 'left';
  const categoryFlow = S.home_category_flow === 'multi_line' ? 'multi_line' : 'single_line';
  // 分类行宽度 max-w-5xl（64rem），按钮 min-width: 4em+2rem，单行约 8 个
  const horizontalCategoryNavShellClass = categoryPosition === 'top'
    ? 'horizontal-category-nav-shell is-top relative mx-auto'
    : 'horizontal-category-nav-shell relative mx-auto';
  const horizontalCategoryNavJustifyClass = categoryFlow === 'multi_line' ? 'justify-start' : 'justify-center';
  // 单行：nowrap + 宽度折叠（与预览一致）；多行：wrap 且无 more
  const horizontalCategoryNavWrapClass = categoryFlow === 'multi_line' ? 'flex-wrap' : 'flex-nowrap';
  // 单行也用 overflow-visible：overflow-hidden 会裁切多级下拉与「更多」弹出层
  const horizontalCategoryNavOverflowClass = 'overflow-visible';
  const horizontalCategoryNavFlowClass = categoryFlow === 'multi_line' ? 'is-multi-line' : 'is-single-line';
  const horizontalMoreHtml = categoryFlow === 'multi_line' ? '' : `
          <div id="horizontalMoreWrapper" class="relative hidden">
            <button id="horizontalMoreBtn" class="nav-btn inactive">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M6 10a2 2 0 11-4 0 2 2 0 014 0zM12 10a2 2 0 11-4 0 2 2 0 014 0zM16 12a2 2 0 100-4 2 2 0 000 4z" /></svg>
            </button>
            <div id="horizontalMoreDropdown" class="dropdown-menu hidden absolute mt-2 w-auto z-50"></div>
          </div>`;
  const horizontalCategoryNavHtml = `
      <div class="${horizontalCategoryNavShellClass}">
        <div id="horizontalCategoryNav" class="flex ${horizontalCategoryNavWrapClass} ${horizontalCategoryNavJustifyClass} items-center gap-3 ${horizontalCategoryNavOverflowClass} ${horizontalCategoryNavFlowClass} transition-all duration-300">
          ${horizontalCatalogMarkup}
          ${horizontalMoreHtml}
        </div>
      </div>`;

  // 仅分类行随 550px 断点显隐，搜索框始终只有一份，旋转屏幕时保留输入和选中的引擎。
  const headerContent = `
    <div class="${isHorizontalCategoryLayout ? 'home-horizontal-header max-w-5xl' : 'max-w-4xl py-8'} mx-auto text-center relative z-10 ${themeClass}">
      ${categoryPosition === 'top' ? `<div class="hidden min-[550px]:block"><div class="category-nav-top-wrap">${horizontalCategoryNavHtml}</div></div>` : ''}
      <div class="home-title-block max-w-4xl mx-auto mb-8">${horizontalTitleHtml}${horizontalSubtitleHtml}</div>
      ${categoryPosition === 'above_search' ? `<div class="hidden min-[550px]:block mb-8">${horizontalCategoryNavHtml}</div>` : ''}
      ${searchBox}
      ${categoryPosition === 'below_search' ? `<div class="hidden min-[550px]:block mt-8">${horizontalCategoryNavHtml}</div>` : ''}
    </div>`;

  // === 15. 布局控制 ===
  let sidebarClass = '';
  // 侧栏现在是 72px 图标栏，主内容让出 72px（原来是 w-64 = 16rem）。
  // 这段偏移写在 style.css 的 `.rail-sidebar ~ .main-content` 里，这里只留一个标记类。
  let mainClass = 'rail-offset';
  let sidebarToggleClass = '';
  let mobileToggleVisibilityClass = 'lg:hidden';
  let adminIconHtml = '';
  const themeIconHtml = `
    <button id="themeToggleBtn" class="top-action-icon theme-action-icon" title="切换主题">
      <svg id="themeIconSun" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="block dark:hidden"><circle cx="12" cy="12" r="5"></circle><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"></path></svg>
      <svg id="themeIconMoon" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="hidden dark:block"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
    </button>`;

  if (isHorizontalCategoryLayout) {
    sidebarClass = 'min-[550px]:hidden';
    mainClass = '';
    sidebarToggleClass = '!hidden';
    mobileToggleVisibilityClass = 'min-[550px]:hidden';

    if (!S.home_hide_admin) {
      adminIconHtml = `
        <a href="/admin" target="_blank" class="top-action-icon admin-action-icon" title="后台管理">
          <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M7 18a5 5 0 0 1 10 0"/></svg>
        </a>`;
    }
  }

  const topRightActionsHtml = `<div class="fixed top-4 right-4 z-50 flex items-center gap-3">${themeIconHtml}${adminIconHtml}</div>`;
  const leftTopActionHtml = `
    <div class="fixed top-4 left-4 z-50 ${mobileToggleVisibilityClass}">
      <button id="sidebarToggle" class="p-2 rounded-lg bg-white dark:bg-gray-800 shadow-md hover:bg-gray-100 dark:hover:bg-gray-700">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-primary-500 dark:text-primary-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>
    </div>`;

  const footerClass = isCustomWallpaper
    ? 'bg-transparent py-8 px-6 mt-12 border-none shadow-none'
    : 'bg-white py-8 px-6 mt-12 border-t border-primary-100 dark:bg-gray-900 dark:border-gray-800';
  const hitokotoClass = (isCustomWallpaper ? 'text-black dark:text-gray-200' : 'text-gray-500 dark:text-gray-400') + ' ml-auto';

  // === 16. 模板注入 ===
  let html = templateHtml;

  // --- 收集所有 </head> 注入内容（合并为一次替换） ---
  let headInjections = '';

  // 注入隐藏图标的 CSS
  if (S.home_hide_admin) {
    headInjections += '<style>a[href^="/admin"] { display: none !important; }</style>';
  }

  // 背景层 HTML
  const safeWallpaperUrl = sanitizeBackgroundUrl(resolvedWallpaperUrl);
  const defaultBgColor = '#fdf8f3';
  let bgLayerHtml = '';
  if (safeWallpaperUrl) {
    const bgBlurIntensity = Number(S.layout_bg_blur_intensity) || 0;
    const blurStyle = bgBlurIntensity > 0 ? `filter: blur(${bgBlurIntensity}px); transform: scale(1.02);` : '';
    bgLayerHtml = `<div id="fixed-background" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: -9999; pointer-events: none; overflow: hidden;"><img src="${safeWallpaperUrl}" alt="" fetchpriority="high" style="width: 100%; height: 100%; object-fit: cover; ${blurStyle}" /></div>`;
  } else {
    bgLayerHtml = `<div id="fixed-background" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; z-index: -9999; pointer-events: none; background-color: ${defaultBgColor};"></div>`;
  }

  // 壁纸预加载
  if (safeWallpaperUrl) {
    headInjections += `<link rel="preload" as="image" href="${safeWallpaperUrl}">\n`;
  }

  // 全局滚动样式
  headInjections += `<style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; }
    #app-scroll { width: 100%; height: 100%; overflow-y: auto; overflow-x: hidden; -webkit-overflow-scrolling: touch; }
    body { background-color: transparent !important; }
    #fixed-background { transition: background-color 0.3s ease, filter 0.3s ease; }
    @supports (-webkit-touch-callout: none) { #fixed-background { height: -webkit-fill-available; } }
  </style>`;

  // CSS 变量
  const cardRadius = normalizeCssPixelValue(S.layout_card_border_radius, 12);
  const mobileCardRadius = normalizeCssPixelValue(S.mobile_layout_card_border_radius, cardRadius);
  const frostedBlur = normalizeCssPixelValue(S.layout_frosted_glass_intensity, 15);
  const mobileFrostedBlur = normalizeCssPixelValue(S.mobile_layout_frosted_glass_intensity, frostedBlur);
  headInjections += `<style>:root { --card-padding: 1.25rem; --card-radius: ${cardRadius}px; --frosted-glass-blur: ${frostedBlur}px; }@media (max-width: 767px) { :root { --card-radius: ${mobileCardRadius}px; --frosted-glass-blur: ${mobileFrostedBlur}px; } }</style>`;
  const backgroundCss = (value) => `--card-background-opacity: ${1 - Number(value) / 100}; --card-background-filter: ${Number(value) > 0 && Number(value) < 100 ? 'blur(15px)' : 'none'};`;
  headInjections += `<style>:root { ${backgroundCss(S.layout_background_transparency)} }@media (max-width: 767px) { :root { ${backgroundCss(S.mobile_layout_background_transparency)} } }</style>`;

  // 自定义字体
  const usedFonts = new Set();
  if (!S.layout_hide_title && S.home_title_font) usedFonts.add(S.home_title_font);
  if (!S.layout_hide_subtitle && S.home_subtitle_font) usedFonts.add(S.home_subtitle_font);
  if (!S.home_hide_stats && S.home_stats_font) usedFonts.add(S.home_stats_font);
  if (!S.home_hide_hitokoto && S.home_hitokoto_font) usedFonts.add(S.home_hitokoto_font);
  if (S.card_title_font) usedFonts.add(S.card_title_font);
  if (S.card_desc_font) usedFonts.add(S.card_desc_font);
  if (S.mobile_card_title_font) usedFonts.add(S.mobile_card_title_font);
  if (S.mobile_card_desc_font) usedFonts.add(S.mobile_card_desc_font);

  let fontLinksHtml = '';
  let needsFontPreconnect = false;
  usedFonts.forEach(font => {
    if (font && FONT_MAP[font]) {
      fontLinksHtml += `<link rel="stylesheet" href="${FONT_MAP[font]}">`;
      needsFontPreconnect = true;
    }
  });
  const safeCustomFontUrl = sanitizeUrl(S.home_custom_font_url);
  if (safeCustomFontUrl) fontLinksHtml += `<link rel="stylesheet" href="${safeCustomFontUrl}">`;
  // 字体域名预连接（减少 DNS + TLS 延迟）
  if (needsFontPreconnect) headInjections += `<link rel="preconnect" href="https://fonts.loli.net" crossorigin>`;
  if (safeCustomFontUrl) {
    try {
      const customFontOrigin = new URL(safeCustomFontUrl).origin;
      if (customFontOrigin !== 'https://fonts.loli.net') {
        headInjections += `<link rel="preconnect" href="${escapeHTML(customFontOrigin)}" crossorigin>`;
      }
    } catch { /* sanitizeUrl 已校验，这里不会触达 */ }
  }
  // Logo 图标服务域名预连接（首屏 logo 多数来自 ICON_API 域，提前握手减少 LCP）
  if (env.ICON_API) {
    try {
      const iconOrigin = new URL(env.ICON_API).origin;
      headInjections += `<link rel="preconnect" href="${escapeHTML(iconOrigin)}" crossorigin>`;
    } catch { /* ICON_API 格式异常时静默跳过 */ }
  }
  if (fontLinksHtml) headInjections += fontLinksHtml;

  // 卡片自定义字体 CSS
  let customCardCss = '';
  const desktopCardTitleStyle = getStyleStr(S.card_title_size, S.card_title_color, S.card_title_font).replace('style="', '').replace('"', '');
  const mobileCardTitleStyle = getStyleStr(S.mobile_card_title_size, S.mobile_card_title_color, S.mobile_card_title_font).replace('style="', '').replace('"', '');
  const desktopCardTitleColor = sanitizeStyleColor(S.card_title_color);
  const mobileCardTitleColor = sanitizeStyleColor(S.mobile_card_title_color);
  const desktopCardDescStyle = getStyleStr(S.card_desc_size, S.card_desc_color, S.card_desc_font).replace('style="', '').replace('"', '');
  const mobileCardDescStyle = getStyleStr(S.mobile_card_desc_size, S.mobile_card_desc_color, S.mobile_card_desc_font).replace('style="', '').replace('"', '');
  if (desktopCardTitleStyle || mobileCardTitleStyle) {
    if (desktopCardTitleStyle) customCardCss += `@media (min-width: 768px) { .site-title, .site-card.style-3 .site-title { ${desktopCardTitleStyle} } }`;
    if (mobileCardTitleStyle) customCardCss += `@media (max-width: 767px) { .site-title, .site-card.style-3 .site-title { ${mobileCardTitleStyle} } }`;
  }
  if (desktopCardTitleColor) customCardCss += `@media (min-width: 768px) { body { --desktop-card-title-color: ${desktopCardTitleColor}; } }`;
  if (mobileCardTitleColor) customCardCss += `@media (max-width: 767px) { body { --mobile-card-title-color: ${mobileCardTitleColor}; } }`;
  if (desktopCardDescStyle || mobileCardDescStyle) {
    if (desktopCardDescStyle) customCardCss += `@media (min-width: 768px) { .site-card p { ${desktopCardDescStyle} } }`;
    if (mobileCardDescStyle) customCardCss += `@media (max-width: 767px) { .site-card p { ${mobileCardDescStyle} } }`;
  }
  // 自定义图标尺寸：变量写在 #sitesGrid 上（分组后卡片网格是它的子元素，变量会继承下去）
  if (desktopIconSize) customCardCss += `@media (min-width: 768px) { #sitesGrid { --card-icon-size: ${desktopIconSize}px; } }`;
  if (mobileIconSize) customCardCss += `@media (max-width: 767px) { #sitesGrid { --card-icon-size: ${mobileIconSize}px; } }`;
  if (customCardCss) headInjections += `<style>${customCardCss}</style>`;

  // 全局站点卡片视图模型与布局配置：直接序列化后注入到 main.js 之前
  const cardHydrationState = buildCardHydrationState(allSites, S);
  const safeSitesJson = JSON.stringify(cardHydrationState.cards).replace(/</g, '\\u003c');
  // 只注入设备维度的 configs；重复的 config 字段已移除。
  const safeCardConfigsJson = JSON.stringify(cardHydrationState.configs).replace(/</g, '\\u003c');
  const safeLayoutConfigJson = JSON.stringify({
    hideDesc: S.layout_hide_desc,
    hideLinks: S.layout_hide_links,
    hideCategory: S.layout_hide_category,
    gridCols: S.layout_grid_cols,
    cardStyle: S.layout_card_style,
    cardAnimation: S.layout_card_animation,
    rememberLastCategory: S.home_remember_last_category,
    // 当前 SSR 已渲染的分类（用于前端 Auto-restore 判断是否可跳过重绘）
    ssrCatalogId: catalogExists ? requestedCatalogId : 'all',
    // SSR 算好的完整网格类名（列数降级、风格类、自定义图标类都在里面）。
    // 前端重渲染直接复用它，避免再去维护一份「md≤3 / lg≤5 / xl 铺满」的重复规则——
    // 之前两边各写一份，后台改列数/图标尺寸后一重渲染就回退。
    gridClass,
  }).replace(/</g, '\\u003c');

  // --- 一次性替换 </head> ---
  html = html.replace('</head>', headInjections + '</head>');

  // 替换 body 标签 + 滚动容器
  const pageStyleClasses = [
    S.layout_card_style === 'style3' ? 'desktop-page-style3' : '',
    S.mobile_layout_card_style === 'style3' ? 'mobile-page-style3' : '',
    `category-pos-${categoryPosition}`,
    submissionEnabled ? 'has-public-submission' : '',
  ].filter(Boolean).join(' ');
  html = html.replace(
    '<body class="bg-secondary-50 font-sans text-gray-800">',
    `<body class="bg-secondary-50 dark:bg-gray-900 font-sans text-gray-800 dark:text-gray-100 relative ${isCustomWallpaper ? 'custom-wallpaper' : ''} ${pageStyleClasses}">${bgLayerHtml}<div id="app-scroll">`
  );
  html = html.replace('</body>', '</div></body>');

  // 将 IORI_SITES / IORI_LAYOUT_CONFIG 水合数据注入到 body 末尾：
  // - 首页脚本已在 head 里以 defer 加载，解析阶段不会被大段内联 JSON 阻塞（利于 FCP）；
  // - defer 脚本在文档解析完成后才执行，body 末尾的内联脚本一定先于 main.js 执行，数据已就绪；
  // - 函数形式 replacement：规避用户数据中可能含 $&、$1 等被当作 back-reference。
  const hydrationScript = `<script>window.IORI_SITES=${safeSitesJson};window.IORI_GROUPS=${groupsJson};window.IORI_CATEGORY_PARENTS=${categoryParentsJson};window.IORI_CARD_CONFIGS=${safeCardConfigsJson};window.IORI_LAYOUT_CONFIG=${safeLayoutConfigJson};</script>`;
  if (!html.includes('</body>')) {
    console.error('Card hydration injection skipped: </body> marker not found in template');
  } else {
    html = html.replace('</body>', () => `${hydrationScript}\n</body>`);
  }

  // 替换所有模板占位符（单次正则匹配 + 映射表）
  const canonicalUrl = `${url.origin}/`;
  // 分享卡片用 1200×630 的静态封面（public/img/og-cover.jpg）。
  // 之前指向 favicon.svg：微信/Twitter 这类平台既不认 SVG，尺寸也远低于推荐值，
  // 分享出去就是一张模糊小图。
  const ogImageUrl = `${url.origin}/img/og-cover.jpg`;
  const replacements = {
    'HEADER_CONTENT': headerContent,
    'HEADER_CLASS': headerClass,
    'CONTAINER_CLASS': containerClass,
    'FOOTER_CLASS': footerClass,
    'HITOKOTO_CLASS': hitokotoClass,
    'LEFT_TOP_ACTION': leftTopActionHtml,
    'RIGHT_TOP_ACTION': topRightActionsHtml,
    'SITE_NAME': escapeHTML(siteName),
    'SITE_DESCRIPTION': escapeHTML(siteDescription),
    'CANONICAL_URL': escapeHTML(canonicalUrl),
    'OG_IMAGE_URL': escapeHTML(ogImageUrl),
    'FOOTER_TEXT': escapeHTML(footerText),
    'CATALOG_EXISTS': catalogExists ? 'true' : 'false',
    'ALL_ACTIVE_CLASS': catalogExists ? '' : ' active',
    'CATALOG_LINKS': catalogLinkMarkup,
    'SUBMISSION_CLASS': submissionClass,
    'HEADING_TEXT': headingText,
    'HEADING_DEFAULT': headingDefaultAttr,
    'HEADING_ACTIVE': headingActiveAttr,
    'STATS_VISIBLE': S.home_hide_stats ? 'hidden' : '',
    'STATS_STYLE': statsStyle,
    'HITOKOTO_VISIBLE': S.home_hide_hitokoto ? 'hidden' : '',
    'STATS_ROW_PY_CLASS': statsRowPyClass,
    'STATS_ROW_HIDDEN': statsRowHiddenClass,
    'HITOKOTO_CONTENT': hitokotoContent,
    'HITOKOTO_STYLE': hitokotoStyle,
    'SITES_GRID': sitesGridMarkup,
    'CURRENT_YEAR': String(new Date().getFullYear()),
    'SIDEBAR_CLASS': sidebarClass,
    'MAIN_CLASS': mainClass,
    'SIDEBAR_TOGGLE_CLASS': sidebarToggleClass,
  };
  html = html.replace(/\{\{(\w+)\}\}/g, (_, key) => replacements[key] ?? '');

  // 压缩标签间空白，减小 HTML 体积（项目无 <pre>/<textarea>，安全）
  html = html.replace(/>\s+</g, '><');

  // === 17. 返回响应 ===
  const response = new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': isAuthenticated ? 'private, no-store, max-age=0' : 'public, max-age=0, must-revalidate',
    }
  });

  if (shouldClearCookie) {
    response.headers.append('Set-Cookie', 'iori_cache_stale=; Path=/; Max-Age=0; SameSite=Lax');
    response.headers.append('Set-Cookie', 'iori_cache_public_stale=; Path=/; Max-Age=0; SameSite=Lax');
    response.headers.append('Set-Cookie', 'iori_cache_private_stale=; Path=/; Max-Age=0; SameSite=Lax');
  }

  if (isHomePage && cacheGeneration !== null) {
    context.waitUntil((async () => {
      try {
        const wrote = await writeHomeCacheIfUnchanged(env, cacheScope, html, cacheGeneration);
        if (wrote && cacheDirty) {
          // 条件清除：渲染期间若有新写入刷新了标记，保留它让下一次请求重新渲染。
          await clearHomeCacheDirtyIfValue(env, cacheScope, cacheDirtyValue);
        }
        if (wrote) {
          // 渲染成功后顺带更新兜底快照。只有首页 MISS 时才会走到这里（正常访问命中
          // 上面的 HIT 分支），所以不会明显增加 KV 写入次数（免费版每日 1000 次）。
          await env.NAV_AUTH.put(getHomeStaleCacheKey(cacheScope), html, {
            expirationTtl: HOME_STALE_CACHE_TTL,
          });
        }
        if (wrote && cacheScope === 'public') {
          // 只有匿名（public）首页进入边缘缓存；写 KV 成功后同步刷新，避免边缘继续回放更旧版本
          await writeHomeEdgeCache('public', html);
        }
      } catch (e) {
        console.warn('Failed to update home cache:', e);
      }
    })());
  }

  return response;
}

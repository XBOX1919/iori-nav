import { escapeHTML, sanitizeUrl, sanitizeLogoSrc, buildIconProxyUrl } from './utils';
import { resolveBackgroundTransparency } from './settings-parser';

function getDeviceSetting(settings, device, key, fallback = '') {
  const mobileKey = `mobile_${key}`;
  if (device === 'mobile' && settings[mobileKey] !== undefined) {
    return settings[mobileKey];
  }
  return settings[key] ?? fallback;
}

function getDeviceSettingOrDefault(settings, device, key, fallback = '') {
  const value = getDeviceSetting(settings, device, key, fallback);
  return String(value ?? '').trim() === '' ? fallback : value;
}

export function buildCardTemplateConfig(settings = {}, device = 'desktop') {
  const isMobile = device === 'mobile';
  const cardStyle = getDeviceSetting(settings, device, 'layout_card_style', isMobile ? 'style2' : 'style1') || (isMobile ? 'style2' : 'style1');
  const isNavigationTileStyle = cardStyle === 'style3';
  // 风格四：紧凑横排白玻璃卡（左图标 + 标题 + 单行描述），不展示分类块和网址行
  const isCompactStyle = cardStyle === 'style4';
  const hideDesc = isNavigationTileStyle || getDeviceSetting(settings, device, 'layout_hide_desc', isMobile) === true;
  const hideLinks = isNavigationTileStyle || isCompactStyle || getDeviceSetting(settings, device, 'layout_hide_links', isMobile) === true;
  const hideCategory = isNavigationTileStyle || isCompactStyle || getDeviceSetting(settings, device, 'layout_hide_category', false) === true;
  const backgroundTransparency = resolveBackgroundTransparency(settings, device);
  const enableFrostedGlass = Number(backgroundTransparency) > 0 && Number(backgroundTransparency) < 100;
  const cardAnimation = getDeviceSetting(settings, device, 'layout_card_animation', 'radial') || 'radial';
  const gridCols = getDeviceSetting(settings, device, 'layout_grid_cols', isMobile ? '3' : '4') || (isMobile ? '3' : '4');
  const hideCopyText = isMobile ? Number(gridCols) >= 3 : (Number(gridCols) || 4) >= 5;
  const titleSize = getDeviceSetting(settings, device, 'card_title_size', isMobile ? '13' : '14') || (isMobile ? '13' : '14');
  const titleColor = getDeviceSetting(settings, device, 'card_title_color', '');
  const titleFont = getDeviceSetting(settings, device, 'card_title_font', '');
  const descSize = getDeviceSetting(settings, device, 'card_desc_size', isMobile ? '11' : '14') || (isMobile ? '11' : '14');
  const descColor = getDeviceSetting(settings, device, 'card_desc_color', '');
  const descFont = getDeviceSetting(settings, device, 'card_desc_font', '');
  const cardRadius = getDeviceSettingOrDefault(settings, device, 'layout_card_border_radius', '12');

  return {
    device,
    hideDesc,
    hideLinks,
    hideCategory,
    enableFrostedGlass,
    backgroundTransparency,
    cardStyle,
    isCompactStyle,
    cardAnimation,
    gridCols,
    hideCopyText,
    titleSize,
    titleColor,
    titleFont,
    descSize,
    descColor,
    descFont,
    cardRadius,
    aboveFoldImageCount: 8,
    baseCardClass: enableFrostedGlass
      ? 'site-card group h-full flex flex-col overflow-hidden transition-all'
      : 'site-card group h-full flex flex-col bg-white border border-primary-100/60 shadow-sm overflow-hidden dark:bg-gray-800 dark:border-gray-700',
    frostedClass: enableFrostedGlass ? 'frosted-glass-effect' : '',
    cardStyleClass: cardStyle === 'style2'
      ? 'style-2'
      : (isNavigationTileStyle ? 'style-3' : (isCompactStyle ? 'style-4' : '')),
    titleClass: 'site-title text-base font-medium text-gray-900 dark:text-gray-100 truncate transition-all duration-300 origin-left',
    descClass: 'mt-2 text-sm text-gray-600 dark:text-gray-400 leading-relaxed line-clamp-2',
    categoryClass: 'site-category inline-flex items-center px-2 py-0.5 mt-1 rounded text-xs font-medium bg-secondary-100 text-primary-700 dark:bg-secondary-800 dark:text-primary-300',
    linkRowClass: 'mt-3 flex items-center justify-between',
    urlTextClass: 'text-xs text-primary-600 dark:text-primary-400 truncate flex-1 min-w-0 mr-2',
    copyButtonBaseClass: 'copy-btn relative flex items-center px-2 py-1 rounded-full text-xs font-medium transition-colors',
    copyButtonEnabledClass: 'bg-accent-100 text-accent-700 hover:bg-accent-200 dark:bg-accent-900/30 dark:text-accent-300 dark:hover:bg-accent-900/50',
    copyButtonDisabledClass: 'bg-gray-200 text-gray-400 cursor-not-allowed dark:bg-gray-700 dark:text-gray-500',
    logoClass: 'w-10 h-10 rounded-lg object-cover bg-gray-100 dark:bg-gray-700',
    siteIconClass: 'site-icon flex-shrink-0 mr-4 transition-all duration-300',
  };
}

export function buildCardViewModel(site) {
  const rawName = site?.name || '未命名';
  const normalizedUrl = sanitizeUrl(site?.url);
  const storedLogo = sanitizeLogoSrc(site?.logo);
  const iconProxyUrl = buildIconProxyUrl(normalizedUrl);
  // 已存 Logo（含旧 faviconsnap 地址）优先交给访客浏览器直接加载；
  // 加载失败后再由前端切到本站代理，最后才显示首字母。
  const primaryLogo = storedLogo || iconProxyUrl;
  const fallbackIconUrl = iconProxyUrl && iconProxyUrl !== primaryLogo ? iconProxyUrl : '';
  const rawCatalog = site?.catelog_name || site?.catelog || '未分类';
  const rawDesc = site?.desc || '暂无描述';
  const tags = Array.isArray(site?.tags) ? site.tags.filter(tag => typeof tag === 'string' && tag.trim()) : [];

  // 多分类：第一段是主分类（沿用原来的分类块样式），其余用浅色小字块跟在后面。
  const categoryNames = Array.isArray(site?.categoryNames) && site.categoryNames.length > 0
    ? site.categoryNames.filter(name => typeof name === 'string' && name.trim())
    : [rawCatalog];
  const primaryCatalog = categoryNames[0] || rawCatalog;
  const extraCategoryNames = categoryNames.slice(1, 3);
  const extraCategoriesHtml = extraCategoryNames
    .map(name => `<span class="site-category-extra inline-flex items-center px-2 py-0.5 mt-1 mr-1 rounded text-xs font-medium bg-primary-50 text-primary-600 dark:bg-gray-700 dark:text-primary-300">${escapeHTML(name)}</span>`)
    .join('');

  // 首页不再展示标签：多分类已经取代它的分组职责，标签只留在体检面板里做系统标记。
  const visibleTags = tags.slice(0, 3);
  const tagsHtml = '';

  return {
    id: site?.id,
    catelog_id: site?.catelog_id,
    // 前端分类筛选（含「记住上次分类」自动恢复）依赖这份 id 列表，附加分类也算命中。
    categoryIds: Array.isArray(site?.categoryIds) && site.categoryIds.length > 0
      ? site.categoryIds.map(Number).filter(Number.isFinite)
      : (site?.catelog_id ? [Number(site.catelog_id)] : []),
    nameHtml: escapeHTML(rawName),
    // 主分类显示完整路径（「父 / 子」），子分类的书签也能看出挂在哪个父分类下
    catalogHtml: escapeHTML(site?.categoryPath || primaryCatalog),
    categoryNames,
    extraCategoriesHtml,
    descHtml: escapeHTML(rawDesc),
    urlHtml: escapeHTML(normalizedUrl),
    displayUrlHtml: escapeHTML(normalizedUrl || '未提供链接'),
    logoUrlHtml: escapeHTML(primaryLogo),
    iconFallbackUrlHtml: escapeHTML(fallbackIconUrl),
    primaryCategoryId: (Array.isArray(site?.categoryIds) && site.categoryIds[0]) || site?.catelog_id || '',
    cardInitialHtml: escapeHTML((rawName.trim().charAt(0) || '站').toUpperCase()),
    hasValidUrl: Boolean(normalizedUrl),
    hasDesc: Boolean(site?.desc),
    tags,
    tagsHtml,
    hasTags: tags.length > 0,
  };
}

export function buildCardHydrationState(sites, settings = {}) {
  return {
    configs: {
      desktop: buildCardTemplateConfig(settings, 'desktop'),
      mobile: buildCardTemplateConfig(settings, 'mobile'),
    },
    cards: (sites || []).map(site => buildCardViewModel(site)),
  };
}

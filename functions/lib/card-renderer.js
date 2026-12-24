// functions/lib/card-renderer.js
// 渲染站点卡片网格 HTML

import { buildCardTemplateConfig, buildCardViewModel } from './card-model';
import { escapeHTML } from './utils';

/**
 * 渲染站点卡片网格 HTML
 * @param {Array} sites - 站点数据数组
 * @param {object} settings - 解析后的设置对象
 * @param {{ startIndex?: number }} [options] - 本组卡片在整页中的起始序号。
 *   首页按分类分组渲染时每组都会重新调用本函数，首屏图片优先级必须按整页累计，
 *   否则每个分组的前 8 张都会抢高优先级，下面分类的卡片再也不能懒加载。
 * @returns {string} 站点卡片 HTML 字符串
 */
export function renderSiteCards(sites, settings, options = {}) {
  const config = buildCardTemplateConfig(settings);
  const processed = sites.map(site => buildCardViewModel(site));
  const startIndex = Number.isInteger(options.startIndex) && options.startIndex > 0 ? options.startIndex : 0;

  return processed.map((card, index) => {
    const isAboveFold = startIndex + index < config.aboveFoldImageCount;
    const imgLoadingAttrs = isAboveFold ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';

    if (config.isCompactStyle) {
      return renderCompactCard(card, config, imgLoadingAttrs);
    }

    const descHtml = config.hideDesc ? '' : `<p class="${config.descClass}">${card.descHtml}</p>`;

    // 只要有描述就提供整卡悬停气泡；前端初始化时会保留启用类。
    // 不再给标题/链接加原生 title，避免鼠标经过图标或标题时只重复提示标题。
    const showDescTip = card.hasDesc;
    const descTipHtml = showDescTip
      ? `<span class="site-desc-tip" role="tooltip">${card.descHtml}</span>`
      : '';

    const linksHtml = config.hideLinks ? '' : `
      <div class="${config.linkRowClass}">
        <span class="${config.urlTextClass}" title="${card.displayUrlHtml}">${card.displayUrlHtml}</span>
        <button class="${config.copyButtonBaseClass} ${card.hasValidUrl ? config.copyButtonEnabledClass : config.copyButtonDisabledClass}" data-url="${card.urlHtml}" ${card.hasValidUrl ? '' : 'disabled'}>
          <svg class="h-3 w-3 ${config.hideCopyText ? '' : 'mr-1'}"><use href="#icon-copy"/></svg>
          ${config.hideCopyText ? '' : '<span class="copy-text">复制</span>'}
          <span class="copy-success hidden absolute -top-8 right-0 bg-accent-500 text-white text-xs px-2 py-1 rounded shadow-md">已复制!</span>
        </button>
      </div>`;

    const categoryHtml = config.hideCategory ? '' : `
      <span class="${config.categoryClass}">
        ${card.catalogHtml}
      </span>`;

    return `
      <div class="${config.baseCardClass} ${config.frostedClass} ${config.cardStyleClass} card-anim-enter${showDescTip ? ' has-desc-tip' : ''}" data-id="${card.id}" data-cats="${(card.categoryIds || []).join(',')}" data-primary-cat="${escapeHTML(String(card.primaryCategoryId || ''))}">
        <div class="site-card-content">
          <a href="${card.urlHtml || '#'}" ${card.hasValidUrl ? 'target="_blank" rel="noopener noreferrer"' : ''} class="block">
            <div class="flex items-start">
              <div class="${config.siteIconClass}">
                ${card.logoUrlHtml
        ? `<img src="${card.logoUrlHtml}" alt="${card.nameHtml}" width="40" height="40" class="${config.logoClass}" data-logo-img${card.iconFallbackUrlHtml ? ` data-icon-fallback="${card.iconFallbackUrlHtml}"` : ''} ${imgLoadingAttrs}>`
        : `<div class="w-10 h-10 rounded-lg bg-primary-600 flex items-center justify-center text-white font-semibold text-lg shadow-inner">${card.cardInitialHtml}</div>`
      }
              </div>
              <div class="flex-1 min-w-0">
                <h3 class="${config.titleClass}">${card.nameHtml}</h3>
                ${categoryHtml}
                ${config.hideCategory ? '' : card.extraCategoriesHtml}
              </div>
            </div>
            ${descHtml}
          </a>
          ${linksHtml}
        </div>
        ${descTipHtml}
      </div>`;
  }).join('');
}

/**
 * 风格四：紧凑横排卡（左图标 + 标题 + 单行描述）。
 * 结构比其它风格简单：没有分类块、没有网址/复制行，整张卡就是一个链接。
 */
function renderCompactCard(card, config, imgLoadingAttrs) {
  const showDescTip = card.hasDesc;
  const descTipHtml = showDescTip
    ? `<span class="site-desc-tip" role="tooltip">${card.descHtml}</span>`
    : '';
  const descHtml = config.hideDesc
    ? ''
    : `<span class="s4-desc">${card.descHtml}</span>`;
  const logoHtml = card.logoUrlHtml
    ? `<img src="${card.logoUrlHtml}" alt="${card.nameHtml}" width="40" height="40" class="s4-logo" data-logo-img${card.iconFallbackUrlHtml ? ` data-icon-fallback="${card.iconFallbackUrlHtml}"` : ''} ${imgLoadingAttrs}>`
    : `<span class="s4-logo s4-logo-fallback">${card.cardInitialHtml}</span>`;

  return `
      <div class="site-card style-4 card-anim-enter${showDescTip ? ' has-desc-tip' : ''}" data-id="${card.id}" data-cats="${(card.categoryIds || []).join(',')}" data-primary-cat="${escapeHTML(String(card.primaryCategoryId || ''))}">
        <a class="s4-link" href="${card.urlHtml || '#'}" ${card.hasValidUrl ? 'target="_blank" rel="noopener noreferrer"' : ''}>
          <span class="s4-icon">${logoHtml}</span>
          <span class="s4-body">
            <span class="s4-name">${card.nameHtml}</span>
            ${descHtml}
          </span>
        </a>
        ${descTipHtml}
      </div>`;
}

/**
 * 渲染空状态 HTML
 * @param {number} categoryCount - 分类总数
 * @param {boolean} hideAdmin - 是否隐藏管理入口
 * @returns {string}
 */
export function renderEmptyState(categoryCount, hideAdmin) {
  const emptyStateText = categoryCount === 0 ? '欢迎使用 iori-nav' : '暂无书签';
  const emptyStateSub = categoryCount === 0
    ? '项目初始化完成，请前往后台添加分类和书签。'
    : '该分类下还没有添加任何书签。';

  return `
    <div class="col-span-full flex flex-col items-center justify-center py-10 sm:py-12 text-center animate-fade-in">
        <div class="w-14 h-14 sm:w-16 sm:h-16 mb-3 text-gray-200 dark:text-gray-700/50">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.25" class="w-full h-full">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 19a2 2 0 01-2-2V7a2 2 0 012-2h4l2 2h4a2 2 0 012 2v1M5 19h14a2 2 0 002-2v-5a2 2 0 00-2-2H9a2 2 0 00-2 2v5a2 2 0 01-2 2z" />
            </svg>
        </div>
        <h3 class="text-lg font-medium text-gray-600 dark:text-gray-300 mb-1">${emptyStateText}</h3>
        <p class="text-sm text-gray-400 dark:text-gray-500 max-w-md mx-auto mb-5">${emptyStateSub}</p>
        ${!hideAdmin ? `<a href="/admin" target="_blank" class="inline-flex items-center px-5 py-2.5 bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition-all shadow-lg shadow-primary-600/20 hover:shadow-primary-600/40 hover:-translate-y-0.5">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            前往管理后台
        </a>` : ''}
    </div>`;
}

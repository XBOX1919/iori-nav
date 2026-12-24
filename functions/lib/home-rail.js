// functions/lib/home-rail.js
// 首页左侧「图标 + 文字」分类侧栏，以及横向分类行里的「全部」入口。
//
// 侧栏渲染规则（与体验稿一致，别随手改）：
//   - 一级分类加粗，二级缩进并画竖向连接线；
//   - 右侧显示该分类（含子分类、含多分类书签）的书签数量；
//   - 私密分类（只有登录后才会渲染）右侧改用带锁的琥珀色徽标，与公开分类区分；
//   - 选中项高亮，选中子分类时父级带 has-active-child 标记。
import { escapeHTML } from './utils';
import { pickCategoryIcon, renderCategoryIconSvg } from './category-icons';
import { collectCategorySiteIds } from './home-categories';

const RAIL_ICON_CLASS = 'rail-icon';

/**
 * 渲染整棵分类侧栏。
 * @param {Array} rootCategories - buildCategoryTree 的根节点
 * @param {{ requestedCatalogId: number|null, catalogExists: boolean, siteIdsByCategory: Map }} context
 * @returns {string}
 */
export function renderRail(rootCategories, context = {}) {
  const { requestedCatalogId = null, catalogExists = false, siteIdsByCategory = new Map() } = context;

  const railItemMarkup = (cat, level = 0) => {
    const isActive = catalogExists && String(cat.id) === String(requestedCatalogId);
    const hasActiveChild = Boolean(cat.children?.some(child => catalogExists && String(child.id) === String(requestedCatalogId)));
    const isPrivate = Number(cat.is_private) === 1;
    const childMarkup = cat.children?.length
      ? `<div class="rail-children">${cat.children.map(child => railItemMarkup(child, level + 1)).join('')}</div>`
      : '';
    const classNames = [
      'rail-item',
      level > 0 ? 'rail-item-child' : 'rail-item-root',
      isActive ? 'active' : '',
      hasActiveChild ? 'has-active-child' : '',
      isPrivate ? 'rail-item-private' : '',
    ].filter(Boolean).join(' ');
    const siteCount = collectCategorySiteIds(cat, siteIdsByCategory).size;
    const countMarkup = isPrivate
      ? `<span class="rail-count rail-count-private" title="私密分类" aria-label="私密分类">${renderCategoryIconSvg('lock', 'rail-lock-icon')}${siteCount > 0 ? `<span>${siteCount}</span>` : ''}</span>`
      : (siteCount > 0 ? `<span class="rail-count">${siteCount}</span>` : '');
    return `
      <a href="?catalog=${encodeURIComponent(String(cat.id))}" data-id="${cat.id}" title="${escapeHTML(cat.catelog)}"
        class="${classNames}"${isPrivate ? ' data-private="1"' : ''}
        aria-label="${escapeHTML(cat.catelog)}"${isActive ? ' aria-current="page"' : ''}>
        <span class="rail-icon-box">${renderCategoryIconSvg(pickCategoryIcon(cat.catelog, cat.icon), RAIL_ICON_CLASS)}</span>
        <span class="rail-label">${escapeHTML(cat.catelog)}</span>
        ${countMarkup}
      </a>${childMarkup}`;
  };

  return (rootCategories || []).map(cat => railItemMarkup(cat)).join('');
}

/** 横向分类行第一项「全部」：没有选中具体分类时高亮。 */
export function renderHorizontalAllLink(catalogExists) {
  const isActive = !catalogExists;
  return `
    <div class="menu-item-wrapper relative inline-block text-left">
      <a href="?catalog=all" class="nav-btn ${isActive ? 'active' : 'inactive'} ${isActive ? 'nav-item-active' : ''}">全部</a>
    </div>`;
}

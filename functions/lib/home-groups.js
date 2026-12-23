// functions/lib/home-groups.js
// 首页「按分类分组的白色区块」：分组数据 + 区块骨架 + 分组内子分类标签。
// 结构对齐参考站（鸭鸭导航）：每个主分类是一块白卡，块头是「主色竖条 + 分类名 + 子分类标签 + 数量」，
// 块内是紧凑卡片网格；点子分类标签只筛选本块内的卡片，不跳页。
// 图标统一走 ./category-icons（离线内置图库），这里只做转发，保证老调用点不用改。

import { escapeHTML } from './utils';
import {
  pickCategoryIcon as pickIcon,
  renderCategoryIconSvg,
} from './category-icons';

export { pickCategoryIcon } from './category-icons';

/** 兼容旧调用：渲染线性图标 svg */
export function renderIconSvg(key, className = '') {
  return renderCategoryIconSvg(key, className);
}

/**
 * 按「根分类」把书签分组（子分类的书签归到父分类块里，用块头标签区分）。
 * 主分类 = categoryIds[0]（多分类时第一个为主分类）；主分类是子分类时向上找到根祖先。
 * 分组顺序跟随分类表顺序（rootCategories 深度优先），没有书签的分类不出块，
 * 无分类的书签统一放到最后的「未分类」块。
 */
export function groupSitesByCategory(sites, rootCategories = []) {
  const orderedIds = [];
  const infoById = new Map();
  const walk = (cats, parentId = null) => {
    cats.forEach(cat => {
      orderedIds.push(cat.id);
      infoById.set(cat.id, {
        name: cat.catelog,
        icon: cat.icon || '',
        parentId,
      });
      if (cat.children?.length) walk(cat.children, cat.id);
    });
  };
  walk(rootCategories);

  const rootIdOf = (id) => {
    let current = id;
    const seen = new Set();
    while (infoById.has(current) && infoById.get(current).parentId !== null && !seen.has(current)) {
      seen.add(current);
      current = infoById.get(current).parentId;
    }
    return current;
  };

  const buckets = new Map();
  // 每个根块下各子分类命中的书签数（用于标签上的数量，也用来判断要不要出标签）
  const childCounts = new Map();
  const uncategorized = [];

  sites.forEach(site => {
    const ids = Array.isArray(site.categoryIds) && site.categoryIds.length > 0
      ? site.categoryIds
      : (site.catelog_id ? [Number(site.catelog_id)] : []);
    const primaryId = ids.length > 0 ? ids[0] : null;
    if (primaryId === null) {
      uncategorized.push(site);
      return;
    }
    const rootId = infoById.has(primaryId) ? rootIdOf(primaryId) : primaryId;
    if (!buckets.has(rootId)) buckets.set(rootId, []);
    buckets.get(rootId).push(site);
    if (rootId !== primaryId) {
      if (!childCounts.has(rootId)) childCounts.set(rootId, new Map());
      const map = childCounts.get(rootId);
      map.set(primaryId, (map.get(primaryId) || 0) + 1);
    }
  });

  const collectChildren = (rootId) => {
    const root = rootCategories.find(cat => cat.id === rootId);
    if (!root?.children?.length) return [];
    const counts = childCounts.get(rootId) || new Map();
    return root.children
      .filter(child => (counts.get(child.id) || 0) > 0)
      .map(child => ({
        id: String(child.id),
        name: child.catelog,
        count: counts.get(child.id) || 0,
      }));
  };

  const groups = orderedIds
    .filter(id => buckets.has(id))
    .map(id => {
      const info = infoById.get(id) || {};
      return {
        id: String(id),
        name: info.name || '未分类',
        icon: info.icon || '',
        sites: buckets.get(id),
        children: collectChildren(id),
      };
    });

  // 分类表里没有的 id（脏数据/已删分类）也补成块，避免书签凭空消失
  buckets.forEach((groupSites, id) => {
    if (orderedIds.includes(id)) return;
    const name = groupSites[0]?.categoryNames?.[0] || groupSites[0]?.catelog_name || '未分类';
    groups.push({ id: String(id), name, icon: '', sites: groupSites, children: [] });
  });

  if (uncategorized.length > 0) {
    groups.push({ id: 'uncategorized', name: '未分类', icon: '', sites: uncategorized, children: [] });
  }

  return groups;
}

/**
 * 渲染首页分组区块
 * @param {Array} groups - groupSitesByCategory 的结果
 * @param {string} gridClass - 每个区块内部网格的类名（列数/风格在这里）
 * @param {(sites: Array) => string} renderCards - 渲染一组卡片 HTML 的函数
 */
export function renderHomeSections(groups, gridClass, renderCards, options = {}) {
  const activeId = options.activeCatalogId ? String(options.activeCatalogId) : '';
  return groups.map(group => {
    const count = group.sites.length;
    return `
    <section class="home-group" data-group-id="${escapeHTML(group.id)}">
      <header class="home-group-head">
        <h2 class="home-group-title"><span class="home-group-mark" aria-hidden="true"></span>${escapeHTML(group.name)}</h2>
        ${renderGroupTabs(group, activeId)}
        <span class="home-group-count">${count}</span>
      </header>
      <div class="sites-grid ${gridClass}" data-group-grid="${escapeHTML(group.id)}">${renderCards(group.sites)}</div>
    </section>`;
  }).join('');
}

/**
 * 块头的子分类标签行：有子分类才出，第一个「全部」表示不筛选。
 * 标签是普通按钮，点了由 public/js/home-cards.js 只筛本块卡片。
 * activeId 是用来直接打开 `?catalog=子分类` 时把对应标签点亮（否则一律回「全部」）。
 */
function renderGroupTabs(group, activeId = '') {
  const children = Array.isArray(group.children) ? group.children : [];
  if (children.length === 0) return '';
  const activeChildId = children.some(child => child.id === activeId) ? activeId : '';
  const allActive = !activeChildId;
  const tabs = children.map(child => {
    const isActive = child.id === activeChildId;
    return `
          <button type="button" class="hg-tab${isActive ? ' is-active' : ''}" data-hg-tab="${escapeHTML(child.id)}" aria-pressed="${isActive ? 'true' : 'false'}">${escapeHTML(child.name)}<span class="hg-tab-count">${child.count}</span></button>`;
  }).join('');
  return `
        <div class="home-group-tabs" role="group" aria-label="${escapeHTML(group.name)}子分类">
          <button type="button" class="hg-tab${allActive ? ' is-active' : ''}" data-hg-tab="all" aria-pressed="${allActive ? 'true' : 'false'}">全部<span class="hg-tab-count">${group.sites.length}</span></button>${tabs}
        </div>`;
}

/** 侧栏图标：自定义图标优先，其次按名称匹配（转发给 category-icons） */
export function resolveCategoryIconKey(name, icon) {
  return pickIcon(name, icon);
}

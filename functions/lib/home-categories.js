// functions/lib/home-categories.js
// 首页分类相关的纯逻辑：分类树、分类全路径、catalog 解析、侧栏计数。
//
// 原来这些都在 functions/index.js 的 onRequest 里就地定义，改一处要在几百行里翻。
// 抽出来的同时把「分类 id → 书签集合」的统计逻辑收拢到一处，侧栏数量与
// 前端分组用的是同一套规则（含多分类）。
import { normalizeSortOrder } from './utils';

/**
 * 由数据库行构建分类树。
 * 就地给每个分类挂 children / 归一化 sort_order，返回索引与根节点。
 */
export function buildCategoryTree(rawCategories) {
  const categories = rawCategories || [];
  const categoryMap = new Map();
  const categoryIdMap = new Map();
  const rootCategories = [];

  categories.forEach(cat => {
    cat.children = [];
    cat.sort_order = normalizeSortOrder(cat.sort_order);
    categoryMap.set(cat.id, cat);
    if (cat.catelog) categoryIdMap.set(cat.catelog, cat.id);
  });

  categories.forEach(cat => {
    if (cat.parent_id && categoryMap.has(cat.parent_id)) {
      categoryMap.get(cat.parent_id).children.push(cat);
    } else {
      rootCategories.push(cat);
    }
  });

  const sortCats = (cats) => {
    cats.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    cats.forEach(c => sortCats(c.children));
  };
  sortCats(rootCategories);

  // 分类全路径（「父 / 子」），卡片上的分类块用它体现父子层级
  const categoryPathMap = new Map();
  const walkCategoryPath = (cats, prefix = '') => {
    cats.forEach(cat => {
      const path = prefix ? `${prefix} / ${cat.catelog}` : cat.catelog;
      categoryPathMap.set(cat.id, path);
      if (cat.children.length > 0) walkCategoryPath(cat.children, path);
    });
  };
  walkCategoryPath(rootCategories);

  return { categories, categoryMap, categoryIdMap, rootCategories, categoryPathMap };
}

/**
 * 解析 ?catalog= 参数或「默认分类」设置。
 * @param {string} catalogValue
 * @param {{ categoryMap: Map, categoryIdMap: Map }} tree
 * @param {{ allowName?: boolean }} options - 设置项里允许写分类名，URL 参数只认 id
 * @returns {number|null} 命中则返回分类 id
 */
export function resolveCatalogId(catalogValue, tree, options = {}) {
  const value = String(catalogValue || '').trim();
  if (!value || value.toLowerCase() === 'all') return null;
  if (/^\d+$/.test(value)) {
    const id = Number(value);
    if (tree.categoryMap.has(id)) return id;
  }
  return options.allowName && tree.categoryIdMap.has(value) ? tree.categoryIdMap.get(value) : null;
}

/**
 * 选中父分类时把子孙分类的 id 一起带出来：块内按子分类标签切换，
 * 否则「点父分类」只会剩父分类直挂的几本书签，块头的标签行也会消失。
 */
export function collectCategoryAndDescendantIds(category) {
  const ids = [];
  const collect = (cat) => {
    ids.push(cat.id);
    (cat.children || []).forEach(collect);
  };
  collect(category);
  return ids;
}

/**
 * 每个分类挂着的书签 id 集合（多分类书签会同时计入多个分类）。
 * @param {Array} allSites
 * @returns {Map<number, Set<number>>}
 */
export function buildSiteIdsByCategory(allSites) {
  const siteIdsByCategory = new Map();
  (allSites || []).forEach(site => {
    const rawIds = Array.isArray(site.categoryIds) && site.categoryIds.length > 0
      ? site.categoryIds
      : [site.catelog_id];
    const ids = [...new Set(rawIds.map(Number).filter(id => Number.isInteger(id) && id > 0))];
    ids.forEach(id => {
      if (!siteIdsByCategory.has(id)) siteIdsByCategory.set(id, new Set());
      siteIdsByCategory.get(id).add(Number(site.id));
    });
  });
  return siteIdsByCategory;
}

/** 递归汇总某个分类（含子孙）下不重复的书签数量。 */
export function collectCategorySiteIds(category, siteIdsByCategory, acc = new Set()) {
  (siteIdsByCategory.get(Number(category.id)) || []).forEach(id => acc.add(id));
  (category.children || []).forEach(child => collectCategorySiteIds(child, siteIdsByCategory, acc));
  return acc;
}

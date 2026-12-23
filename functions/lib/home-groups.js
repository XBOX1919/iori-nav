// functions/lib/home-groups.js
// 首页「按分类分组的白色区块」：分组数据 + 区块骨架 + 分类图标。
// 结构对齐参考站（鸭鸭导航）：页面上每个分类是一块白卡，块头是「主色竖条 + 分类名 + 数量」，
// 块内是紧凑卡片网格。图标同时供左侧 72px 图标栏复用。

import { escapeHTML } from './utils';

// 线性图标（24x24，stroke=currentColor）。按分类名关键词匹配，匹配不到用 tag。
const ICON_PATHS = {
  all: 'M4 6h16M4 12h16M4 18h16',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  film: 'M4 5h16v14H4zM4 9h16M4 15h16M9 5v14M15 5v14',
  game: 'M7 12h3m-1.5-1.5v3M15.5 11.5h.01M18 13.5h.01M7 8h10a5 5 0 0 1 0 10H7a5 5 0 0 1 0-10z',
  code: 'M9 8l-4 4 4 4M15 8l4 4-4 4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.2-4.2',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.4 3.8 5.5 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.5-3.8-9S9.5 5.4 12 3z',
  smile: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10h.01M15 10h.01M8.5 14.5a4.5 4.5 0 0 0 7 0',
  tool: 'M14.5 4.5a4 4 0 1 0 5 5L20 9l-1-1m-4.5-3.5L9 9.5m0 0L4 14.5V20h5.5L15 14.5m-6-5l6 6',
  book: 'M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 3v18',
  star: 'M12 3.5l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6L3.3 9.9l6-.9z',
  tag: 'M4 12.5V5h7.5L21 14.5 14.5 21z M7.5 8h.01',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 11.5 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 11a2 2 0 1 1 0 4z',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 7h16M4 12h16M4 17h16',
};

const ICON_RULES = [
  [/(游戏|game|steam|switch|主机)/i, 'game'],
  [/(影视|电影|娱乐|视频|音乐|动漫|追剧|番剧|二次元)/i, 'film'],
  [/(github|gitlab|git|代码|开发|编程|code|dev|技术)/i, 'code'],
  [/(搜索|google|百度|必应|bing|引擎|检索)/i, 'search'],
  [/(工具|软件|效率|office|办公|文档|系统)/i, 'tool'],
  [/(ip|代理|网络|加速|vpn|节点|机场|订阅|dns)/i, 'globe'],
  [/(沙雕|搞笑|摸鱼|趣|梗|表情)/i, 'smile'],
  [/(学习|书|资料|教育|论文|学术|课程|笔记)/i, 'book'],
  [/(设计|素材|图|ai|绘|icon|字体|配色)/i, 'star'],
];

/** 分类名 → 图标 key（匹配不到回落 tag） */
export function pickCategoryIcon(name) {
  const text = String(name || '');
  for (const [pattern, key] of ICON_RULES) {
    if (pattern.test(text)) return key;
  }
  return 'tag';
}

/** 输出一个线性图标的 svg 字符串 */
export function renderIconSvg(key, className = '') {
  const path = ICON_PATHS[key] || ICON_PATHS.tag;
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

/**
 * 按「主分类」把书签分组。主分类 = categoryIds[0]（多分类时第一个为主分类）。
 * 分组顺序跟随分类表顺序（rootCategories 深度优先），没有书签的分类不出块，
 * 无分类的书签统一放到最后的「未分类」块。
 */
export function groupSitesByCategory(sites, rootCategories = []) {
  const orderedIds = [];
  const nameById = new Map();
  const walk = (cats) => {
    cats.forEach(cat => {
      orderedIds.push(cat.id);
      nameById.set(cat.id, cat.catelog);
      if (cat.children?.length) walk(cat.children);
    });
  };
  walk(rootCategories);

  const buckets = new Map();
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
    if (!buckets.has(primaryId)) buckets.set(primaryId, []);
    buckets.get(primaryId).push(site);
  });

  const groups = orderedIds
    .filter(id => buckets.has(id))
    .map(id => ({ id: String(id), name: nameById.get(id) || '未分类', sites: buckets.get(id) }));

  // 分类表里没有的 id（脏数据/已删分类）也补成块，避免书签凭空消失
  buckets.forEach((groupSites, id) => {
    if (orderedIds.includes(id)) return;
    const name = groupSites[0]?.categoryNames?.[0] || groupSites[0]?.catelog_name || '未分类';
    groups.push({ id: String(id), name, sites: groupSites });
  });

  if (uncategorized.length > 0) {
    groups.push({ id: 'uncategorized', name: '未分类', sites: uncategorized });
  }

  return groups;
}

/**
 * 渲染首页分组区块
 * @param {Array} groups - groupSitesByCategory 的结果
 * @param {string} gridClass - 每个区块内部网格的类名（列数/风格在这里）
 * @param {(sites: Array) => string} renderCards - 渲染一组卡片 HTML 的函数
 */
export function renderHomeSections(groups, gridClass, renderCards) {
  return groups.map(group => {
    const count = group.sites.length;
    return `
    <section class="home-group" data-group-id="${escapeHTML(group.id)}">
      <header class="home-group-head">
        <h2 class="home-group-title"><span class="home-group-mark" aria-hidden="true"></span>${escapeHTML(group.name)}</h2>
        <span class="home-group-count">${count}</span>
      </header>
      <div class="sites-grid ${gridClass}" data-group-grid="${escapeHTML(group.id)}">${renderCards(group.sites)}</div>
    </section>`;
  }).join('');
}

import test from 'node:test';
import assert from 'node:assert/strict';

import { groupSitesByCategory, renderHomeSections } from '../functions/lib/home-groups.js';
import {
  CATEGORY_ICONS,
  normalizeCategoryIcon,
  pickCategoryIcon,
  renderCategoryIconSvg,
} from '../functions/lib/category-icons.js';
import { renderHome } from './helpers/render-home.mjs';

// 分类树：娱乐(1) → 在线看(2)、视频平台(3)；工具(4) 是独立根分类
const categoryTree = [
  {
    id: 1,
    catelog: '娱乐',
    icon: '',
    children: [
      { id: 2, catelog: '在线看', icon: 'play', children: [] },
      { id: 3, catelog: '视频平台', icon: '', children: [] },
    ],
  },
  { id: 4, catelog: '工具', icon: '', children: [] },
];

test('子分类的书签归到根分类块，并统计每个子分类的命中数量', () => {
  const sites = [
    { id: 1, name: 'A', categoryIds: [2], categoryNames: ['在线看'] },
    { id: 2, name: 'B', categoryIds: [2], categoryNames: ['在线看'] },
    { id: 3, name: 'C', categoryIds: [1], categoryNames: ['娱乐'] },
    { id: 4, name: 'D', categoryIds: [3], categoryNames: ['视频平台'] },
    { id: 5, name: 'E', categoryIds: [4], categoryNames: ['工具'] },
  ];

  const groups = groupSitesByCategory(sites, categoryTree);
  const names = groups.map(group => group.name);
  assert.deepEqual(names, ['娱乐', '工具']);

  const ent = groups[0];
  assert.equal(ent.sites.length, 4);
  assert.equal(ent.directCount, 1);
  assert.deepEqual(ent.children, [
    { id: '2', name: '在线看', count: 2 },
    { id: '3', name: '视频平台', count: 1 },
  ]);
  // 没有子分类的根块不出标签行
  assert.deepEqual(groups[1].children, []);
});

test('无分类的书签落到「未分类」块，不会因为父分类归组而丢失', () => {
  const groups = groupSitesByCategory([{ id: 9, name: 'X', categoryIds: [] }], categoryTree);
  assert.equal(groups.at(-1).id, 'uncategorized');
  assert.equal(groups.at(-1).sites.length, 1);
});

test('分组区块渲染「父分类直接内容 + 子分类」标签，不再显示聚合全部', () => {
  const groups = groupSitesByCategory(
    [
      { id: 1, name: 'A', categoryIds: [2] },
      { id: 2, name: 'B', categoryIds: [1] },
    ],
    categoryTree
  );
  const html = renderHomeSections(groups, 'sites-grid', sites => sites.map(site => `<div data-id="${site.id}"></div>`).join(''));

  assert.match(html, /class="home-group"/);
  assert.match(html, /class="hg-tab hg-tab-parent is-active" data-hg-tab="self" data-hg-kind="parent"[^>]*>娱乐<span class="hg-tab-count">1<\/span>/);
  assert.match(html, /data-hg-tab="2" data-hg-kind="child"[^>]*>在线看<span class="hg-tab-count">1<\/span>/);
  assert.doesNotMatch(html, /data-hg-tab="all"/);
  assert.match(html, /data-group-grid="1"/);
});

test('父分类没有直接书签时不渲染父级空标签，默认选中第一个有内容的子分类', () => {
  const groups = groupSitesByCategory(
    [{ id: 1, name: 'A', categoryIds: [2] }],
    categoryTree
  );
  const html = renderHomeSections(groups, 'sites-grid', sites => sites.map(site => `<div data-id="${site.id}"></div>`).join(''));

  assert.doesNotMatch(html, /data-hg-tab="self"/);
  assert.match(html, /class="hg-tab is-active" data-hg-tab="2"/);
  assert.match(html, /data-initial-tab="2"/);
});

test('通过 catalog 打开子分类时点亮对应子标签', () => {
  const groups = groupSitesByCategory(
    [
      { id: 1, name: 'A', categoryIds: [2] },
      { id: 2, name: 'B', categoryIds: [1] },
    ],
    categoryTree
  );
  const html = renderHomeSections(
    groups,
    'sites-grid',
    sites => sites.map(site => `<div data-id="${site.id}"></div>`).join(''),
    { activeCatalogId: '2' }
  );

  assert.match(html, /class="hg-tab is-active" data-hg-tab="2"/);
  assert.doesNotMatch(html, /data-hg-tab="self"[^>]*is-active/);
});

test('分类图标：自定义 key 优先，非法 key 回落名称关键词，名称也没命中用 tag', () => {
  assert.equal(pickCategoryIcon('随便什么名字', 'game'), 'game');
  assert.equal(pickCategoryIcon('娱乐', 'play'), 'play');
  assert.equal(pickCategoryIcon('在线看', ''), 'play');
  assert.equal(pickCategoryIcon('影视大全', ''), 'film');
  assert.equal(pickCategoryIcon('神秘分类', ''), 'tag');
  assert.equal(pickCategoryIcon('游戏', 'not-exist-icon'), 'game');
});

test('normalizeCategoryIcon 只接受图标库里的 key', () => {
  assert.equal(normalizeCategoryIcon('game'), 'game');
  assert.equal(normalizeCategoryIcon('  film  '), 'film');
  assert.equal(normalizeCategoryIcon(''), '');
  assert.equal(normalizeCategoryIcon(null), '');
  assert.equal(normalizeCategoryIcon('evil<script>'), '');
});

test('图标库覆盖常用分类，且渲染出的 svg 都是内联路径（无外链）', () => {
  ['game', 'film', 'music', 'code', 'book', 'shop', 'tool', 'tag', 'auto'].forEach(key => {
    assert.ok(CATEGORY_ICONS[key], `缺少图标 ${key}`);
  });
  const svg = renderCategoryIconSvg('game', 'rail-icon');
  assert.match(svg, /^<svg class="rail-icon" viewBox="0 0 24 24"/);
  assert.match(svg, /<path d="/);
  assert.doesNotMatch(svg, /https?:/);
});

test('首页侧栏把子分类渲染成缩进子项，选中子项时父项高亮', async () => {
  const html = await renderHome(
    [],
    {},
    'https://example.com/?catalog=2',
    [
      { id: 1, catelog: '娱乐', sort_order: 1, parent_id: 0, icon: '' },
      { id: 2, catelog: '在线看', sort_order: 1, parent_id: 1, icon: 'play' },
    ]
  );

  assert.match(html, /class="rail-children"/);
  assert.match(html, /rail-item rail-item-child active/);
  // 选中的是子分类 2 → 父项带 has-active-child
  assert.match(html, /rail-item rail-item-root has-active-child/);
});

test('首页侧栏私密分类在右侧显示带锁的独立徽标', async () => {
  const html = await renderHome(
    [],
    {},
    'https://example.com/?private-category-test=1',
    [
      { id: 1, catelog: '私密资料', sort_order: 1, parent_id: 0, icon: '', is_private: 1 },
      { id: 2, catelog: '公开分类', sort_order: 2, parent_id: 0, icon: '', is_private: 0 },
    ]
  );

  assert.match(html, /class="[^"]*rail-item-private[^"]*" data-private="1"/);
  assert.match(html, /class="rail-count rail-count-private" title="私密分类" aria-label="私密分类"[^>]*><svg class="rail-lock-icon"/);
  assert.match(html, /class="rail-count rail-count-private"[^>]*>.*?<\/svg><span>1<\/span>/);
  // 公开分类不套用私密徽标
  assert.doesNotMatch(html, /<a href="\?catalog=2"[^>]*data-private="1"/);
  assert.doesNotMatch(html, /<a href="\?catalog=2"[^>]*rail-item-private/);
  assert.equal((html.match(/rail-count-private/g) || []).length, 1);
});

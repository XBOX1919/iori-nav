import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { parseSettings } from '../functions/lib/settings-parser.js';
import { buildCardGridLayout } from '../functions/lib/home-layout.js';

// 手机端首页体验优化集中在 style.css 末尾的一段移动端规则里：
// 头部留白、统计行、分组块、少卡分组自适应铺满、深色模式文字对比度。
const css = readFileSync('public/css/style.css', 'utf8');
const markerIndex = css.indexOf('手机端首页体验优化');
const mobileCss = markerIndex >= 0 ? css.slice(markerIndex) : '';

test('mobile home styles are present', () => {
  assert.ok(markerIndex >= 0, 'style.css 应保留手机端首页体验优化区段');
  assert.match(mobileCss, /@media \(max-width: 767px\)/);
  assert.match(mobileCss, /@media \(max-width: 549px\)/);
});

test('mobile header removes doubled vertical padding while keeping clear of fixed buttons', () => {
  // header 是 body > #app-scroll > main.main-content > header，不是 body 的直接子元素
  assert.match(
    mobileCss,
    /body:not\(\.mobile-page-style3\) > #app-scroll > \.main-content > header\s*\{[^}]*padding-top:\s*2\.25rem !important/,
  );
  assert.match(
    mobileCss,
    /@media \(max-width: 549px\)\s*\{[\s\S]*?body:not\(\.mobile-page-style3\) > #app-scroll > \.main-content > header\s*\{[^}]*padding-top:\s*3\.35rem !important/,
  );
  assert.match(mobileCss, /\.home-title-block h1\s*\{[^}]*font-size:\s*1\.625rem/);
  // category-pos-left 的头部内容包在 header > div.max-w-4xl.py-8 里，没有 .home-horizontal-header
  assert.match(
    mobileCss,
    /body:not\(\.mobile-page-style3\) > #app-scroll > \.main-content > header > div:not\(\.home-horizontal-header\)\s*\{[^}]*padding-top:\s*0 !important/,
  );
});

test('custom wallpaper header text stays readable on mobile', () => {
  assert.match(
    mobileCss,
    /body\.custom-wallpaper:not\(\.mobile-page-style3\) \.home-title-block h1\s*\{[^}]*text-shadow:/,
  );
  assert.match(
    mobileCss,
    /body\.custom-wallpaper:not\(\.mobile-page-style3\) \.home-title-block p\s*\{[^}]*text-shadow:/,
  );
});

test('mobile stats row stays single-line and readable in dark mode', () => {
  assert.match(mobileCss, /\.home-stats-row h2\[data-role="list-heading"\]\s*\{[^}]*font-size:\s*1rem/);
  assert.match(mobileCss, /\.home-stats-row #hitokoto\s*\{[^}]*-webkit-line-clamp:\s*1/);
  assert.match(mobileCss, /html\.dark \.home-stats-row h2\[data-role="list-heading"\]\s*\{[^}]*color:\s*#f3f4f6/);
});

test('mobile 2/3 column grids use auto-fit and never touch 4-column layout', () => {
  assert.match(
    mobileCss,
    /\.sites-grid\.grid-cols-3\.mobile-card-style1,\s*\.sites-grid\.grid-cols-3\.mobile-card-style2\s*\{[^}]*repeat\(auto-fit, minmax\(max\(108px, calc\(\(100% - 16px\) \/ 3\)\), 1fr\)\) !important/,
  );
  assert.match(
    mobileCss,
    /\.sites-grid\.grid-cols-2\.mobile-card-style1,\s*\.sites-grid\.grid-cols-2\.mobile-card-style2\s*\{[^}]*repeat\(auto-fit, minmax\(max\(126px, calc\(\(100% - 8px\) \/ 2\)\), 1fr\)\) !important/,
  );
  assert.doesNotMatch(mobileCss, /\.sites-grid\.grid-cols-4[^{]*\{[^}]*auto-fit/);
  // 4 列窄屏紧凑规则仍由原有断点负责
  assert.match(css, /@media \(max-width: 389px\)\s*\{[\s\S]*?\.sites-grid\.grid-cols-3\.mobile-card-style2/);
});

test('single visible card switches style-2 to a horizontal row even when tab filtering hides siblings', () => {
  const singleVisible = /\.sites-grid:is\(\.grid-cols-1, \.grid-cols-2, \.grid-cols-3\):not\(:has\(> \.site-card:not\(\[data-tab-hidden="true"\]\) ~ \.site-card:not\(\[data-tab-hidden="true"\]\)\)\)\.mobile-card-style2/;
  assert.match(mobileCss, singleVisible);
  assert.match(mobileCss, /flex-direction:\s*row !important/);
  assert.match(mobileCss, /\.site-card\.style-2 \.flex-1\s*\{[^}]*align-items:\s*flex-start !important/);
});

test('mobile card padding and icon sizes are compact without overriding custom mobile icon size', () => {
  assert.match(mobileCss, /\.sites-grid:is\(\.grid-cols-2, \.grid-cols-3\)\.mobile-card-style2 \.site-card-content\s*\{[^}]*padding:\s*0\.625rem 0\.5rem/);
  assert.match(mobileCss, /\.sites-grid\.mobile-card-style2\.grid-cols-3:not\(\.mobile-card-icon-custom\) \.site-card\.style-2 \.site-icon/);
  assert.match(mobileCss, /width:\s*2\.25rem !important/);
  // style1 的紧凑内边距不能泄漏到 4 列布局上
  assert.doesNotMatch(mobileCss, /\.sites-grid\.mobile-card-style1 \.site-card-content\s*\{/);
});

test('desktop and mobile icon size classes are scoped to their own breakpoint', () => {
  // 线上真实事故：只设了桌面图标大小（50px）、手机端留空时，网格仍带 card-icon-custom，
  // 手机端没有 --card-icon-size → width:var(...) 失效退回 auto，图标按原图尺寸（最大 2000px）
  // 铺满屏幕。现在桌面只挂 card-icon-custom，手机只挂 mobile-card-icon-custom。
  const desktopOnly = buildCardGridLayout(parseSettings([{ key: 'card_icon_size', value: '50' }]));
  assert.match(desktopOnly.gridClass, /(?:^| )card-icon-custom(?: |$)/);
  assert.doesNotMatch(desktopOnly.gridClass, /mobile-card-icon-custom/);

  const mobileOnly = buildCardGridLayout(parseSettings([{ key: 'mobile_card_icon_size', value: '36' }]));
  assert.match(mobileOnly.gridClass, /(?:^| )mobile-card-icon-custom(?: |$)/);
  assert.doesNotMatch(mobileOnly.gridClass, /(?:^| )card-icon-custom(?: |$)/);

  const both = buildCardGridLayout(parseSettings([
    { key: 'card_icon_size', value: '50' },
    { key: 'mobile_card_icon_size', value: '36' },
  ]));
  assert.match(both.gridClass, /card-icon-custom mobile-card-icon-custom/);

  assert.doesNotMatch(
    buildCardGridLayout(parseSettings([])).gridClass,
    /card-icon-custom/,
  );

  // CSS 层同样按断点隔离，并保留变量兜底，旧缓存 HTML 也不会再撑爆
  const iconCss = css.slice(css.indexOf('自定义图标尺寸：后台'), css.indexOf('.site-card.style-3 .flex-1'));
  assert.match(iconCss, /#sitesGrid\s*\{[^}]*--card-icon-size:\s*2\.5rem/);
  assert.match(iconCss, /@media \(min-width: 768px\)\s*\{[\s\S]*?\.card-icon-custom \.site-card \.site-icon\s*\{[^}]*width: var\(--card-icon-size\) !important/);
  // 手机自定义尺寸放在文件末尾并带 #sitesGrid 提权，避免被 <400px / <389px 的紧凑规则覆盖
  assert.match(css, /#sitesGrid \.mobile-card-icon-custom \.site-card \.site-icon\s*\{[^}]*width: var\(--card-icon-size\) !important/);
  assert.ok(css.lastIndexOf('#sitesGrid .mobile-card-icon-custom') > css.indexOf('@media (max-width: 389px)'), '手机自定义图标规则应位于窄屏紧凑规则之后');
});
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

test('mobile card padding and icon sizes are compact without overriding custom icon size', () => {
  assert.match(mobileCss, /\.sites-grid:is\(\.grid-cols-2, \.grid-cols-3\)\.mobile-card-style2 \.site-card-content\s*\{[^}]*padding:\s*0\.625rem 0\.5rem/);
  assert.match(mobileCss, /\.sites-grid\.mobile-card-style2\.grid-cols-3:not\(\.card-icon-custom\) \.site-card\.style-2 \.site-icon/);
  assert.match(mobileCss, /width:\s*2\.25rem !important/);
  // style1 的紧凑内边距不能泄漏到 4 列布局上
  assert.doesNotMatch(mobileCss, /\.sites-grid\.mobile-card-style1 \.site-card-content\s*\{/);
});
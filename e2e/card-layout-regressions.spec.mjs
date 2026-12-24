import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { renderSiteCards } from '../functions/lib/card-renderer.js';
import { buildCardHydrationState } from '../functions/lib/card-model.js';
import { parseSettings } from '../functions/lib/settings-parser.js';
import { buildCardGridLayout } from '../functions/lib/home-layout.js';
import { groupSitesByCategory, renderHomeSections } from '../functions/lib/home-groups.js';

// 首页重构成「每个分类一块 .home-group，块内 .sites-grid 才是卡片网格」之后，
// 外层 #sitesGrid 只是纵向堆叠容器。这里的夹具必须走 SSR 同一条渲染链路，
// 否则量到的是外层容器，列数断言会假通过、卡片宽度断言会量到塌陷的嵌套网格。
const rootCategories = [{ id: 1, catelog: 'Tools', children: [] }];
const sites = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  name: 'Google',
  url: 'https://example.com',
  desc: 'Search tools',
  catelog_id: 1,
  catelog_name: 'Tools',
  categoryIds: [1],
}));

for (const mode of ['home', 'preview']) {
  for (const style of ['style1', 'style2']) {
    test(`four-column ${style} keeps titles and icons inside cards in ${mode}`, async ({ page }) => {
      const settings = parseSettings([
        { key: 'mobile_layout_card_style', value: style },
        { key: 'mobile_layout_grid_cols', value: '4' },
        { key: 'mobile_layout_hide_desc', value: 'false' },
        { key: 'mobile_layout_hide_links', value: 'false' },
      ]);
      const files = mode === 'home' ? ['style.css', 'tailwind.min.css']
        : ['admin-preview-shell.css', 'admin-preview-cards.css', 'admin-card-preview.css', 'tailwind.min.css'];
      const css = files.map(file => readFileSync(new URL(`../public/css/${file}`, import.meta.url), 'utf8')).join('\n');
      const groups = groupSitesByCategory(sites, rootCategories);
      const markup = mode === 'home'
        ? `<main class="main-content"><section class="max-w-7xl mx-auto px-4 sm:px-6 pb-12"><div class="rounded-2xl"><div id="sitesGrid" class="home-sections">${renderHomeSections(groups, buildCardGridLayout(settings).gridClass, list => renderSiteCards(list, settings), {})}</div></div></section></main>`
        : '<div id="homeLivePreview" class="home-live-preview" data-device="mobile" style="height:680px"><div class="home-live-preview-frame"><main class="live-preview-page"><div class="live-card-grid" data-preview-role="cardGrid"></div></main></div></div>';
      await page.setViewportSize({ width: 375, height: 720 });
      await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><style>
        body { margin: 0; } * { transition: none !important; }
        .site-card { animation: none !important; opacity: 1 !important; transform: none !important; }
      </style><body>${markup}</body>`);
      if (mode === 'home') {
        await page.evaluate(state => {
          window.IORI_CARD_CONFIGS = state.configs;
          window.IORI_SITES = state.cards;
          window.IORI_GROUPS = state.groups;
          window.IORI_CATEGORY_PARENTS = state.parents;
        }, {
          ...buildCardHydrationState(sites, settings),
          groups: groups.map(group => ({ id: group.id, name: group.name, directCount: group.directCount || 0, children: group.children || [] })),
          parents: { 1: 0 },
        });
        await page.addScriptTag({ path: 'public/js/home-cards.js' });
        await page.evaluate(() => window.IoriHome.createCardController().init());
      } else {
        await page.evaluate(({ settings, sites }) => {
          window.AdminSettings = {
            currentSettings: settings,
            previewData: {
              isPreviewModalVisible: () => true,
              getPreviewCategoryTree: () => [], flattenCategoryNames: () => [],
              getPreviewCardsState: () => ({ isLoaded: true, total: sites.length, cards: sites.map(site => ({ ...site, hasValidUrl: true, displayUrl: site.url })) }),
            },
            previewNav: { renderCategoryNav() {} },
          };
        }, { settings, sites });
        await page.addScriptTag({ path: 'public/js/admin-settings-preview-shared.js' });
        await page.addScriptTag({ path: 'public/js/admin-settings-preview-render.js' });
        await page.evaluate(() => window.AdminSettings.previewRender.renderFullPreview());
      }
      // 断言的是真正的卡片网格：首页是分组内的 [data-group-grid]，预览是预览分组内的 .sites-grid
      const grid = page.locator(mode === 'home' ? '[data-group-grid]' : '[data-preview-role="cardGrid"] .sites-grid');
      for (const width of [320, 375, 390, 430, 767]) {
        await page.setViewportSize({ width, height: 720 });
        const geometry = await grid.first().evaluate(grid => ({
          columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
          cards: [...grid.querySelectorAll('.site-card')].map(card => {
            const bounds = card.getBoundingClientRect();
            const icon = card.querySelector('.site-icon').getBoundingClientRect();
            const title = card.querySelector('.site-title').getBoundingClientRect();
            return { left: bounds.left, right: bounds.right, iconLeft: icon.left, iconRight: icon.right, titleWidth: title.width, titleRight: title.right };
          }),
        }));
        expect(geometry.columns).toBe(4);
        expect(geometry.cards.length).toBeGreaterThan(0);
        for (const card of geometry.cards) {
          expect(card.titleWidth, `${mode} ${style} at ${width}px`).toBeGreaterThanOrEqual(24);
          expect(card.iconLeft).toBeGreaterThanOrEqual(card.left);
          expect(card.iconRight).toBeLessThanOrEqual(card.right);
          expect(card.titleRight).toBeLessThanOrEqual(card.right);
        }
      }
    });
  }
}

test('sites without any category stay visible instead of being filtered out', async ({ page }) => {
  // 导入的书签可能完全没带分类（或分类记录已被删除），这类书签会落到「未分类」块。
  // 早期逻辑拿空的 data-primary-cat 和块 id 比较，判定「不属于本块」，
  // 会把整块卡片标成 data-tab-hidden：首页少一块书签，看起来像数据丢了。
  const settings = parseSettings([{ key: 'mobile_layout_grid_cols', value: '4' }]);
  const orphans = [
    { id: 1, name: 'Google', url: 'https://example.com' },
    { id: 2, name: 'GitHub', url: 'https://github.com' },
  ];
  const css = ['style.css', 'tailwind.min.css'].map(file => readFileSync(new URL(`../public/css/${file}`, import.meta.url), 'utf8')).join('\n');
  await page.setViewportSize({ width: 375, height: 720 });
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><style>
      body { margin: 0; } * { transition: none !important; }
      .site-card { animation: none !important; opacity: 1 !important; transform: none !important; }
    </style><body><main class="main-content"><section class="max-w-7xl mx-auto px-4 sm:px-6 pb-12"><div class="rounded-2xl"><div id="sitesGrid" class="home-sections">${renderSiteCards(orphans, settings)}</div></div></section></main></body>`);
  await page.evaluate(state => {
    window.IORI_CARD_CONFIGS = state.configs;
    window.IORI_SITES = state.cards;
  }, buildCardHydrationState(orphans, settings));
  await page.addScriptTag({ path: 'public/js/home-cards.js' });
  await page.evaluate(() => window.IoriHome.createCardController().init());
  await expect(page.locator('[data-group-grid] .site-card')).toHaveCount(2);
  const widths = await page.locator('[data-group-grid] .site-card').evaluateAll(cards => cards.map(card => card.getBoundingClientRect().width));
  for (const width of widths) expect(width).toBeGreaterThan(0);
});

test('custom icon size survives a client re-render', async ({ page }) => {
  // 后台设了「图标大小」后，SSR 会把 card-icon-custom 写进网格类名、把 --card-icon-size
  // 写到 #sitesGrid 上。前端重渲染如果自己另拼一份类名（历史实现就是），这一类名会丢，
  // 图标立刻回到默认尺寸——用户改了设置，一缩放窗口就「变回去」。
  const settings = parseSettings([
    { key: 'card_icon_size', value: '48' },
    { key: 'layout_card_style', value: 'style1' },
  ]);
  const { gridClass } = buildCardGridLayout(settings);
  const css = ['style.css', 'tailwind.min.css'].map(file => readFileSync(new URL(`../public/css/${file}`, import.meta.url), 'utf8')).join('\n');
  const groups = groupSitesByCategory(sites, rootCategories);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><style>
      body { margin: 0; } * { transition: none !important; }
      .site-card { animation: none !important; opacity: 1 !important; transform: none !important; }
      @media (min-width: 768px) { #sitesGrid { --card-icon-size: 48px; } }
    </style><body><main class="main-content"><section class="max-w-7xl mx-auto px-4 sm:px-6 pb-12"><div class="rounded-2xl"><div id="sitesGrid" class="home-sections">${renderHomeSections(groups, gridClass, list => renderSiteCards(list, settings), {})}</div></div></section></main></body>`);
  await page.evaluate(state => {
    window.IORI_CARD_CONFIGS = state.configs;
    window.IORI_SITES = state.cards;
    window.IORI_GROUPS = state.groups;
    window.IORI_CATEGORY_PARENTS = state.parents;
    // 线上由 SSR 注入，这里照抄同一份（前端重渲染会优先复用它）
    window.IORI_LAYOUT_CONFIG = { gridClass: state.gridClass, ssrCatalogId: 'all' };
  }, {
    ...buildCardHydrationState(sites, settings),
    groups: groups.map(group => ({ id: group.id, name: group.name, directCount: group.directCount || 0, children: group.children || [] })),
    parents: { 1: 0 },
    gridClass,
  });
  await page.addScriptTag({ path: 'public/js/home-cards.js' });
  // init() 会强制重渲染一次，等于「已经过一次客户端重绘」
  await page.evaluate(() => window.IoriHome.createCardController().init());

  const grid = page.locator('[data-group-grid]').first();
  const icon = grid.locator('.site-icon').first();
  await expect(grid).toHaveClass(/card-icon-custom/);
  await expect(icon).toHaveCSS('width', '48px');

  // 跨断点会再触发一次重渲染，自定义图标尺寸仍要保留
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(grid).toHaveClass(/card-icon-custom/);
  await expect(icon).toHaveCSS('width', '48px');
});

test('style three keeps its transparent shell throughout the frosted flip animation', async ({ page }) => {
  const css = ['style.css', 'tailwind.min.css'].map(file => readFileSync(new URL(`../public/css/${file}`, import.meta.url), 'utf8')).join('\n');
  const cards = renderSiteCards([{ id: 1, name: 'Example', url: 'https://example.com' }], {
    layout_card_style: 'style3', layout_background_transparency: '65',
  });
  await page.setContent(`<!doctype html><style>${css}</style><style>* { transition: none !important; }</style>
    <div id="sitesGrid" style="--card-background-opacity:.35;--card-background-filter:blur(15px)">${cards}</div>`);
  const card = page.locator('.site-card');
  await card.evaluate(card => {
    card.classList.add('card-anim-flipIn');
    card.getAnimations().forEach(animation => animation.pause());
  });
  for (const dark of [false, true]) {
    await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), dark);
    for (const time of [0, 300, 680]) {
      await card.evaluate((card, time) => card.getAnimations().forEach(animation => { animation.currentTime = time; }), time);
      await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(card).toHaveCSS('border-top-width', '0px');
      await expect(card).toHaveCSS('box-shadow', 'none');
      await expect(card).toHaveCSS('backdrop-filter', 'none');
      await expect(card.locator('.site-icon')).toHaveCSS('backdrop-filter', 'blur(15px)');
    }
  }
});

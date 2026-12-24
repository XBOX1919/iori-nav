import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { renderSiteCards } from '../functions/lib/card-renderer.js';
import { buildCardHydrationState } from '../functions/lib/card-model.js';
import { parseSettings } from '../functions/lib/settings-parser.js';
import { buildCardGridLayout } from '../functions/lib/home-layout.js';
import { groupSitesByCategory, renderHomeSections } from '../functions/lib/home-groups.js';

test('点击侧栏父分类展示子分类标签与书签，不再出现空分类提示', async ({ page }) => {
  const rootCategories = [
    {
      id: 1,
      catelog: 'AI工具',
      icon: '',
      children: [
        { id: 2, catelog: 'AI对话', icon: '', children: [] },
        { id: 3, catelog: '桌面端', icon: '', children: [] },
      ],
    },
  ];
  const sites = [
    {
      id: 11,
      name: 'Chat',
      url: 'https://chat.example',
      desc: 'AI chat',
      catelog_id: 2,
      catelog_name: 'AI对话',
      categoryIds: [2],
      categoryNames: ['AI对话'],
    },
    {
      id: 12,
      name: 'DeskApp',
      url: 'https://desk.example',
      desc: 'Desktop app',
      catelog_id: 3,
      catelog_name: '桌面端',
      categoryIds: [3],
      categoryNames: ['桌面端'],
    },
  ];
  const settings = parseSettings([]);
  const gridClass = buildCardGridLayout(settings).gridClass;
  const groups = groupSitesByCategory(sites, rootCategories);
  const state = buildCardHydrationState(sites, settings);
  const css = ['style.css', 'tailwind.min.css']
    .map(file => readFileSync(new URL(`../public/css/${file}`, import.meta.url), 'utf8'))
    .join('\n');

  await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><style>
    * { transition: none !important; }
    .site-card { animation: none !important; opacity: 1 !important; transform: none !important; }
  </style><body>
    <aside id="sidebar" class="rail-nav">
      <a href="?catalog=1" data-id="1" title="AI工具" aria-label="AI工具" class="rail-item rail-item-root">AI工具</a>
    </aside>
    <main class="main-content"><div id="sitesGrid" class="home-sections">${renderHomeSections(groups, gridClass, list => renderSiteCards(list, settings), { activeCatalogId: '1' })}</div></main>
  </body>`);

  await page.evaluate(({ state, groups, gridClass }) => {
    window.IORI_CARD_CONFIGS = state.configs;
    window.IORI_SITES = state.cards;
    window.IORI_GROUPS = groups.map(group => ({
      id: group.id,
      name: group.name,
      directCount: group.directCount || 0,
      children: group.children || [],
    }));
    window.IORI_CATEGORY_PARENTS = { 1: 0, 2: 1, 3: 1 };
    window.IORI_LAYOUT_CONFIG = { ssrCatalogId: '1', rememberLastCategory: false, gridClass };
    window.IoriHome = window.IoriHome || {};
    window.IoriHome.closeSidebarMenu = () => {};
    window.IoriHome.updateHeading = () => {};
  }, { state, groups, gridClass });

  await page.addScriptTag({ path: 'public/js/home-cards.js' });
  await page.addScriptTag({ path: 'public/js/home-category-nav.js' });
  await page.evaluate(() => {
    const controller = window.IoriHome.createCardController();
    window.IoriHome.cardController = controller;
    controller.init();
    window.IoriHome.initCategoryNavigation();
  });

  // 初始 SSR 就应展示父分类块和两个子标签
  await expect(page.locator('.home-group')).toHaveCount(1);
  await expect(page.locator('.hg-tab')).toHaveCount(2);
  await expect(page.locator('.site-card[data-id="11"]')).toBeVisible();
  await expect(page.locator('.site-card[data-id="12"]')).toBeHidden();

  // 客户端点击侧栏父分类：修复前只按精确 id 匹配导致 0 条并显示「暂无书签」
  await page.locator('#sidebar a[data-id="1"]').click();
  await expect(page.locator('.home-group')).toHaveCount(1);
  await expect(page.locator('.hg-tab')).toHaveCount(2);
  await expect(page.getByText('本分类下暂无书签')).toHaveCount(0);
  await expect(page.locator('.site-card[data-id="11"]')).toBeVisible();
  await expect(page.locator('.site-card[data-id="12"]')).toBeHidden();

  // 切换到另一个子分类后卡片跟着切换
  await page.locator('.hg-tab[data-hg-tab="3"]').click();
  await expect(page.locator('.site-card[data-id="12"]')).toBeVisible();
  await expect(page.locator('.site-card[data-id="11"]')).toBeHidden();
});
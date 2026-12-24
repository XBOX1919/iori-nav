import { test, expect } from '@playwright/test';

/**
 * 后台管理冒烟测试
 *
 * 凭据从环境变量读取，避免把管理员密码写进仓库：
 *   E2E_ADMIN_USER=xxx E2E_ADMIN_PASS=yyy npm run test:e2e
 * 未设置时自动跳过，不影响 CI 里的其他用例。
 */
const USER = process.env.E2E_ADMIN_USER;
const PASS = process.env.E2E_ADMIN_PASS;

// trace 会记录 fill 参数，失败产物中可能包含管理员密码，后台用例不保留 trace。
test.use({ trace: 'off' });

async function submitLogin(page, password) {
  await page.goto('/admin/login');
  await page.fill('#username', USER);
  await page.fill('#password', password);
  await page.click('button[type="submit"]');
}

async function logout(page) {
  await page.click('.logout-btn');
  await expect(page).toHaveURL(/\/admin\/login/);
}

test.describe('后台管理', () => {
  test('未登录访问 /admin 会跳转到登录页', async ({ page }) => {
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.getByRole('heading', { name: '管理员登录' })).toBeVisible();
  });

  test('密码错误时停留在登录页并给出提示', async ({ page }) => {
    test.skip(!USER || !PASS, '缺少 E2E_ADMIN_USER / E2E_ADMIN_PASS，跳过需要凭据的用例');

    // 先用正确凭据登录一次，无并发后续尝试时服务端会清空 IP 尝试计数，
    // 避免反复运行本用例累积到 5 次触发本地 10 分钟锁定
    await submitLogin(page, PASS);
    await expect(page).toHaveURL(/\/admin$/);
    await logout(page);

    await submitLogin(page, 'definitely-wrong-password');
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(page.locator('.error-message')).toContainText('账号或密码错误');
  });

  test('正确凭据可登录，并能正常退出', async ({ page }) => {
    test.skip(!USER || !PASS, '缺少 E2E_ADMIN_USER / E2E_ADMIN_PASS，跳过需要凭据的用例');

    await submitLogin(page, PASS);

    // 登录成功应跳转到后台首页
    await expect(page).toHaveURL(/\/admin$/);
    // 后台关键操作入口存在，说明页面真正渲染出来了
    await expect(page.locator('#addBookmarkBtn')).toBeVisible();

    // 退出后回到登录页
    await logout(page);
  });

  test('按需加载的后台弹窗与页签都能正常打开，首屏不加载它们', async ({ page }) => {
    test.skip(!USER || !PASS, '缺少 E2E_ADMIN_USER / E2E_ADMIN_PASS，跳过需要凭据的用例');

    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await submitLogin(page, PASS);
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.locator('#addBookmarkBtn')).toBeVisible();
    // 页面内容先于底部脚本可见，等全部核心脚本执行完（按需加载器、页签切换已就绪）再交互
    await page.waitForLoadState('load');
    await page.waitForFunction(() => typeof window.AdminLazy === 'object' && typeof window.AdminTabs === 'object');

    // 首屏只执行核心脚本：设置 / 图谱 / 体检等按需脚本此时不应被加载
    const initialScripts = await page.evaluate(() =>
      Array.from(document.scripts).map(script => script.getAttribute('src') || '')
    );
    expect(initialScripts.some(src => src.includes('/js/admin-settings.js'))).toBe(false);
    expect(initialScripts.some(src => src.includes('/js/admin-graph.js'))).toBe(false);
    expect(initialScripts.some(src => src.includes('/js/admin-health.js'))).toBe(false);

    // 设置弹窗：第一次点击触发整套设置脚本加载并打开弹窗
    await page.click('#settingsBtn');
    await expect(page.locator('#settingsModal')).toBeVisible();
    await expect(page.locator('#saveSettingsBtn')).toBeVisible();
    await page.click('#cancelSettingsBtn');
    await expect(page.locator('#settingsModal')).toBeHidden();

    // 分类列表页签：加载分类脚本，全局 fetchCategories 就绪且分类树不再是加载中
    await page.click('.tab-button[data-tab="categories"]');
    await page.waitForFunction(() => typeof window.fetchCategories === 'function');
    await expect(page.locator('#categoryTree')).toBeVisible();
    await expect(page.locator('#categoryTree')).not.toContainText('加载中');

    // 批量管理弹窗
    await page.click('.tab-button[data-tab="config"]');
    await page.click('#batchBtn');
    await expect(page.locator('#batchModal')).toBeVisible();
    await page.click('#closeBatchModal');
    await expect(page.locator('#batchModal')).toBeHidden();

    // 链接体检页签：脚本按需加载并渲染面板
    await page.click('.tab-button[data-tab="health"]');
    await expect(page.locator('#healthPanelRoot')).not.toBeEmpty();

    // 关系图谱页签：引擎与图谱脚本按需加载
    await page.click('.tab-button[data-tab="graph"]');
    await page.waitForFunction(() => typeof window.AdminGraph === 'object');

    expect(pageErrors).toEqual([]);
  });
});

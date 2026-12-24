import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve('public/admin/index.html'), 'utf8');
const lazyLoader = readFileSync(resolve('public/js/admin-lazy.js'), 'utf8');
const adminTabs = readFileSync(resolve('public/js/admin-tabs.js'), 'utf8');

// 首屏必需：保持普通 <script src>，按顺序执行
const CORE_SCRIPTS = [
  'admin-lazy.js',
  'admin-shared.js',
  'admin-category-chips.js',
  'admin-cache.js',
  'admin-bookmark-list.js',
  'admin-tabs.js',
  'admin-bookmark-privacy.js',
  'admin.js',
  'admin-bookmarks.js',
];

// 按需加载的 bundle 与内部顺序（顺序必须与依赖一致）
const LAZY_BUNDLES = {
  pending: ['admin-pending.js'],
  graph: ['home-graph-engine.js', 'admin-graph.js'],
  categories: ['category-icons.js', 'admin-categories.js'],
  batch: ['admin-batch.js'],
  health: ['admin-health.js'],
  settings: [
    'wallpaper-defaults.js',
    'admin-settings-defaults.js',
    'admin-settings-form.js',
    'admin-settings-core.js',
    'admin-settings-preview-shared.js',
    'admin-settings-preview-data.js',
    'admin-settings-preview-nav.js',
    'admin-settings-preview-animation.js',
    'admin-settings-preview-render.js',
    'admin-settings-preview-controls.js',
    'admin-settings-preview.js',
    'admin-settings-wallpaper.js',
    'admin-settings-ai.js',
    'admin-settings-backup-ui.js',
    'admin-settings-backup.js',
    'admin-settings-sync.js',
    'admin-settings.js',
  ],
  importexport: ['admin-import-export.js'],
};

const lazyTags = [...html.matchAll(
  /<script\s+type="text\/plain"\s+data-lazy-bundle="([^"]+)"\s+data-src="\/js\/([^"?]+)\?v=[a-zA-Z0-9]+"><\/script>/g
)].map(match => ({ bundle: match[1], file: match[2] }));

test('admin first screen only executes the core scripts', () => {
  for (const file of CORE_SCRIPTS) {
    const executable = new RegExp(`<script(?![^>]*type="text/plain")[^>]*src="/js/${file.replace('.', '\\.')}\\?v=[a-zA-Z0-9]+"`);
    assert.match(html, executable, `${file} 应作为普通脚本在首屏加载`);
  }
});

test('heavy admin modules are declared as lazy bundles in dependency order', () => {
  const expected = Object.entries(LAZY_BUNDLES).flatMap(([bundle, files]) =>
    files.map(file => ({ bundle, file }))
  );
  assert.deepEqual(lazyTags, expected, '后台按需脚本的 bundle 归属与顺序应保持不变');

  for (const { bundle, file } of lazyTags) {
    assert.ok(existsSync(resolve('public/js', file)), `${file} 文件不存在`);
    // 同一文件不能既按需又首屏执行
    const executable = new RegExp(`<script(?![^>]*type="text/plain")[^>]*src="/js/${file.replace('.', '\\.')}\\?v=`);
    assert.doesNotMatch(html, executable, `${file} 不应再以可执行脚本出现在首屏`);
    assert.ok(bundle.length > 0);
  }

  // 备份 UI 必须先于业务控制器加载（既有约定）
  const indexOf = (bundle, file) => lazyTags.findIndex(tag => tag.bundle === bundle && tag.file === file);
  assert.ok(indexOf('settings', 'admin-settings-backup-ui.js') < indexOf('settings', 'admin-settings-backup.js'));
  assert.ok(indexOf('settings', 'wallpaper-defaults.js') < indexOf('settings', 'admin-settings.js'));
  assert.ok(indexOf('graph', 'home-graph-engine.js') < indexOf('graph', 'admin-graph.js'));
  assert.ok(indexOf('categories', 'category-icons.js') < indexOf('categories', 'admin-categories.js'));
});

test('lazy loader covers every bundle and tab switching requests each tab bundle', () => {
  assert.match(lazyLoader, /window\.AdminLazy = \{ ensure \}/);
  for (const bundle of ['settings', 'batch', 'importexport']) {
    assert.match(lazyLoader, new RegExp(`bindClickBundle\\('${bundle}'`), `缺少点击触发 bundle: ${bundle}`);
  }
  for (const bundle of ['categories', 'pending', 'graph', 'health']) {
    assert.match(adminTabs, new RegExp(`AdminLazy\\?\\.ensure\\?\\.\\('${bundle}'\\)`), `页签切换未加载 bundle: ${bundle}`);
  }
});

test('static CSS references point at committed minified bundles', () => {
  const sources = [
    ['public/index.html', readFileSync(resolve('public/index.html'), 'utf8')],
    ['public/admin/index.html', html],
    ['functions/admin/login.js', readFileSync(resolve('functions/admin/login.js'), 'utf8')],
  ];
  const referenced = new Set();
  for (const [name, content] of sources) {
    for (const match of content.matchAll(/\/css\/([^"?]+\.css)\?v=[a-zA-Z0-9]+/g)) {
      referenced.add(match[1]);
      assert.match(match[1], /\.min\.css$/, `${name} 应引用压缩后的 CSS，而不是 ${match[1]}`);
      assert.ok(existsSync(resolve('public/css', match[1])), `public/css/${match[1]} 不存在`);
    }
  }
  assert.ok(referenced.has('style.min.css'));
  assert.ok(referenced.has('login.min.css'));
  assert.ok(referenced.has('admin-layout.min.css'));
});
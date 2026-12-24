import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { onRequest } from '../functions/index.js';
import { renderSiteCards } from '../functions/lib/card-renderer.js';
import { parseSettings } from '../functions/lib/settings-parser.js';

const template = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function makeSite(id, catId, catName) {
  return {
    id,
    name: `Site ${id}`,
    url: `https://site${id}.example.com`,
    logo: `https://site${id}.example.com/icon.png`,
    desc: 'desc',
    catelog_id: catId,
    catelog_name: catName,
  };
}

test('renderSiteCards only marks cards above the global fold as high priority', () => {
  const settings = parseSettings([]);
  const sites = Array.from({ length: 10 }, (_, index) => makeSite(index + 1, 1, '工具'));

  const first = renderSiteCards(sites, settings);
  assert.equal((first.match(/fetchpriority="high"/g) || []).length, 8);
  assert.equal((first.match(/loading="lazy"/g) || []).length, 2);

  // 第二组从第 8 张之后开始：全部懒加载，不能再抢首屏带宽
  const second = renderSiteCards(sites, settings, { startIndex: 8 });
  assert.equal((second.match(/fetchpriority="high"/g) || []).length, 0);
  assert.equal((second.match(/loading="lazy"/g) || []).length, 10);
});

test('home SSR counts the above-fold image budget across all category groups', async () => {
  const categories = [
    { id: 1, catelog: '工具', sort_order: 1, parent_id: 0 },
    { id: 2, catelog: '学习', sort_order: 2, parent_id: 0 },
  ];
  const sites = [
    ...Array.from({ length: 12 }, (_, index) => makeSite(index + 1, 1, '工具')),
    ...Array.from({ length: 8 }, (_, index) => makeSite(index + 101, 2, '学习')),
  ];

  const env = {
    ASSETS: {
      async fetch() {
        return new Response(template);
      },
    },
    NAV_AUTH: {
      async get(key) {
        // 跳过真正的建表迁移，只验证首页渲染
        return key.startsWith('schema_migrated_') ? 'true' : null;
      },
      async put() {},
      async delete() {},
    },
    NAV_DB: {
      prepare(sql) {
        const statement = {
          bind: () => statement,
          async all() {
            if (sql.includes('FROM category')) return { results: categories };
            if (sql.includes('FROM settings')) return { results: [] };
            if (sql.includes('FROM sites')) return { results: sites };
            return { results: [] };
          },
          async first() {
            return null;
          },
          async run() {
            return { success: true, meta: { changes: 0 } };
          },
        };
        return statement;
      },
      async batch() {
        return [];
      },
    },
  };

  const response = await onRequest({
    request: new Request('https://example.com/?priority-test=1'),
    env,
    waitUntil() {},
  });

  assert.equal(response.status, 200);
  const html = await response.text();

  // 两个分组共 20 张卡片：按整页累计只应有前 8 张高优先级，其余 12 张懒加载。
  // 壁纸也带 fetchpriority="high"，这里只数卡片图标 <img data-logo-img>。
  const cardImgs = html.match(/<img[^>]*data-logo-img[^>]*>/g) || [];
  assert.equal(cardImgs.length, 20);
  assert.equal(cardImgs.filter(tag => tag.includes('fetchpriority="high"')).length, 8);
  assert.equal(cardImgs.filter(tag => tag.includes('loading="lazy"')).length, 12);
  assert.match(html, /data-group-grid="1"/);
  assert.match(html, /data-group-grid="2"/);
});
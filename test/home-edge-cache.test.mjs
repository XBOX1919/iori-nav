import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { onRequest } from '../functions/index.js';
import {
  getHomeEdgeCacheKey,
  markHomeCacheDirty,
  clearHomeCache,
  writeHomeEdgeCache,
} from '../functions/_middleware.js';
import { HOME_EDGE_CACHE_TTL } from '../functions/constants.js';

const template = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const EDGE_KEY = getHomeEdgeCacheKey('public');

function installFakeEdgeCache(t) {
  const store = new Map();
  const calls = { match: [], put: [], delete: [] };
  const keyOf = (request) => (typeof request === 'string' ? request : request.url);
  const fake = {
    async match(request) {
      const key = keyOf(request);
      calls.match.push(key);
      const hit = store.get(key);
      return hit ? hit.clone() : undefined;
    },
    async put(request, response) {
      calls.put.push(keyOf(request));
      store.set(keyOf(request), response.clone());
    },
    async delete(request) {
      const key = keyOf(request);
      calls.delete.push(key);
      return store.delete(key);
    },
  };
  Object.defineProperty(globalThis, 'caches', {
    value: { default: fake },
    configurable: true,
    writable: true,
  });
  t.after(() => {
    delete globalThis.caches;
  });
  return { store, calls };
}

function createEnv({ failData = false } = {}) {
  const categories = [{ id: 1, catelog: '工具', sort_order: 1, parent_id: 0 }];
  const sites = [{ id: 1, name: '边缘缓存书签', url: 'https://edge.example', logo: '', desc: '', catelog_id: 1, catelog_name: '工具' }];
  const kvStore = new Map();
  const dbReads = [];
  const env = {
    ASSETS: { async fetch() { return new Response(template); } },
    NAV_AUTH: {
      async get(key) {
        if (failData) throw new Error('KV unavailable');
        if (key.startsWith('schema_migrated_')) return 'true';
        return kvStore.get(key) ?? null;
      },
      async put(key, value) { kvStore.set(key, value); },
      async delete(key) { kvStore.delete(key); },
    },
    NAV_DB: {
      prepare(sql) {
        const statement = {
          bind: () => statement,
          async all() {
            if (failData) throw new Error('D1 unavailable');
            dbReads.push(sql);
            if (sql.includes('FROM category')) return { results: categories };
            if (sql.includes('FROM settings')) return { results: [] };
            if (sql.includes('FROM sites')) return { results: sites };
            return { results: [] };
          },
          async first() {
            if (failData) throw new Error('D1 unavailable');
            dbReads.push(sql);
            return null;
          },
          async run() { return { success: true, meta: { changes: 0 } }; },
        };
        return statement;
      },
      async batch() { return []; },
    },
  };
  return { env, dbReads };
}

async function requestHome(env, { url = 'https://example.com/', cookie = '' } = {}) {
  const pending = [];
  const headers = cookie ? { Cookie: cookie } : {};
  const response = await onRequest({
    request: new Request(url, { headers }),
    env,
    waitUntil: promise => pending.push(promise),
  });
  await Promise.all(pending);
  return response;
}

test('anonymous home render fills the edge cache and later requests are served without KV or D1', async (t) => {
  const { calls, store } = installFakeEdgeCache(t);
  const { env, dbReads } = createEnv();

  const first = await requestHome(env);
  assert.equal(first.status, 200);
  assert.notEqual(first.headers.get('X-Cache'), 'EDGE-HIT');
  assert.match(await first.text(), /边缘缓存书签/);
  assert.ok(calls.put.includes(EDGE_KEY), '匿名渲染成功后应写入边缘缓存');

  const stored = store.get(EDGE_KEY);
  assert.ok(stored);
  assert.equal(stored.headers.get('Cache-Control'), `public, max-age=${HOME_EDGE_CACHE_TTL}`);

  // 第二次访问：KV 与 D1 全部不可用也必须能打开（边缘命中不读它们）
  const readsBefore = dbReads.length;
  const offline = createEnv({ failData: true });
  const second = await requestHome(offline.env);
  assert.equal(second.status, 200);
  assert.equal(second.headers.get('X-Cache'), 'EDGE-HIT');
  assert.equal(second.headers.get('Cache-Control'), 'public, max-age=0, must-revalidate');
  assert.match(await second.text(), /边缘缓存书签/);
  assert.equal(offline.dbReads.length, 0);
  assert.equal(readsBefore > 0, true);
});

test('requests with an admin session cookie or a catalog query skip the edge cache', async (t) => {
  const { calls } = installFakeEdgeCache(t);
  const { env } = createEnv();

  // 先预热边缘缓存
  await writeHomeEdgeCache('public', '<html><body>edge-only</body></html>');

  const withCookie = await requestHome(env, { cookie: 'admin_session=stale-or-valid' });
  assert.notEqual(withCookie.headers.get('X-Cache'), 'EDGE-HIT');
  assert.match(await withCookie.text(), /边缘缓存书签/);
  assert.equal(calls.match.length, 0, '带登录态 cookie 的请求不能读边缘缓存');

  const deepLink = await requestHome(env, { url: 'https://example.com/?catalog=1' });
  assert.notEqual(deepLink.headers.get('X-Cache'), 'EDGE-HIT');
  assert.equal(calls.match.length, 0, '带查询参数的非缓存首页不走边缘缓存');
});

test('marking home cache dirty or clearing it deletes the public edge cache entry', async (t) => {
  const { calls } = installFakeEdgeCache(t);
  await writeHomeEdgeCache('public', '<html></html>');

  const kv = {
    async put() {},
    async delete() {},
    async get() { return null; },
  };
  const env = {
    NAV_AUTH: kv,
    NAV_DB: {
      prepare: () => ({
        bind() { return this; },
        async first() { return { value: '0' }; },
        async run() { return { success: true, meta: { changes: 1 } }; },
      }),
    },
  };

  await markHomeCacheDirty(env, 'public');
  assert.deepEqual(calls.delete, [EDGE_KEY]);

  // private 范围不会影响匿名（public）页面，不需要删边缘缓存
  await markHomeCacheDirty(env, 'private');
  assert.deepEqual(calls.delete, [EDGE_KEY]);

  await clearHomeCache(env, 'all');
  assert.deepEqual(calls.delete, [EDGE_KEY, EDGE_KEY]);
});
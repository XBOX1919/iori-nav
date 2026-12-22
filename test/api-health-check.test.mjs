import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestPost } from '../functions/api/health/check.js';

function createEnv({ sites = [], siteTags = [] } = {}) {
  const batches = [];

  const resolveAll = (sql, params) => {
    if (sql.includes('FROM sites WHERE id IN')) {
      const ids = new Set(params.map(Number));
      return { results: sites.filter(site => ids.has(site.id)) };
    }
    if (sql.includes('FROM site_tags WHERE site_id IN')) {
      const ids = new Set(params.map(Number));
      return { results: siteTags.filter(row => ids.has(row.site_id)) };
    }
    return { results: [] };
  };

  const env = {
    NAV_AUTH: {
      async get(key) {
        return key === 'session_token' ? '1700000000' : null;
      },
    },
    NAV_DB: {
      prepare(sql) {
        const make = params => ({
          sql,
          params,
          bind: (...next) => make(next),
          all: async () => resolveAll(sql, params),
          run: async () => ({ meta: { changes: 1 } }),
          first: async () => null,
        });
        return make([]);
      },
      async batch(statements) {
        batches.push(statements);
        return statements.map(() => ({ meta: { changes: 1 } }));
      },
    },
  };

  return { env, batches };
}

function buildRequest(body) {
  return new Request('https://example.com/api/health/check', {
    method: 'POST',
    headers: { Cookie: 'admin_session=token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function withFetchStub(map, fn) {
  const original = globalThis.fetch;

  globalThis.fetch = async url => {
    const target = String(url);
    for (const [prefix, status] of Object.entries(map)) {
      if (target.startsWith(prefix)) {
        return { status, url: target, body: null };
      }
    }
    throw new Error(`unstubbed fetch: ${target}`);
  };

  return Promise.resolve(fn()).finally(() => {
    globalThis.fetch = original;
  });
}

function statementsMatching(batches, keyword) {
  return batches.flat().filter(statement => String(statement.sql || '').includes(keyword));
}

test('体检接口：未登录返回 401', async () => {
  const { env } = createEnv();
  const request = new Request('https://example.com/api/health/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });

  const response = await onRequestPost({ request, env });
  assert.equal(response.status, 401);
});

test('体检接口：区分正常与死链，并只给死链自动打标', async () => {
  const sites = [
    { id: 1, name: '正常站', url: 'https://ok.example/' },
    { id: 2, name: '死链站', url: 'https://dead.example/' },
  ];
  const { env, batches } = createEnv({ sites });

  const response = await withFetchStub(
    { 'https://ok.example/': 200, 'https://dead.example/': 404 },
    () => onRequestPost({ request: buildRequest({ ids: [1, 2] }), env })
  );

  assert.equal(response.status, 200);
  const payload = await response.json();

  assert.equal(payload.data.checked, 2);
  assert.equal(payload.data.summary.ok, 1);
  assert.equal(payload.data.summary.dead, 1);
  assert.equal(payload.data.tagged, 1);

  const deadRow = payload.data.results.find(row => row.id === 2);
  assert.equal(deadRow.level, 'dead');
  assert.equal(deadRow.status, 404);

  const healthWrites = statementsMatching(batches, 'INSERT INTO site_health');
  assert.equal(healthWrites.length, 2);

  const tagWrites = statementsMatching(batches, 'INSERT OR IGNORE INTO site_tags');
  assert.equal(tagWrites.length, 1);
  assert.deepEqual(tagWrites[0].params, [2, '死链']);
});

test('体检接口：autoTag=false 时不写标签', async () => {
  const sites = [{ id: 5, name: '死链站', url: 'https://gone.example/' }];
  const { env, batches } = createEnv({ sites });

  await withFetchStub({ 'https://gone.example/': 410 }, () =>
    onRequestPost({ request: buildRequest({ ids: [5], autoTag: false }), env })
  );

  assert.equal(statementsMatching(batches, 'INSERT OR IGNORE INTO site_tags').length, 0);
});

test('体检接口：已标「忽略体检」的书签不打死链标', async () => {
  const sites = [{ id: 7, name: '要忽略', url: 'https://ignore.example/' }];
  const { env, batches } = createEnv({
    sites,
    siteTags: [{ site_id: 7, tag: '忽略体检' }],
  });

  const response = await withFetchStub({ 'https://ignore.example/': 404 }, () =>
    onRequestPost({ request: buildRequest({ ids: [7] }), env })
  );

  const payload = await response.json();
  assert.equal(payload.data.summary.dead, 1);
  assert.equal(payload.data.tagged, 0);
  assert.equal(statementsMatching(batches, 'INSERT OR IGNORE INTO site_tags').length, 0);
});

test('体检接口：403 不算死链，也不自动打标', async () => {
  const sites = [{ id: 9, name: '拒绝访问', url: 'https://forbidden.example/' }];
  const { env, batches } = createEnv({ sites });

  const response = await withFetchStub({ 'https://forbidden.example/': 403 }, () =>
    onRequestPost({ request: buildRequest({ ids: [9] }), env })
  );

  const payload = await response.json();
  assert.equal(payload.data.summary.blocked, 1);
  assert.equal(payload.data.summary.dead, 0);
  assert.equal(statementsMatching(batches, 'INSERT OR IGNORE INTO site_tags').length, 0);
});

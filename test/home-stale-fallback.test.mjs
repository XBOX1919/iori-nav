import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequest } from '../functions/index.js';
import { getHomeStaleCacheKey } from '../functions/_middleware.js';
import { withD1Retry, isTransientD1Error } from '../functions/lib/db-retry.js';

test('isTransientD1Error only matches retryable failures', () => {
  assert.equal(isTransientD1Error(new Error('D1_ERROR: too many requests')), true);
  assert.equal(isTransientD1Error(new Error('network connection lost')), true);
  assert.equal(isTransientD1Error(new Error('UNIQUE constraint failed: sites.url_key')), false);
  assert.equal(isTransientD1Error(new Error('near "SELEC": syntax error')), false);
  assert.equal(isTransientD1Error(null), false);
});

test('withD1Retry retries transient errors and returns the first success', async () => {
  let calls = 0;
  const result = await withD1Retry(async () => {
    calls += 1;
    if (calls < 3) throw new Error('D1_ERROR: too many requests');
    return 'ok';
  }, { retries: 2, baseDelayMs: 1 });

  assert.equal(result, 'ok');
  assert.equal(calls, 3);
});

test('withD1Retry does not retry deterministic errors', async () => {
  let calls = 0;
  await assert.rejects(
    withD1Retry(async () => {
      calls += 1;
      throw new Error('near "SELEC": syntax error');
    }, { retries: 2, baseDelayMs: 1 }),
  );
  assert.equal(calls, 1);
});

function createKv(entries = {}) {
  return {
    async get(key) {
      return entries[key] ?? null;
    },
    async put() {},
    async delete() {},
  };
}

test('home page serves the stale snapshot when D1 queries keep failing', async () => {
  const staleHtml = '<html><body>stale-snapshot</body></html>';
  const response = await onRequest({
    request: new Request('https://example.com/'),
    env: {
      ASSETS: {
        async fetch() {
          return new Response('<html><body>template</body></html>');
        },
      },
      NAV_AUTH: createKv({ [getHomeStaleCacheKey('public')]: staleHtml }),
      NAV_DB: {
        prepare() {
          throw new Error('D1_ERROR: too many requests');
        },
      },
    },
    waitUntil() {},
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Cache'), 'STALE');
  assert.equal(response.headers.get('X-Degraded'), '1');
  assert.equal(await response.text(), staleHtml);
});

test('catalog deep links also fall back to the stale snapshot when D1 fails', async () => {
  const staleHtml = '<html><body>stale-snapshot</body></html>';
  const response = await onRequest({
    request: new Request('https://example.com/?catalog=2'),
    env: {
      ASSETS: {
        async fetch() {
          return new Response('<html><body>template</body></html>');
        },
      },
      NAV_AUTH: createKv({ [getHomeStaleCacheKey('public')]: staleHtml }),
      NAV_DB: {
        prepare() {
          throw new Error('D1_ERROR: too many requests');
        },
      },
    },
    waitUntil() {},
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Cache'), 'STALE');
  assert.equal(response.headers.get('X-Degraded'), '1');
  assert.equal(await response.text(), staleHtml);
});

test('home page rethrows when D1 fails and no stale snapshot exists', async () => {
  await assert.rejects(onRequest({
    request: new Request('https://example.com/'),
    env: {
      ASSETS: {
        async fetch() {
          return new Response('<html><body>template</body></html>');
        },
      },
      NAV_AUTH: createKv(),
      NAV_DB: {
        prepare() {
          throw new Error('D1_ERROR: too many requests');
        },
      },
    },
    waitUntil() {},
  }));
});
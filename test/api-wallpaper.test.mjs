import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestGet } from '../functions/api/wallpaper.js';

function withMockFetch(handler, fn) {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(String(url));
    return handler(String(url), options);
  };
  console.error = () => {};
  return Promise.resolve()
    .then(() => fn(calls))
    .finally(() => {
      globalThis.fetch = originalFetch;
      console.error = originalError;
    });
}

test('wallpaper rejects non-numeric 360 parameters instead of splicing them into upstream URL', async () => {
  await withMockFetch(
    async () => new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    async (calls) => {
      const response = await onRequestGet({
        request: new Request('https://nav.example/api/wallpaper?source=360&action=list&cid=36%26foo%3Dbar'),
      });
      const body = await response.json();

      assert.equal(response.status, 400);
      assert.equal(body.message, 'Invalid wallpaper parameters');
      assert.equal(calls.length, 0, '非法参数不应发起上游请求');
    }
  );
});

test('wallpaper clamps 360 count and builds upstream query with URLSearchParams', async () => {
  await withMockFetch(
    async () => new Response(JSON.stringify({ errno: '0', data: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
    async (calls) => {
      const tooLarge = await onRequestGet({
        request: new Request('https://nav.example/api/wallpaper?source=360&action=list&count=999'),
      });
      assert.equal(tooLarge.status, 400);

      const response = await onRequestGet({
        request: new Request('https://nav.example/api/wallpaper?source=360&action=list&cid=12&start=4&count=5'),
      });
      assert.equal(response.status, 200);

      const upstream = new URL(calls[0]);
      assert.equal(upstream.hostname, 'cdn.apc.360.cn');
      assert.equal(upstream.searchParams.get('c'), 'WallPaper');
      assert.equal(upstream.searchParams.get('cid'), '12');
      assert.equal(upstream.searchParams.get('start'), '4');
      assert.equal(upstream.searchParams.get('count'), '5');
    }
  );
});

test('wallpaper upgrades insecure 360 URLs and rejects non-http(s) URLs', async () => {
  await withMockFetch(
    async () => new Response(JSON.stringify({
      errno: '0',
      data: [{ url: 'http://img.example.com/wallpaper.jpg' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    async () => {
      const response = await onRequestGet({
        request: new Request('https://nav.example/api/wallpaper?source=360'),
      });
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.data.url, 'https://img.example.com/wallpaper.jpg');
    }
  );

  await withMockFetch(
    async () => new Response(JSON.stringify({
      errno: '0',
      data: [{ url: 'javascript:alert(1)' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    async () => {
      const response = await onRequestGet({
        request: new Request('https://nav.example/api/wallpaper?source=360'),
      });
      const body = await response.json();
      assert.equal(response.status, 502);
      assert.equal(body.message, 'Failed to fetch wallpaper');
    }
  );
});

test('wallpaper hides upstream error details from clients', async () => {
  await withMockFetch(
    async () => {
      throw new Error('upstream secret stack detail');
    },
    async () => {
      const response = await onRequestGet({
        request: new Request('https://nav.example/api/wallpaper?source=bing'),
      });
      const body = await response.json();

      assert.equal(response.status, 500);
      assert.equal(body.message, 'Failed to fetch wallpaper');
      assert.equal(JSON.stringify(body).includes('upstream secret'), false);
    }
  );
});
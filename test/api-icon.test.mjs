import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeIconHost, isSafeIconTarget, onRequestGet } from '../functions/api/icon.js';

test('normalizeIconHost accepts public domains and rejects private or ambiguous hosts', () => {
  assert.equal(normalizeIconHost('https://Example.com/path?x=1'), 'example.com');
  assert.equal(normalizeIconHost('//cdn.example.com/a.png'), 'cdn.example.com');
  assert.equal(normalizeIconHost('example.com.'), 'example.com');

  assert.equal(normalizeIconHost('http://127.0.0.1'), null);
  assert.equal(normalizeIconHost('http://0x7f.0.0.1'), null, '十六进制 IP 必须被归一化拦截');
  assert.equal(normalizeIconHost('http://192.168.1.1'), null);
  assert.equal(normalizeIconHost('http://localhost'), null);
  assert.equal(normalizeIconHost('foo.internal'), null);
  assert.equal(normalizeIconHost('https://[::1]'), null);
  assert.equal(normalizeIconHost('not a host'), null);
});

test('isSafeIconTarget only allows public http(s) targets', () => {
  assert.equal(isSafeIconTarget('https://cdn.example.com/icon.png'), true);
  assert.equal(isSafeIconTarget('http://example.com/icon.ico'), true);
  assert.equal(isSafeIconTarget('https://example.com:443/icon.png'), true);

  assert.equal(isSafeIconTarget('http://127.0.0.1/secret'), false);
  assert.equal(isSafeIconTarget('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeIconTarget('https://user:pass@example.com/icon.png'), false);
  assert.equal(isSafeIconTarget('https://example.com:8443/icon.png'), false);
  assert.equal(isSafeIconTarget('javascript:alert(1)'), false);
  assert.equal(isSafeIconTarget('file:///etc/passwd'), false);
  assert.equal(isSafeIconTarget('//example.com/icon.png'), false);
});

test('icon proxy ignores private icon URLs discovered in target HTML', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];

  globalThis.fetch = async (url) => {
    const target = String(url);
    requested.push(target);
    if (target === 'https://example.com/') {
      return new Response(
        '<html><head><link rel="icon" href="http://127.0.0.1/secret"></head></html>',
        { status: 200, headers: { 'Content-Type': 'text/html' } }
      );
    }
    return new Response('not found', { status: 404 });
  };

  try {
    const response = await onRequestGet({
      request: new Request('https://nav.example/api/icon?url=example.com'),
      waitUntil: () => {},
      env: {},
    });

    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Type') || '', /image\/svg\+xml/);
    assert.equal(requested.some(url => url.includes('127.0.0.1')), false, '不应请求内网地址');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('icon proxy prefers the target site own icon over faster public sources', async () => {
  const originalFetch = globalThis.fetch;
  const ownPng = [1, 2, 3, 4];

  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target === 'https://example.com/favicon.ico') {
      await new Promise(resolve => setTimeout(resolve, 25));
      return new Response(new Uint8Array(ownPng), { status: 200, headers: { 'Content-Type': 'image/png' } });
    }
    if (target.includes('icons.duckduckgo.com')) {
      return new Response(new Uint8Array([9, 9]), { status: 200, headers: { 'Content-Type': 'image/png' } });
    }
    return new Response('not found', { status: 404 });
  };

  try {
    const response = await onRequestGet({
      request: new Request('https://nav.example/api/icon?url=example.com'),
      waitUntil: () => {},
      env: {},
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], ownPng,
      '目标站自己的图标更准，不能被公共源的图标抢先');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('icon proxy races same-tier candidates and aborts the losers once one succeeds', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  let aborted = 0;

  globalThis.fetch = (url, init) => {
    const target = String(url);
    requested.push(target);
    if (target === 'https://example.com/favicon.ico') {
      return Promise.resolve(new Response(new Uint8Array([7]), {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      }));
    }
    if (target === 'https://example.com/favicon.svg' || target === 'https://example.com/apple-touch-icon.png') {
      return new Promise((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted += 1;
          reject(new Error('aborted'));
        });
      });
    }
    return Promise.resolve(new Response('not found', { status: 404 }));
  };

  try {
    const startedAt = Date.now();
    const response = await onRequestGet({
      request: new Request('https://nav.example/api/icon?url=example.com'),
      waitUntil: () => {},
      env: {},
    });
    const elapsed = Date.now() - startedAt;

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/png');
    assert.ok(elapsed < 1000, `应等最快的一条候选，而不是慢站超时（实际 ${elapsed}ms）`);
    assert.equal(aborted, 2, '胜出后其余仍在下载的候选要被取消');
    assert.equal(requested.some(url => url.includes('duckduckgo')), false, '第一轮命中后不应再请求公共图标源');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
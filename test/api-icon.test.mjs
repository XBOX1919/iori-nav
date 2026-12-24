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
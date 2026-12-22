import test from 'node:test';
import assert from 'node:assert/strict';

import { classifyStatus, isConfirmedDead, probeUrl, PROBE_LEVELS } from '../functions/lib/link-health.js';

function response(status, url = 'https://example.com/') {
  return { status, url, body: null };
}

test('classifyStatus：2xx/3xx 视为正常', () => {
  assert.equal(classifyStatus(200), PROBE_LEVELS.OK);
  assert.equal(classifyStatus(204), PROBE_LEVELS.OK);
  assert.equal(classifyStatus(301), PROBE_LEVELS.OK);
});

test('classifyStatus：401/403/405/429 归为「拒绝访问」而不是死链', () => {
  [401, 403, 405, 429].forEach(status => {
    assert.equal(classifyStatus(status), PROBE_LEVELS.BLOCKED, `status ${status}`);
  });
});

test('classifyStatus：404/410 是确认死链', () => {
  assert.equal(classifyStatus(404), PROBE_LEVELS.DEAD);
  assert.equal(classifyStatus(410), PROBE_LEVELS.DEAD);
});

test('classifyStatus：5xx 只是可疑，不判死链', () => {
  assert.equal(classifyStatus(500), PROBE_LEVELS.ERROR);
  assert.equal(classifyStatus(502), PROBE_LEVELS.ERROR);
});

test('isConfirmedDead：只有 dead 可以自动打「死链」标', () => {
  assert.equal(isConfirmedDead(PROBE_LEVELS.DEAD), true);
  assert.equal(isConfirmedDead(PROBE_LEVELS.BLOCKED), false);
  assert.equal(isConfirmedDead(PROBE_LEVELS.ERROR), false);
  assert.equal(isConfirmedDead(PROBE_LEVELS.TIMEOUT), false);
});

test('probeUrl：HEAD 200 直接通过', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init.method);
    return response(200);
  };

  const result = await probeUrl('https://a.example/', { fetchImpl });
  assert.equal(result.level, PROBE_LEVELS.OK);
  assert.equal(result.status, 200);
  assert.deepEqual(calls, ['HEAD']);
});

test('probeUrl：HEAD 被 405 拒绝时回退 GET', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init.method);
    return init.method === 'HEAD' ? response(405) : response(200);
  };

  const result = await probeUrl('https://b.example/', { fetchImpl });
  assert.equal(result.level, PROBE_LEVELS.OK);
  assert.deepEqual(calls, ['HEAD', 'GET']);
});

test('probeUrl：HEAD 与 GET 都被 403 时判为拒绝访问', async () => {
  const fetchImpl = async () => response(403);
  const result = await probeUrl('https://c.example/', { fetchImpl });
  assert.equal(result.level, PROBE_LEVELS.BLOCKED);
});

test('probeUrl：HEAD 404 但 GET 200 时判为正常', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init.method);
    return init.method === 'HEAD' ? response(404) : response(200);
  };

  const result = await probeUrl('https://d.example/', { fetchImpl });
  assert.equal(result.level, PROBE_LEVELS.OK);
  assert.deepEqual(calls, ['HEAD', 'GET']);
});

test('probeUrl：HEAD 与 GET 都 404 才判死链', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init.method);
    return response(404);
  };

  const result = await probeUrl('https://d2.example/', { fetchImpl });
  assert.equal(result.level, PROBE_LEVELS.DEAD);
  assert.deepEqual(calls, ['HEAD', 'GET']);
});

test('probeUrl：域名解析失败判死链并记录 dns_error', async () => {
  const fetchImpl = async () => {
    const error = new Error('getaddrinfo ENOTFOUND nope.invalid');
    throw error;
  };

  const result = await probeUrl('https://nope.invalid/', { fetchImpl });
  assert.equal(result.level, PROBE_LEVELS.DEAD);
  assert.equal(result.error, 'dns_error');
});

test('probeUrl：超时不判死链，单独归为 timeout', async () => {
  const fetchImpl = async () => {
    const error = new Error('The operation was aborted due to timeout');
    error.name = 'TimeoutError';
    throw error;
  };

  const result = await probeUrl('https://slow.example/', { fetchImpl });
  assert.equal(result.level, PROBE_LEVELS.TIMEOUT);
  assert.equal(isConfirmedDead(result.level), false);
});

test('probeUrl：空 URL 由调用方拦截，probe 本身返回结果对象', async () => {
  const fetchImpl = async () => response(200);
  const result = await probeUrl('', { fetchImpl });
  assert.ok(result && typeof result.level === 'string');
});

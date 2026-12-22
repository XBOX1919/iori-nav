import test from 'node:test';
import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createRateLimitDb } from './helpers/rate-limit-fixture.mjs';

import { onRequestGet, onRequestPost } from '../functions/admin/login.js';
import { isAdminAuthenticated } from '../functions/_middleware.js';
import { computeCredentialFingerprint, readSessionFingerprint } from '../functions/lib/admin-credential.js';
import { LOGIN_GLOBAL_LIMIT, LOGIN_GLOBAL_RATE_LIMIT_KEY, LOGIN_IP_LIMIT } from '../functions/lib/rate-limit.js';

// 登录审计日志是有意输出的，测试里不需要看
console.log = () => {};
console.warn = () => {};

if (!globalThis.crypto.subtle.timingSafeEqual) {
  globalThis.crypto.subtle.timingSafeEqual = (left, right) => {
    if (left.byteLength !== right.byteLength) return false;
    let diff = 0;
    for (let i = 0; i < left.byteLength; i += 1) {
      diff |= left[i] ^ right[i];
    }
    return diff === 0;
  };
}

function createKv(initialEntries = {}) {
  const store = new Map(Object.entries(initialEntries));
  const putCalls = [];
  return {
    store,
    putCalls,
    async get(key) {
      return store.get(key) ?? null;
    },
    async put(key, value, options) {
      putCalls.push({ key, value, options });
      store.set(key, value);
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

// 与 scripts/hash-admin-password.js 产出的格式保持一致
function createPasswordHash(password, iterations = 10000) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  return `pbkdf2-sha256$${iterations}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function createLoginRequest(body, ip = '203.0.113.10') {
  return new Request('https://example.com/admin/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'CF-Connecting-IP': ip,
    },
    body: new URLSearchParams(body),
  });
}

test('GET /admin/login renders Turnstile widget when site key is configured', async t => {
  const response = await onRequestGet({
    request: new Request('https://example.com/admin/login'),
    env: {
      TURNSTILE_SITE_KEY: 'site-key',
      TURNSTILE_SECRET_KEY: 'secret-key',
    },
  });
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /challenges\.cloudflare\.com\/turnstile\/v0\/api\.js/);
  assert.match(html, /class="cf-turnstile"/);
  assert.match(html, /data-sitekey="site-key"/);
});

test('POST /admin/login keeps working when Turnstile is not configured', async t => {
  const kv = createKv({
    admin_username: 'admin',
    admin_password: 'password',
  });
  const response = await onRequestPost({
    request: createLoginRequest({
      username: 'admin',
      password: 'password',
      duration: '1',
    }),
    env: { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) },
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), '/admin');
  assert.match(response.headers.get('Set-Cookie'), /admin_session=/);
});

test('POST /admin/login falls back to ADMIN_USERNAME/ADMIN_PASSWORD when KV is empty', async t => {
  const kv = createKv();
  const response = await onRequestPost({
    request: createLoginRequest({
      username: 'admin',
      password: 'env-pass',
      duration: '1',
    }),
    env: {
      NAV_AUTH: kv,
      NAV_DB: createRateLimitDb(t),
      ADMIN_USERNAME: ' admin ',
      ADMIN_PASSWORD: 'env-pass',
    },
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('Location'), '/admin');
  assert.match(response.headers.get('Set-Cookie'), /admin_session=/);
});

test('POST /admin/login prefers KV credentials over environment variables', async t => {
  const kv = createKv({
    admin_username: 'kv-user',
    admin_password: 'kv-pass',
  });
  const env = {
    NAV_AUTH: kv,
    NAV_DB: createRateLimitDb(t),
    ADMIN_USERNAME: 'env-user',
    ADMIN_PASSWORD: 'env-pass',
  };

  const envLogin = await onRequestPost({
    request: createLoginRequest({ username: 'env-user', password: 'env-pass', duration: '1' }),
    env,
  });
  assert.equal(envLogin.status, 200);
  assert.match(await envLogin.text(), /账号或密码错误/);

  const kvLogin = await onRequestPost({
    request: createLoginRequest({ username: 'kv-user', password: 'kv-pass', duration: '1' }),
    env,
  });
  assert.equal(kvLogin.status, 302);
});

test('POST /admin/login rejects unsupported session durations', async t => {
  const kv = createKv({
    admin_username: 'admin',
    admin_password: 'password',
  });
  const response = await onRequestPost({
    request: createLoginRequest({
      username: 'admin',
      password: 'password',
      duration: '999999',
    }),
    env: { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) },
  });
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /登录有效期无效/);
  assert.equal([...kv.store.keys()].some(key => key.startsWith('session_')), false);
  assert.equal([...kv.store.keys()].some(key => key.startsWith('csrf_')), false);
});

test('POST /admin/login accepts the maximum listed session duration', async t => {
  const kv = createKv({
    admin_username: 'admin',
    admin_password: 'password',
  });
  const response = await onRequestPost({
    request: createLoginRequest({
      username: 'admin',
      password: 'password',
      duration: '90',
    }),
    env: { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) },
  });

  assert.equal(response.status, 302);
  assert.match(response.headers.get('Set-Cookie'), /Max-Age=7776000/);
  assert.equal(kv.putCalls.some(call => call.key.startsWith('session_') && call.options?.expirationTtl === 7776000), true);
  assert.equal(kv.putCalls.some(call => call.key.startsWith('csrf_') && call.options?.expirationTtl === 7776000), true);
});

test('POST /admin/login requires Turnstile token when configured', async t => {
  const kv = createKv({
    admin_username: 'admin',
    admin_password: 'password',
  });
  const response = await onRequestPost({
    request: createLoginRequest({
      username: 'admin',
      password: 'password',
      duration: '1',
    }),
    env: {
      NAV_AUTH: kv,
      NAV_DB: createRateLimitDb(t),
      TURNSTILE_SITE_KEY: 'site-key',
      TURNSTILE_SECRET_KEY: 'secret-key',
    },
  });
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /请先完成人机验证/);
  assert.equal([...kv.store.keys()].some(key => key.startsWith('session_')), false);
});

test('POST /admin/login verifies Turnstile token before creating session', async t => {
  const originalFetch = globalThis.fetch;
  const kv = createKv({
    admin_username: 'admin',
    admin_password: 'password',
  });

  globalThis.fetch = async (url, init) => {
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(init.method, 'POST');
    assert.equal(init.body.get('secret'), 'secret-key');
    assert.equal(init.body.get('response'), 'turnstile-token');
    assert.equal(init.body.get('remoteip'), '203.0.113.10');
    return Response.json({ success: true });
  };

  try {
    const response = await onRequestPost({
      request: createLoginRequest({
        username: 'admin',
        password: 'password',
        duration: '1',
        'cf-turnstile-response': 'turnstile-token',
      }),
      env: {
        NAV_AUTH: kv,
        NAV_DB: createRateLimitDb(t),
        TURNSTILE_SITE_KEY: 'site-key',
        TURNSTILE_SECRET_KEY: 'secret-key',
      },
    });

    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), '/admin');
    assert.equal([...kv.store.keys()].some(key => key.startsWith('session_')), true);
    assert.equal([...kv.store.keys()].some(key => key.startsWith('csrf_')), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('POST /admin/login reports a config error when the stored password exceeds the comparison limit', async t => {
  // timingSafeEqual 对超长输入直接返回 false；KV 里的凭据没有写入侧校验，
  // 必须给出明确的配置错误，否则会表现为「密码完全正确却一直登不上」。
  const overlong = 'x'.repeat(4097);
  const kv = createKv({
    admin_username: 'admin',
    admin_password: overlong,
  });
  const response = await onRequestPost({
    request: createLoginRequest({
      username: 'admin',
      password: overlong,
      duration: '1',
    }),
    env: { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) },
  });
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /系统配置错误/);
  assert.equal(response.headers.get('Set-Cookie'), null);
});

test('POST /admin/login preserves leading and trailing spaces in password', async t => {
  const kv = createKv({
    admin_username: 'admin',
    admin_password: ' pass ',
  });
  const response = await onRequestPost({
    request: createLoginRequest({
      username: 'admin',
      password: ' pass ',
      duration: '1',
    }),
    env: { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) },
  });

  assert.equal(response.status, 302);
  assert.match(response.headers.get('Set-Cookie'), /admin_session=/);
});

test('20 个并发错误登录只校验 5 次密码，其余返回 429', async t => {
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const db = createRateLimitDb(t);
  let passwordReads = 0;
  const get = kv.get;
  kv.get = async key => {
    if (key === 'admin_password') passwordReads++;
    return get(key);
  };
  const responses = await Promise.all(Array.from({ length: 20 }, () => onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'wrong' }),
    env: { NAV_AUTH: kv, NAV_DB: db },
  })));
  assert.equal(responses.filter(response => response.status === 429).length, 15);
  assert.equal(responses.filter(response => response.status === 200).length, 5);
  assert.equal(passwordReads, 5);
  assert.equal(kv.putCalls.length, 0);
  assert.match(await responses.find(response => response.status === 429).text(), /登录尝试过于频繁/);
});

test('登录格式错误也占额度，成功登录清零后可以继续尝试', async t => {
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const db = createRateLimitDb(t);
  const env = { NAV_AUTH: kv, NAV_DB: db };
  for (let i = 0; i < 4; i++) {
    const response = await onRequestPost({ request: createLoginRequest({}), env });
    assert.match(await response.text(), /请输入用户名和密码/);
  }
  const success = await onRequestPost({ request: createLoginRequest({ username: 'admin', password: 'password' }), env });
  assert.equal(success.status, 302);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM rate_limits').get().n, 0);
  assert.equal((await onRequestPost({ request: createLoginRequest({}), env })).status, 200);
  assert.equal(db.sqlite.prepare('SELECT attempts FROM rate_limits').get().attempts, 1);
});

test('较早的成功登录保留并发失败尝试的计数', async t => {
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const db = createRateLimitDb(t);
  const env = { NAV_AUTH: kv, NAV_DB: db };
  let release;
  let notify;
  const blocked = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { notify = resolve; });
  const get = kv.get;
  let first = true;
  kv.get = async key => {
    if (key === 'admin_password' && first) {
      first = false;
      notify();
      await blocked;
    }
    return get(key);
  };
  const login = onRequestPost({ request: createLoginRequest({ username: 'admin', password: 'password' }), env });
  await started;
  try {
    const wrong = await onRequestPost({ request: createLoginRequest({ username: 'admin', password: 'wrong' }), env });
    assert.equal(wrong.status, 200);
  } finally {
    release();
  }
  assert.equal((await login).status, 302);
  assert.equal(db.sqlite.prepare('SELECT attempts FROM rate_limits').get().attempts, 2);
});

test('限流或清零失败返回 503，不签发 session 和 CSRF', async t => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(Math, 'random', () => 1);
  for (const failReset of [false, true]) {
    const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
    const db = createRateLimitDb(t);
    const prepare = db.prepare.bind(db);
    db.prepare = sql => {
      if (!failReset || sql.startsWith('DELETE')) throw new Error('D1 unavailable');
      return prepare(sql);
    };
    const response = await onRequestPost({
      request: createLoginRequest({ username: 'admin', password: 'password' }),
      env: { NAV_AUTH: kv, NAV_DB: db },
    });
    assert.equal(response.status, 503);
    assert.match(await response.text(), /限流服务暂时不可用/);
    assert.equal(kv.putCalls.length, 0);
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
});

test('单 IP 刷爆自己的额度不会顺带吃光全站额度', async t => {
  // 全站额度如果先于单 IP 额度被占用，攻击者用 30 个请求就能把管理员一起锁在门外，
  // 所以这里锁死「单 IP 被挡住之后不再消耗全站额度」的顺序。
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const db = createRateLimitDb(t);
  const env = { NAV_AUTH: kv, NAV_DB: db };

  for (let i = 0; i < 20; i += 1) {
    await onRequestPost({
      request: createLoginRequest({ username: 'admin', password: `wrong-${i}` }),
      env,
    });
  }

  const globalRow = db.sqlite
    .prepare('SELECT attempts FROM rate_limits WHERE key = ?')
    .get(LOGIN_GLOBAL_RATE_LIMIT_KEY);
  assert.equal(globalRow.attempts, LOGIN_IP_LIMIT.maxAttempts);
});

test('换 IP 的分布式爆破会被全站额度挡住', async t => {
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const env = { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) };

  // 每个 IP 只错一次，单 IP 额度永远用不满，只能靠全站额度兜住
  for (let i = 0; i < LOGIN_GLOBAL_LIMIT.maxAttempts; i += 1) {
    const response = await onRequestPost({
      request: createLoginRequest({ username: 'admin', password: `wrong-${i}` }, `198.51.100.${i + 1}`),
      env,
    });
    assert.equal(response.status, 200);
  }

  const blocked = await onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'password' }, '198.51.100.250'),
    env,
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get('Retry-After'), String(LOGIN_GLOBAL_LIMIT.windowSeconds));
  assert.match(await blocked.text(), /全站防护已触发/);
});

test('配置密码摘要后只认摘要，明文不再参与比对', async t => {
  const env = {
    NAV_AUTH: createKv({ admin_username: 'admin' }),
    NAV_DB: createRateLimitDb(t),
    ADMIN_PASSWORD: 'legacy-plain-password',
    ADMIN_PASSWORD_HASH: createPasswordHash('hashed-password'),
  };

  const plainText = await onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'legacy-plain-password', duration: '1' }),
    env,
  });
  assert.equal(plainText.status, 200);
  assert.match(await plainText.text(), /账号或密码错误/);

  const hashed = await onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'hashed-password', duration: '1' }),
    env,
  });
  assert.equal(hashed.status, 302);
  assert.match(hashed.headers.get('Set-Cookie'), /admin_session=/);
});

test('密码摘要格式非法时按配置错误拒绝登录', async t => {
  t.mock.method(console, 'error', () => {});
  const env = {
    NAV_AUTH: createKv({ admin_username: 'admin', admin_password: 'password' }),
    NAV_DB: createRateLimitDb(t),
    ADMIN_PASSWORD_HASH: 'not-a-valid-hash',
  };

  const response = await onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'password', duration: '1' }),
    env,
  });

  assert.equal(response.status, 200);
  assert.match(await response.text(), /系统配置错误/);
  assert.equal(response.headers.get('Set-Cookie'), null);
});

test('打开 LOGIN_REQUIRE_TURNSTILE 但没配 Turnstile 时拒绝登录', async t => {
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const response = await onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'password', duration: '1' }),
    env: { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t), LOGIN_REQUIRE_TURNSTILE: 'true' },
  });

  assert.equal(response.status, 200);
  assert.match(await response.text(), /已要求人机验证但未配置 Turnstile/);
  assert.equal([...kv.store.keys()].some(key => key.startsWith('session_')), false);
});

test('登录签发的会话值带凭据指纹', async t => {
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const response = await onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'password', duration: '1' }),
    env: { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) },
  });
  assert.equal(response.status, 302);

  const sessionKey = [...kv.store.keys()].find(key => key.startsWith('session_'));
  assert.equal(
    readSessionFingerprint(kv.store.get(sessionKey)),
    await computeCredentialFingerprint({ username: 'admin', password: 'password', passwordHash: '' })
  );
});

test('登录拿到的 cookie 能通过鉴权，改密码后同一 cookie 立即失效', async t => {
  const kv = createKv({ admin_username: 'admin', admin_password: 'password' });
  const env = { NAV_AUTH: kv, NAV_DB: createRateLimitDb(t) };

  const login = await onRequestPost({
    request: createLoginRequest({ username: 'admin', password: 'password', duration: '1' }),
    env,
  });
  assert.equal(login.status, 302);

  const cookie = login.headers.get('Set-Cookie').split(';')[0];
  const adminRequest = () => new Request('https://example.com/admin', { headers: { Cookie: cookie } });
  assert.equal(await isAdminAuthenticated(adminRequest(), env), true);

  // 改密码：不需要清理 session_ 键，指纹对不上就失效
  kv.store.set('admin_password', 'brand-new-password');
  assert.equal(await isAdminAuthenticated(adminRequest(), env), false);
});

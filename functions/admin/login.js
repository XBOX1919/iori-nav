// functions/admin/login.js

import { timingSafeEqual, buildSessionCookie, MAX_TIMING_SAFE_INPUT_LENGTH } from '../_middleware';
import {
  clearLoginRateLimit,
  consumeLoginRateLimit,
  getClientIp,
  LOGIN_GLOBAL_LIMIT,
  LOGIN_IP_LIMIT,
  RATE_LIMIT_UNAVAILABLE_MESSAGE,
} from '../lib/rate-limit';
import { getTurnstileConfig, verifyTurnstileToken } from '../lib/turnstile';
import {
  buildSessionValue,
  computeCredentialFingerprint,
  derivePasswordBytes,
  hasAdminCredentials,
  parsePasswordHash,
  readAdminCredentials,
} from '../lib/admin-credential';
import { escapeHTML } from '../lib/utils';

async function createAdminSession(env, ttl, fingerprint) {
  const token = crypto.randomUUID();
  // 会话值里带凭据指纹：改密码后，旧会话在下一次请求校验时对不上指纹而失效，
  // 不需要人工去 KV 里翻 session_ 键。
  await env.NAV_AUTH.put(`session_${token}`, buildSessionValue(fingerprint), { expirationTtl: ttl });
  return token;
}

const ALLOWED_LOGIN_DURATIONS = new Set([1, 7, 30, 60, 90]);

const RATE_LIMIT_MESSAGES = {
  ip: `登录尝试过于频繁，请在 ${Math.round(LOGIN_IP_LIMIT.windowSeconds / 60)} 分钟后重试`,
  global: `站点登录尝试过于频繁（全站防护已触发），请在 ${Math.round(LOGIN_GLOBAL_LIMIT.windowSeconds / 60)} 分钟后重试`,
};

/**
 * 登录审计线索：只记 IP、UA 和结果，不记录任何可用作密码猜测的输入内容。
 * Workers 日志里能直接 grep `[admin-login]`。
 */
function auditLogin(request, outcome, reason = '') {
  const ip = getClientIp(request);
  const ua = (request.headers.get('User-Agent') || '-').replace(/[\r\n]/g, ' ').slice(0, 160);
  const line = `[admin-login] outcome=${outcome}${reason ? ` reason=${reason}` : ''} ip=${ip} ua="${ua}"`;
  if (outcome === 'success') {
    console.log(line);
  } else {
    console.warn(line);
  }
}

function renderLoginPage(message = '', env = {}, status = 200, extraHeaders = {}) {
  const hasError = Boolean(message);
  const safeMessage = hasError ? escapeHTML(message) : '';
  const siteName = escapeHTML(env.SITE_NAME || '灰色轨迹');
  const { siteKey, isConfigured, isComplete, isRequired } = getTurnstileConfig(env);
  const shouldRenderTurnstile = isConfigured && siteKey;
  const turnstileScript = shouldRenderTurnstile
    ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>'
    : '';
  const turnstileWidget = shouldRenderTurnstile
    ? `<div class="form-group turnstile-group"><div class="cf-turnstile" data-sitekey="${escapeHTML(siteKey)}" data-theme="light" data-size="flexible"></div></div>`
    : '';
  const configWarning = isRequired && !isConfigured
    ? '<div class="error-message" role="alert">后台要求人机验证但未配置 Turnstile，登录会被拒绝。请设置 TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY</div>'
    : (isConfigured && !isComplete
      ? '<div class="error-message" role="alert">Turnstile 配置不完整，请同时设置 Site Key 和 Secret Key</div>'
      : '');

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>管理员登录 · ${siteName}</title>
  <meta name="theme-color" content="#f6f4fb">
  <link rel="icon" href="/favicon.svg?v=148aafdf" type="image/svg+xml">
  <link rel="stylesheet" href="/css/login.min.css?v=f1438c8c">
  <script src="/js/login.js?v=72d49e8f" defer></script>
  ${turnstileScript}
</head>
<body>
  <svg class="icon-definitions" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <symbol id="icon-bookmark" viewBox="0 0 24 24"><path d="M6 4h12v17l-6-4-6 4V4Z"/></symbol>
    <symbol id="icon-arrow" viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></symbol>
    <symbol id="icon-user" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></symbol>
    <symbol id="icon-lock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></symbol>
    <symbol id="icon-eye" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></symbol>
    <symbol id="icon-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>
    <symbol id="icon-chevron" viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></symbol>
    <symbol id="icon-spark" viewBox="0 0 24 24"><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/></symbol>
  </svg>
  <div class="page-shell">
    <header class="page-header">
      <a href="/" class="brand" aria-label="${siteName}首页">
        <span class="brand-mark"><svg class="icon"><use href="#icon-bookmark"/></svg></span>
        <span>${siteName}<small>IORI NAV</small></span>
      </a>
      <a href="/" class="back-link"><span aria-hidden="true">←</span> 返回首页</a>
    </header>
    <main class="login-layout">
      <section class="intro" aria-labelledby="intro-title">
        <p class="eyebrow"><span></span> 你的世界，井然有序</p>
        <h2 id="intro-title">收藏每一份灵感，<br><span>留下自己的轨迹。</span></h2>
        <p class="intro-description">让散落的好网站有处可归。<br>从这里，继续整理你喜欢的世界。</p>
        <div class="bookmark-scene" aria-hidden="true">
          <div class="orbit orbit-one"></div><div class="orbit orbit-two"></div>
          <span class="scene-dot dot-one"></span><span class="scene-dot dot-two"></span>
          <div class="collection-window">
            <div class="window-bar"><span class="window-dots"><i></i><i></i><i></i></span><span>我的收藏夹</span><svg class="icon"><use href="#icon-bookmark"/></svg></div>
            <div class="window-content">
              <p class="collection-label">为热爱，留一个位置</p>
              <div class="collection-row"><span class="tile-icon tile-purple"><svg class="icon"><use href="#icon-spark"/></svg></span><span><b>灵感与创意</b><small>让好想法随时发生</small></span><span class="row-arrow">↗</span></div>
              <div class="collection-row"><span class="tile-icon tile-blue"><svg class="icon"><use href="#icon-bookmark"/></svg></span><span><b>阅读与探索</b><small>总有新的世界值得发现</small></span><span class="row-arrow">↗</span></div>
              <div class="collection-row"><span class="tile-icon tile-peach"><svg class="icon"><use href="#icon-clock"/></svg></span><span><b>日常与效率</b><small>把时间留给重要的事</small></span><span class="row-arrow">↗</span></div>
            </div>
          </div>
          <div class="floating-bookmark"><svg class="icon"><use href="#icon-bookmark"/></svg></div>
          <div class="saved-note"><span>✓</span> 美好，已收藏</div>
          <svg class="scene-spark icon"><use href="#icon-spark"/></svg>
        </div>
        <p class="intro-footnote"><span></span> 一个属于你的互联网角落</p>
      </section>
      <section class="login-container" aria-labelledby="login-title">
        <div class="form-heading">
          <span class="welcome-label">WELCOME BACK</span>
          <h1 class="login-title" id="login-title">管理员登录</h1>
          <p>欢迎回来，继续打理你的书签收藏。</p>
        </div>
        <form method="post" action="/admin/login" novalidate>
          <div class="form-group">
            <label for="username">用户名</label>
            <div class="input-wrap">
              <svg class="icon input-icon" aria-hidden="true"><use href="#icon-user"/></svg>
              <input type="text" id="username" name="username" required autocomplete="username" placeholder="请输入用户名" autofocus>
            </div>
          </div>
          <div class="form-group">
            <label for="password">密码</label>
            <div class="input-wrap">
              <svg class="icon input-icon" aria-hidden="true"><use href="#icon-lock"/></svg>
              <input type="password" id="password" name="password" required autocomplete="current-password" placeholder="请输入密码">
              <button type="button" class="password-toggle" id="passwordToggle" aria-label="显示密码" aria-pressed="false" aria-controls="password" hidden>
                <svg class="icon" aria-hidden="true"><use href="#icon-eye"/><path class="eye-slash" d="m3 3 18 18"/></svg>
              </button>
            </div>
          </div>
          <div class="form-group">
            <label for="duration" class="duration-label">登录有效期 <span>按你的使用习惯选择</span></label>
            <div class="input-wrap">
              <svg class="icon input-icon" aria-hidden="true"><use href="#icon-clock"/></svg>
              <select id="duration" name="duration" aria-describedby="duration-hint">
                <option value="1">1 天</option>
                <option value="7">7 天</option>
                <option value="30">30 天</option>
                <option value="60">60 天</option>
                <option value="90">90 天</option>
              </select>
              <svg class="icon select-chevron" aria-hidden="true"><use href="#icon-chevron"/></svg>
            </div>
            <p id="duration-hint" class="field-hint">公共设备建议选择 1 天，并在使用后退出。</p>
          </div>
          ${turnstileWidget}
          ${configWarning}
          ${hasError ? `<div class="error-message" role="alert">${safeMessage}</div>` : ''}
          <button type="submit" class="login-button"><span class="button-label">登 录</span><svg class="icon" aria-hidden="true"><use href="#icon-arrow"/></svg></button>
        </form>
        <div class="form-footer"><svg class="icon" aria-hidden="true"><use href="#icon-lock"/></svg><span>仅限管理员访问 · 妥善保管你的账号</span></div>
      </section>
    </main>
    <footer class="page-footer"><span>${siteName}</span><span>把喜欢的世界，留在这里。</span></footer>
  </div>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    }
  });
}

// GET: 显示登录页面
export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const error = url.searchParams.get('error');

  return renderLoginPage(error || '', env);
}

// POST: 处理登录提交
export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    // 获取客户端 IP
    const ip = getClientIp(request);

    // 先占用额度，避免并发请求在失败计数写入前全部进入密码校验。
    // 单 IP 与全站两层同时计数：前者挡单点爆破，后者挡代理池轮换。
    const grant = await consumeLoginRateLimit(env, ip);
    if (grant.status === 'unavailable') {
      return renderLoginPage(RATE_LIMIT_UNAVAILABLE_MESSAGE, env, 503);
    }
    if (grant.status === 'blocked') {
      auditLogin(request, 'blocked', grant.scope);
      const windowSeconds = grant.scope === 'global'
        ? LOGIN_GLOBAL_LIMIT.windowSeconds
        : LOGIN_IP_LIMIT.windowSeconds;
      return renderLoginPage(RATE_LIMIT_MESSAGES[grant.scope], env, 429, {
        'Retry-After': String(windowSeconds),
      });
    }

    const formData = await request.formData();
    const name = (formData.get('username') || '').trim();
    // 密码首尾空格可能属于密码本身，不能 trim；用户名仍按习惯去掉首尾空白
    const rawPassword = formData.get('password');
    const password = typeof rawPassword === 'string' ? rawPassword : '';
    const durationDays = Number(formData.get('duration') || '1');
    if (!ALLOWED_LOGIN_DURATIONS.has(durationDays)) {
      auditLogin(request, 'invalid', 'duration');
      return renderLoginPage('登录有效期无效', env);
    }
    const ttl = durationDays * 86400;
    const turnstileToken = String(formData.get('cf-turnstile-response') || '').trim();

    if (!name || !password) {
      auditLogin(request, 'invalid', 'missing_fields');
      return renderLoginPage('请输入用户名和密码', env);
    }

    const turnstileResult = await verifyTurnstileToken(turnstileToken, env, ip);
    if (!turnstileResult.ok) {
      auditLogin(request, 'invalid', 'turnstile');
      return renderLoginPage(turnstileResult.message, env);
    }

    // 凭据优先级：KV 覆盖 > 环境变量。
    // 这样首次部署只要在 Pages「变量和机密」里设 ADMIN_USERNAME / ADMIN_PASSWORD
    // 就能登录，不必进 KV 编辑器逐条添加；之后改密码把变量改掉即可（KV 里如果存在
    // 同名键会优先，两者同时配置时以 KV 为准）。
    // 配了 admin_password_hash 时优先用摘要校验，明文不再参与比对。
    const credentials = await readAdminCredentials(env);
    if (!hasAdminCredentials(credentials)) {
      console.error('Admin credentials not found in KV or environment variables');
      return renderLoginPage('系统配置错误，请联系管理员', env);
    }

    const passwordHash = parsePasswordHash(credentials.passwordHash);
    if (credentials.passwordHash && !passwordHash) {
      // 摘要串格式/迭代次数不合法时宁可拒绝登录，也不回退到明文或直接放行。
      console.error('Admin password hash is malformed or uses unsupported PBKDF2 iterations');
      return renderLoginPage('系统配置错误，请联系管理员', env);
    }

    // timingSafeEqual 对超过上限的输入直接返回 false（防止内存放大）。KV 里的凭据
    // 没有写入侧校验，这里显式报配置错误，避免表现为「密码明明对却永远登不上」。
    if (credentials.username.length > MAX_TIMING_SAFE_INPUT_LENGTH
      || (!passwordHash && credentials.password.length > MAX_TIMING_SAFE_INPUT_LENGTH)) {
      console.error(`Admin credentials exceed the supported length (${MAX_TIMING_SAFE_INPUT_LENGTH} characters)`);
      return renderLoginPage('系统配置错误，请联系管理员', env);
    }

    // 提交内容超长按凭据错误处理：不进入派生/比较，避免超长输入被拿来放大开销。
    if (name.length > MAX_TIMING_SAFE_INPUT_LENGTH || password.length > MAX_TIMING_SAFE_INPUT_LENGTH) {
      auditLogin(request, 'failure', 'oversized_input');
      return renderLoginPage('账号或密码错误，请重试', env);
    }

    // 使用恒定时间比较，防止时序攻击
    // 两个字段都做恒定时间比较，避免用户名错误时短路泄露判断结果
    const usernameValid = timingSafeEqual(name, credentials.username);
    let passwordValid = false;
    if (passwordHash) {
      try {
        const derived = await derivePasswordBytes(password, passwordHash);
        passwordValid = crypto.subtle.timingSafeEqual(derived, passwordHash.hash);
      } catch (error) {
        // 派生失败（CPU 超限、运行时异常）一律按验证失败处理，不能放行。
        console.error('Password hash verification failed:', error);
        passwordValid = false;
      }
    } else {
      passwordValid = timingSafeEqual(password, credentials.password);
    }

    if (!(usernameValid && passwordValid)) {
      auditLogin(request, 'failure', 'bad_credentials');
      return renderLoginPage('账号或密码错误，请重试', env);
    }

    if (!(await clearLoginRateLimit(env, grant.grants))) {
      return renderLoginPage(RATE_LIMIT_UNAVAILABLE_MESSAGE, env, 503);
    }

    const fingerprint = await computeCredentialFingerprint(credentials);
    const token = await createAdminSession(env, ttl, fingerprint);

    // 生成 CSRF token 并存入 KV，与 session 使用相同 TTL
    const csrfToken = crypto.randomUUID();
    await env.NAV_AUTH.put(`csrf_${token}`, csrfToken, { expirationTtl: ttl });

    auditLogin(request, 'success');

    return new Response(null, {
      status: 302,
      headers: {
        'Location': '/admin',
        'Set-Cookie': buildSessionCookie(token, { maxAge: ttl }),
      },
    });
  } catch (e) {
    console.error('Login error:', e);
    return renderLoginPage('登录处理出错，请稍后重试', env);
  }
}

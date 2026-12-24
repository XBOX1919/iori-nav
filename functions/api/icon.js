// functions/api/icon.js
//
// 自建网站图标（favicon）代理 + 边缘缓存。
//
// 背景：旧版本默认把卡片 logo 指向第三方接口（faviconsnap.com）。国内访问该域名
// 经常慢或直接失败。新生成的图标地址默认走 /api/icon?url=；已保存的原始图标仍优先
// 由访客浏览器加载，失败后前端再回退到本代理，避免 Worker 被目标站拦截时把浏览器
// 本来能打开的图标误换成字母。代理会抓取常见 favicon 路径和公共图标源，结果写入
// Cloudflare 边缘缓存（Cache API，不占 KV 写入次数），30 天有效；全部失败时生成
// 「首字母」SVG 占位图（6 小时后再试真图标）。
//
// 用法（Pages 项目 → 设置 → 变量和机密）：
//   ICON_API = /api/icon?url=
// 也可以写成完整地址 https://你的域名/api/icon?url=。
//
// 安全：只接受合法域名，拒绝 IP 直连、localhost、内网域名，并手动处理重定向
// （redirect: 'manual'），避免这个公开接口被拿去探测内网。

// 缓存键前缀带版本号：图标抓取逻辑变化时改一下，旧缓存自然失效
const CACHE_PREFIX = 'https://iori-icon-cache-v4.internal/';
const CACHE_TTL_SECONDS = 2592000; // 30 天
const UPSTREAM_TIMEOUT_MS = 3000;
// 一次图标请求最多在抓取上花这么久。候选源并发竞速（见 raceFirstIcon），
// 同一轮里最快的一个拿到合法图片就返回，慢站在超时预算内不会把后面的轮次挤掉：
// 目标站自身图标 → 公共图标源 → 首页 HTML 里的 <link rel="icon">。
const TOTAL_FETCH_BUDGET_MS = 4500;
// 单轮竞速的上限：目标站自身图标最慢等 1.5 秒，公共源最慢等 1.5 秒，剩余留给 HTML 解析。
const TIER_BUDGET_MS = 1500;
// 解析首页 HTML 的预算单独封顶，给「发现图标地址后的下载」留出余量。
const HTML_SCAN_BUDGET_MS = 1000;
const MAX_ICON_BYTES = 200 * 1024;

const HOST_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;
const BLOCKED_HOST_PATTERN = /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/;
const IPV4_PATTERN = /^\d{1,3}(\.\d{1,3}){3}$/;
const IPV6_PATTERN = /:/;

function jsonError(message, status = 400) {
  return new Response(JSON.stringify({ code: status, message }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * 所有上游都失败时返回的响应。
 * 不再返回 404 / 破图，而是当场生成一张「首字母」SVG 占位图：
 *   - 首字母取自域名（例如 fufugame.github.io → F），颜色由域名哈希决定，稳定不跳变；
 *   - 前端即使不执行 JS 也不会出现破图图标；
 *   - 只缓存 6 小时，等站点以后能抓到真图标就会自动换掉。
 */
function letterIconResponse(host) {
  const letterSource = (host.replace(/^www\./, '').match(/[a-z0-9]/i) || ['?'])[0].toUpperCase();

  let hash = 0;
  for (let i = 0; i < host.length; i += 1) {
    hash = (hash * 31 + host.charCodeAt(i)) % 360;
  }
  const hue = Math.abs(hash) % 360;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="${letterSource}">
  <rect width="64" height="64" rx="14" fill="hsl(${hue} 62% 48%)"/>
  <text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif" font-size="34" font-weight="600" fill="#ffffff">${letterSource}</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=21600',
      'X-Icon-Fallback': 'letter',
    },
  });
}

/**
 * 从查询参数里取出主机名。
 * 支持三种写法：example.com / https://example.com/path / //example.com
 * @returns {string|null} 规范化后的 host（小写、无端口），非法时返回 null
 */
export function normalizeIconHost(rawValue) {
  if (!rawValue) return null;
  let value = String(rawValue).trim();
  if (!value) return null;

  if (value.startsWith('//')) value = `https:${value}`;

  let host = '';
  if (/^https?:\/\//i.test(value)) {
    try {
      host = new URL(value).hostname;
    } catch {
      return null;
    }
  } else {
    // 没有协议时按域名处理，顺手剥掉可能带上的路径和端口
    host = value.split('/')[0].split('?')[0];
    if (host.includes(':')) host = host.slice(0, host.indexOf(':'));
  }

  host = host.toLowerCase().replace(/\.$/, '');
  if (!host || host.length > 253) return null;

  // 用 WHATWG URL 归一化一次：能识破 `0x7f.0.0.1`、`2130706433` 这类
  // 依赖解析器歧义的 IP 写法，避免绕过下面的 IP / 内网判断。
  try {
    host = new URL(`https://${host}`).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }

  if (!host || host.length > 253) return null;
  if (IPV4_PATTERN.test(host) || IPV6_PATTERN.test(host)) return null;
  if (BLOCKED_HOST_PATTERN.test(host)) return null;
  if (!HOST_PATTERN.test(host)) return null;

  return host;
}

/**
 * 校验待抓取的图标地址（尤其是从目标站点 HTML 里发现的地址）。
 * 远端页面可以把 <link rel="icon"> 写成任意地址，若不校验就能借本代理探测内网。
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function isSafeIconTarget(rawUrl) {
  if (!rawUrl) return false;
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return false;
  return Boolean(normalizeIconHost(parsed.hostname));
}

async function fetchWithTimeout(url, timeoutMs, externalSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const abortFromOutside = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', abortFromOutside, { once: true });
  }
  try {
    return await fetch(url, {
      signal: controller.signal,
      // 手动处理重定向：每一跳都重新做公网地址校验，避免跳到内网地址。
      redirect: 'manual',
      headers: {
        // 有些站点对没有 UA 的请求直接 403
        'User-Agent': 'Mozilla/5.0 (compatible; iori-nav-icon/1.0)',
        Accept: 'image/*,*/*;q=0.8',
      },
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener?.('abort', abortFromOutside);
  }
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function fetchPublicResource(url, timeoutMs, hops = 0, signal = undefined) {
  const response = await fetchWithTimeout(url, timeoutMs, signal);
  if (!REDIRECT_STATUSES.has(response.status) || hops >= 3) return response;
  const location = response.headers.get('location');
  if (!location) return response;
  const nextUrl = new URL(location, url).toString();
  if (!isSafeIconTarget(nextUrl)) return response;
  return fetchPublicResource(nextUrl, timeoutMs, hops + 1, signal);
}

/**
 * 抓取单条候选地址并校验响应：只有 2xx、image/*、体积不超限且非空的响应才算拿到图标。
 * 任何失败（超时、被取消、404、HTML 软 404、类型/体积不对）都返回 null，由调用方换候选。
 * @returns {Promise<{ body: ArrayBuffer, contentType: string }|null>}
 */
async function fetchIconCandidate(url, timeoutMs, signal) {
  try {
    const response = await fetchPublicResource(url, timeoutMs, 0, signal);
    if (!response.ok) return null;

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/')) return null;

    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > MAX_ICON_BYTES) return null;

    const body = await response.arrayBuffer();
    if (!body || body.byteLength === 0 || body.byteLength > MAX_ICON_BYTES) return null;

    return { body, contentType: contentType.split(';')[0] || 'image/x-icon' };
  } catch {
    // 超时 / 主动取消 / DNS 失败 / 证书错误：这一条当失败，交给同轮其它候选或下一轮
    return null;
  }
}

/**
 * 同一轮候选并发请求，谁先拿到合法图标就返回谁，并立即取消其余仍在下载的请求
 * （省掉 Workers 子请求预算，也不让慢站拖住响应）。
 * 全部失败或预算耗尽时返回 null。
 * @param {string[]} candidates
 * @param {number} budgetMs
 * @returns {Promise<{ body: ArrayBuffer, contentType: string }|null>}
 */
async function raceFirstIcon(candidates, budgetMs) {
  const targets = candidates.filter(isSafeIconTarget);
  if (targets.length === 0 || budgetMs <= 0) return null;

  const groupController = new AbortController();
  let settled = false;
  let pending = targets.length;

  return new Promise((resolve) => {
    const finish = (icon) => {
      if (settled) return;
      settled = true;
      groupController.abort();
      resolve(icon);
    };

    targets.forEach(url => {
      // fetchIconCandidate 自己吞掉异常，永不会 reject
      fetchIconCandidate(url, budgetMs, groupController.signal).then(icon => {
        if (icon) {
          finish(icon);
          return;
        }
        pending -= 1;
        if (pending === 0) finish(null);
      });
    });
  });
}

/**
 * 按「目标站自身图标 → 公共图标源 → 首页 HTML 里的 <link rel="icon">」三轮取图标。
 * 每轮内部并发竞速，既保留来源优先级（不会被公共源的通用占位图抢先），
 * 又不会像串行重试那样被一个慢站在超时上耗掉整段预算。
 */
async function resolveSiteIcon(host, deadline) {
  const timeLeft = () => Math.max(0, deadline - Date.now());

  // 第一轮：目标站自己的常见图标路径（最准确）
  let icon = await raceFirstIcon([
    `https://${host}/favicon.ico`,
    `https://${host}/favicon.svg`,
    `https://${host}/apple-touch-icon.png`,
  ], Math.min(TIER_BUDGET_MS, timeLeft()));
  if (icon) return icon;

  // 第二轮：公共图标源（覆盖「自己站点没放 favicon」的情况）
  icon = await raceFirstIcon([
    `https://icons.duckduckgo.com/ip3/${host}.ico`,
    `https://favicon.im/${host}?larger=true`,
    `https://icon.horse/icon/${host}`,
    `https://www.google.com/s2/favicons?domain=${host}&sz=64`,
  ], Math.min(TIER_BUDGET_MS, timeLeft()));
  if (icon) return icon;

  // 第三轮：解析站点首页 <link rel="icon">，覆盖图标放在非标准路径的站点
  const discovered = await findIconUrlFromHtml(host, Math.min(deadline, Date.now() + HTML_SCAN_BUDGET_MS));
  if (!discovered) return null;
  return raceFirstIcon([discovered], timeLeft());
}

/**
 * 兜底方案：抓站点首页 HTML，从 <link rel="icon"> 里找真实图标地址。
 * 不少站点把图标放在 /assets/xxx.png 这类非标准路径，只试 /favicon.ico 会一无所获。
 * @returns {Promise<string|null>}
 */
async function findIconUrlFromHtml(host, deadline = Date.now() + TOTAL_FETCH_BUDGET_MS) {
  try {
    const budget = Math.min(UPSTREAM_TIMEOUT_MS, deadline - Date.now());
    if (budget <= 0) return null;
    const response = await fetchPublicResource(`https://${host}/`, budget);
    if (!response.ok) return null;

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('html')) return null;

    const html = (await response.text()).slice(0, 200 * 1024);
    const linkTags = html.match(/<link\b[^>]*>/gi) || [];

    // 优先 apple-touch-icon / 大尺寸图标，其次普通 icon
    const scored = [];
    for (const tag of linkTags) {
      if (!/rel\s*=\s*["']?[^"'>]*icon/i.test(tag)) continue;
      const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      const href = hrefMatch[1].trim();
      if (!href || /^data:/i.test(href)) continue;

      const sizesMatch = tag.match(/sizes\s*=\s*["']?(\d+)/i);
      let score = 0;
      if (/apple-touch-icon/i.test(tag)) score += 30;
      if (sizesMatch) score += Math.min(Number(sizesMatch[1]) / 16, 6);
      scored.push({ href, score });
    }

    if (!scored.length) return null;
    scored.sort((a, b) => b.score - a.score);

    const href = scored[0].href;
    let resolved;
    if (/^https?:\/\//i.test(href)) {
      resolved = href;
    } else if (href.startsWith('//')) {
      resolved = `https:${href}`;
    } else {
      resolved = new URL(href, `https://${host}/`).toString();
    }

    return isSafeIconTarget(resolved) ? resolved : null;
  } catch (e) {
    console.warn(`Icon html scan failed (${host}):`, e?.message || e);
    return null;
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const host = normalizeIconHost(url.searchParams.get('url'));

  if (!host) return jsonError('无效的域名参数');

  const cacheKey = new Request(`${CACHE_PREFIX}${host}`, { method: 'GET' });
  const cache = typeof caches !== 'undefined' ? caches.default : null;

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    } catch (e) {
      console.warn('Icon cache read failed:', e?.message || e);
    }
  }

  // 各轮抓取共用一个总预算，避免多个超时叠加。
  const deadline = Date.now() + TOTAL_FETCH_BUDGET_MS;
  const icon = await resolveSiteIcon(host, deadline);

  if (!icon) {
    const fallback = letterIconResponse(host);
    if (cache) {
      context.waitUntil(cache.put(cacheKey, fallback.clone()).catch(() => {}));
    }
    return fallback;
  }

  const response = new Response(icon.body, {
    status: 200,
    headers: {
      'Content-Type': icon.contentType,
      'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}, immutable`,
      'X-Icon-Source': host,
    },
  });

  if (cache) {
    // 写缓存不阻塞本次响应；失败也不影响用户拿到图标
    context.waitUntil(
      cache.put(cacheKey, response.clone()).catch(e => {
        console.warn('Icon cache write failed:', e?.message || e);
      })
    );
  }

  // env 这里没用到，但保留参数签名，方便以后接入 R2 做二级缓存
  void env;

  return response;
}

export async function onRequest(context) {
  if (context.request.method === 'GET' || context.request.method === 'HEAD') {
    return onRequestGet(context);
  }
  return jsonError('Method Not Allowed', 405);
}
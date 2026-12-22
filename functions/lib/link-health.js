// functions/lib/link-health.js
// 链接可达性探测与结果分级。
//
// 关键取舍：
// 1. 先 HEAD 再回退 GET —— 大量站点禁 HEAD（405/501）或对 HEAD 返回 403，单用 HEAD 会误报一片死链；
// 2. 区分「拒绝访问」和「真死链」—— 401/403/429 是站点策略，不代表链接失效，标成 blocked 交给人工；
// 3. 5xx 标成 error 而不是 dead —— 上游抖动很常见，避免一次体检就批量误删；
// 4. 只取响应头，GET 回退时立刻取消 body，不下载正文。

export const PROBE_LEVELS = {
  OK: 'ok',
  BLOCKED: 'blocked',
  ERROR: 'error',
  DEAD: 'dead',
  TIMEOUT: 'timeout',
};

export const DEFAULT_TIMEOUT_MS = 8000;
export const MAX_SITES_PER_REQUEST = 20;

const DEFAULT_UA = 'Mozilla/5.0 (compatible; iori-nav-link-check/1.0; +https://github.com)';

/** 按 HTTP 状态码分级。 */
export function classifyStatus(status) {
  if (!Number.isFinite(status) || status <= 0) return PROBE_LEVELS.DEAD;
  if (status >= 200 && status < 400) return PROBE_LEVELS.OK;
  if (status === 401 || status === 403 || status === 405 || status === 429 || status === 503) {
    return PROBE_LEVELS.BLOCKED;
  }
  if (status >= 500) return PROBE_LEVELS.ERROR;
  if (status === 404 || status === 410) return PROBE_LEVELS.DEAD;
  return PROBE_LEVELS.ERROR;
}

/** 只有 dead 才建议删除；blocked/error/timeout 一律交人工复核。 */
export function isConfirmedDead(level) {
  return level === PROBE_LEVELS.DEAD;
}

function isTimeoutError(error) {
  const name = String(error?.name || '');
  const message = String(error?.message || '');
  return name === 'TimeoutError' || name === 'AbortError' || /timed? ?out/i.test(message);
}

function describeError(error) {
  const message = String(error?.message || error || 'unknown');
  if (isTimeoutError(error)) return 'timeout';
  if (/dns|getaddrinfo|name resolution|ENOTFOUND/i.test(message)) return 'dns_error';
  if (/certificate|SSL|TLS/i.test(message)) return 'tls_error';
  if (/refused|unreachable|network/i.test(message)) return 'network_error';
  return message.slice(0, 160);
}

/**
 * 探测单个 URL。
 * @returns {Promise<{level:string,status:number|null,ms:number,error:string|null,finalUrl:string|null}>}
 */
export async function probeUrl(url, options = {}) {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetchImpl = fetch,
    userAgent = DEFAULT_UA,
  } = options;

  const started = Date.now();

  const request = async (method) => {
    const response = await fetchImpl(url, {
      method,
      redirect: 'follow',
      headers: { 'user-agent': userAgent, accept: '*/*' },
      signal: AbortSignal.timeout(timeoutMs),
    });

    // 回退到 GET 时只读响应头，立刻丢弃正文，避免把整页下载进 Worker。
    if (method === 'GET' && response.body) {
      try { await response.body.cancel(); } catch { /* 已消费或不可取消，忽略 */ }
    }

    return response;
  };

  let response = null;
  let lastError = null;

  try {
    response = await request('HEAD');
  } catch (error) {
    lastError = error;

    if (isTimeoutError(error)) {
      return {
        level: PROBE_LEVELS.TIMEOUT,
        status: null,
        ms: Date.now() - started,
        error: 'timeout',
        finalUrl: null,
      };
    }
  }

  // HEAD 被拒、抛错，或返回 404/410（不少站点对 HEAD 直接 404，但 GET 正常）：用 GET 再确认一次。
  // 这一步既救回「禁 HEAD」的正常站点，也避免把真正可访问的链接误标成死链。
  if (!response || [403, 405, 501, 404, 410].includes(response.status)) {
    try {
      response = await request('GET');
      lastError = null;
    } catch (error) {
      lastError = error;

      if (isTimeoutError(error)) {
        return {
          level: PROBE_LEVELS.TIMEOUT,
          status: null,
          ms: Date.now() - started,
          error: 'timeout',
          finalUrl: null,
        };
      }
    }
  }

  const ms = Date.now() - started;

  if (!response) {
    return {
      level: PROBE_LEVELS.DEAD,
      status: null,
      ms,
      error: describeError(lastError),
      finalUrl: null,
    };
  }

  return {
    level: classifyStatus(response.status),
    status: response.status,
    ms,
    error: null,
    finalUrl: response.url || null,
  };
}

/** 固定并发探测一批链接，避免一次打满子请求上限。 */
export async function probeBatch(urls, options = {}) {
  const { concurrency = 6, ...rest } = options;

  const results = new Array(urls.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < urls.length) {
      const index = cursor;
      cursor += 1;

      const url = urls[index];
      if (!url) {
        results[index] = { level: PROBE_LEVELS.DEAD, status: null, ms: 0, error: 'empty_url', finalUrl: null };
        continue;
      }

      try {
        results[index] = await probeUrl(url, rest);
      } catch (error) {
        results[index] = {
          level: PROBE_LEVELS.ERROR,
          status: null,
          ms: 0,
          error: describeError(error),
          finalUrl: null,
        };
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker));

  return results;
}

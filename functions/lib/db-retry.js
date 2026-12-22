// functions/lib/db-retry.js
//
// D1 瞬时错误重试。
//
// 免费版 D1 在并发突增、单库限流、平台内部抖动时会返回 `D1_ERROR: too many
// requests`、`internal error`、`network connection lost` 这类瞬时错误。这些错误
// 通常重试一两次就成功，但如果直接抛出去，用户看到的就是一次 500（高频刷新时
// 报错的主要来源之一）。
//
// 这里只重试「看起来是瞬时故障」的错误；SQL 语法错误、约束冲突、权限问题等确定性
// 失败会立刻抛出，避免无意义地放大写入/查询次数。

const TRANSIENT_PATTERN =
  /D1_ERROR|too many requests|rate limit|rate-limit|internal error|server error|network|connection|timeout|timed out|fetch failed|storage|temporar/i;

/**
 * 判断一个错误是否值得重试
 * @param {unknown} error
 * @returns {boolean}
 */
export function isTransientD1Error(error) {
  if (!error) return false;
  const message = typeof error === 'string' ? error : `${error.message || ''}`;
  if (!message) return false;
  return TRANSIENT_PATTERN.test(message);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 带重试地执行一次 D1 操作
 *
 * 传函数而不是传已执行的 Promise，是为了让每次重试都能重新发起请求。
 *
 * @param {() => Promise<any>} run 每次调用都会重新执行一次查询
 * @param {{ retries?: number, label?: string, baseDelayMs?: number }} [options]
 * @returns {Promise<any>}
 */
export async function withD1Retry(run, options = {}) {
  const retries = Number.isInteger(options.retries) ? options.retries : 2;
  const label = options.label || 'query';
  const baseDelayMs = Number.isFinite(options.baseDelayMs) ? options.baseDelayMs : 50;

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      if (attempt === retries || !isTransientD1Error(error)) break;
      console.warn(`D1 retry ${attempt + 1}/${retries} (${label}):`, error?.message || error);
      // 线性退避：50ms、100ms…… 保持在 Workers 免费版 CPU 预算内
      await sleep(baseDelayMs * (attempt + 1));
    }
  }

  throw lastError;
}
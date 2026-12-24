// functions/lib/d1-chunks.js
// D1 单条语句的参数个数有上限，按 id 批量查询必须分块。
//
// 早期实现是「for 循环里 await 每一个块」，块与块之间完全串行：首页有 300 个书签时，
// 标签和多分类各要 6 次往返，全都排在主查询之后，直接体现在首屏 TTFB 上。
// 这里改成并发执行所有块，并用 allSettled 保留「某一块失败只丢这一块」的降级语义
// ——和之前的 best-effort 行为一致，不会因为一个块抖动就让整页少一半标签。

export const DEFAULT_CHUNK_SIZE = 50;

/** 把 id 列表切成固定大小的块。 */
export function chunkIds(ids, size = DEFAULT_CHUNK_SIZE) {
  const chunks = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

/**
 * 并发执行所有分块查询，返回拼接后的行数组。
 * @param {Array} ids - 待查询的 id（调用方负责去重/归一化）
 * @param {(chunk: Array) => Promise<Array>} handler - 单块查询，返回行数组
 * @param {{ size?: number, label?: string }} [options]
 * @returns {Promise<Array>} 所有成功块的行
 */
export async function queryInChunks(ids, handler, options = {}) {
  const { size = DEFAULT_CHUNK_SIZE, label = 'chunked query' } = options;
  const list = ids || [];
  if (list.length === 0) return [];

  const settled = await Promise.allSettled(chunkIds(list, size).map(handler));
  const rows = [];

  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      if (Array.isArray(result.value)) rows.push(...result.value);
      return;
    }
    // 只丢这一块：其余块的数据照常返回，页面降级而不是整块消失。
    console.warn(`${label} chunk #${index} failed:`, result.reason?.message || result.reason);
  });

  return rows;
}

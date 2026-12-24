// functions/api/wallpaper.js
//
// 壁纸代理接口：代替前端向 360 / Bing（peapix）获取每日壁纸。
// 查询参数都会先规范化再做白名单拼接，避免把任意参数拼进上游地址；
// 对外只返回壁纸 JSON，不把上游异常文本直接透给客户端。

import { jsonResponse, errorResponse } from '../_middleware';
import { serverErrorResponse } from '../lib/utils';

const API_360_BASE = 'http://cdn.apc.360.cn/index.php';
const FETCH_TIMEOUT_MS = 8000;
const DEFAULT_360_CID = '36';
const MAX_360_COUNT = 30;

function fetchWithTimeout(url) {
  return fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
}

/**
 * 解析只含数字的查询参数，非法值返回 null，缺省返回 fallback。
 * @param {string|null} value
 * @param {string} fallback
 * @param {{ min?: number, max?: number }} [limits]
 * @returns {string|null}
 */
function parseNumericParam(value, fallback, { min = 0, max = 999_999_999 } = {}) {
  if (value === null || value === undefined || value === '') return fallback;
  const text = String(value).trim();
  if (!/^\d{1,9}$/.test(text)) return null;
  const num = Number(text);
  if (!Number.isSafeInteger(num) || num < min || num > max) return null;
  return String(num);
}

function build360ApiUrl(action, params = {}) {
  const query = new URLSearchParams({
    c: 'WallPaper',
    a: action,
    from: '360chrome',
    ...params,
  });
  return `${API_360_BASE}?${query.toString()}`;
}

/**
 * 只保留 http(s) 壁纸地址；360 返回的 http 地址升级为 https，避免 HTTPS 页面上混合内容被拦截。
 */
function sanitizeWallpaperUrl(raw, { upgradeHttp = false } = {}) {
  if (!raw) return '';
  let candidate = String(raw).trim();
  if (upgradeHttp && /^http:\/\//i.test(candidate)) {
    candidate = `https://${candidate.slice('http://'.length)}`;
  }
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

export async function onRequestGet(context) {
  const { request } = context;
  const url = new URL(request.url);
  const source = url.searchParams.get('source') || 'bing';
  const action = url.searchParams.get('action') || '';
  const country = url.searchParams.get('country') || '';

  const cid = parseNumericParam(url.searchParams.get('cid'), DEFAULT_360_CID);
  const start = parseNumericParam(url.searchParams.get('start'), '0');
  const count = parseNumericParam(url.searchParams.get('count'), '8', { min: 1, max: MAX_360_COUNT });
  const currentIndex = parseInt(url.searchParams.get('index') || '-1', 10);

  if (cid === null || start === null || count === null) {
    return errorResponse('Invalid wallpaper parameters', 400);
  }

  const safeIndex = Number.isFinite(currentIndex) && currentIndex >= 0 ? currentIndex : -1;

  try {
    // 360 壁纸：分类列表
    if (source === '360' && action === 'categories') {
      const res = await fetchWithTimeout(build360ApiUrl('getAllCategoriesV2'));
      if (!res.ok) return errorResponse('Failed to fetch 360 categories', 502);
      const json = await res.json();
      return jsonResponse({ code: 200, data: json });
    }

    // 360 壁纸：壁纸列表
    if (source === '360' && action === 'list') {
      const apiUrl = build360ApiUrl('getAppsByCategory', { cid, start, count });
      const res = await fetchWithTimeout(apiUrl);
      if (!res.ok) return errorResponse('Failed to fetch 360 wallpapers', 502);
      const json = await res.json();
      return jsonResponse({ code: 200, data: json });
    }

    // 默认行为：获取单张壁纸（首页 SSR 和客户端随机壁纸使用）
    let targetUrl = '';
    let nextIndex = 0;

    if (source === '360') {
      const apiUrl = build360ApiUrl('getAppsByCategory', { cid, start: '0', count: '8' });
      const res = await fetchWithTimeout(apiUrl);
      if (res.ok) {
        const json = await res.json();
        if (String(json.errno) === '0' && Array.isArray(json.data) && json.data.length > 0) {
          nextIndex = (safeIndex + 1) % json.data.length;
          const targetItem = json.data[nextIndex];
          if (targetItem?.url) {
            targetUrl = sanitizeWallpaperUrl(targetItem.url, { upgradeHttp: true });
          }
        }
      }
    } else {
      // Bing 壁纸
      const bingUrl = country === 'spotlight'
        ? 'https://peapix.com/spotlight/feed?n=7'
        : `https://peapix.com/bing/feed?n=7&country=${encodeURIComponent(country)}`;
      const res = await fetchWithTimeout(bingUrl);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          nextIndex = (safeIndex + 1) % data.length;
          const targetItem = data[nextIndex];
          targetUrl = sanitizeWallpaperUrl(targetItem?.fullUrl || targetItem?.url);
        }
      }
    }

    if (!targetUrl) {
      return errorResponse('Failed to fetch wallpaper', 502);
    }

    return jsonResponse({ code: 200, data: { url: targetUrl, index: nextIndex } });
  } catch (e) {
    return serverErrorResponse('Failed to fetch wallpaper', e);
  }
}
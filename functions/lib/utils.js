// functions/lib/utils.js
// 共用工具函数

import { FONT_MAP } from '../constants';

/**
 * HTML 特殊字符转义
 */
const ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHTML(str) {
    if (!str) return '';
    return String(str).replace(/[&<>"']/g, c => ESCAPE_MAP[c]);
}

/**
 * 统一的 500 兜底响应：底层异常只写日志，不把 e.message 回传给客户端。
 *
 * D1 / KV / 上游服务的异常文本可能带出表名、SQL 片段或配置细节，
 * 公开接口不应透出；需要排查时看 Workers 日志里的同一前缀。
 *
 * @param {string} prefix 返回给客户端的固定说明（同时作为日志前缀）
 * @param {unknown} error 原始异常
 * @param {number} [status=500]
 */
export function serverErrorResponse(prefix, error, status = 500) {
    console.error(`${prefix}:`, error?.message || error);
    return new Response(JSON.stringify({ code: status, message: prefix }), {
        status,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
        },
    });
}

/**
 * URL 安全化：严格白名单，仅允许 http/https 协议
 */
export function sanitizeUrl(url) {
    if (!url) return '';
    const trimmed = url.trim();
    if (!trimmed) return '';
    if (!/^https?:\/\//i.test(trimmed)) return '';
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return '';
        }
        return parsed.href;
    } catch {
        return '';
    }
}

function getUrlAuthority(parsed) {
    const auth = (parsed.username || parsed.password)
        ? `${parsed.username}${parsed.password ? `:${parsed.password}` : ''}@`
        : '';
    return `${parsed.protocol}//${auth}${parsed.host}`;
}

// URL.search 和 URL.hash 会丢失空的 ?、#，从序列化地址保留完整后缀，与数据库触发器一致。
function getUrlSuffix(parsed) {
    const start = parsed.href.search(/[?#]/);
    return start === -1 ? '' : parsed.href.slice(start);
}

/**
 * 书签 URL 存储规范化：保留路径语义，仅将根路径 URL 规范为不带结尾斜杠
 */
export function normalizeUrlForStorage(url) {
    const safeUrl = sanitizeUrl(url);
    if (!safeUrl) return '';

    try {
        const parsed = new URL(safeUrl);
        if (parsed.pathname === '/') {
            return `${getUrlAuthority(parsed)}${getUrlSuffix(parsed)}`;
        }
        return parsed.href;
    } catch {
        return '';
    }
}

// 仅折叠路径末尾的斜杠，查询参数、片段里的斜杠属于地址内容。
function getUrlKeyBase(parsed) {
    return `${getUrlAuthority(parsed)}${parsed.pathname.replace(/\/+$/, '')}`;
}

export function normalizeUrlKey(url) {
    if (typeof url !== 'string') return '';
    const safeUrl = sanitizeUrl(url);
    if (!safeUrl) return '';
    const parsed = new URL(safeUrl);
    return `${getUrlKeyBase(parsed)}${getUrlSuffix(parsed)}`;
}

// 按 JSON 的实际字节数分块，为 D1 绑定值留出余量。空列表也保留一个可查询的 []。
export function jsonChunks(values) {
  const chunks = [];
  const encoder = new TextEncoder();
  let chunk = [];
  let bytes = 2;
  for (const value of values) {
    const size = encoder.encode(JSON.stringify(value)).byteLength + 1;
    if (bytes + size > 1500000 && chunk.length) {
      chunks.push(JSON.stringify(chunk));
      chunk = [];
      bytes = 2;
    }
    chunk.push(value);
    bytes += size;
  }
  chunks.push(JSON.stringify(chunk));
  return chunks;
}

/** 生成 URL 查重候选，兼容历史数据和输入原文。 */
export function getUrlMatchCandidates(url) {
    const rawUrl = String(url ?? '').trim();
    const normalizedUrl = normalizeUrlForStorage(rawUrl);
    if (!normalizedUrl) return [];

    const candidates = new Set([normalizedUrl]);
    const safeUrl = sanitizeUrl(rawUrl);
    if (safeUrl) candidates.add(safeUrl);
    if (rawUrl) candidates.add(rawUrl);

    const parsed = new URL(safeUrl);
    const base = getUrlKeyBase(parsed);
    const suffix = getUrlSuffix(parsed);
    candidates.add(`${base}${suffix}`);
    candidates.add(`${base}/${suffix}`);

    return [...candidates].filter(Boolean);
}

/**
 * 安全化字体大小：仅允许有限范围内的 px 数值
 */
export function sanitizeStyleSize(size, options = {}) {
    if (size === null || size === undefined || size === '') return '';
    const min = options.min ?? 8;
    const max = options.max ?? 96;
    const value = Number(String(size).trim());
    if (!Number.isFinite(value) || value < min || value > max) return '';
    return String(Math.round(value * 100) / 100);
}

/**
 * 安全化颜色值：允许 hex / rgb() / rgba()，拒绝包含 CSS 注入风险的表达式
 */
export function sanitizeStyleColor(color) {
    if (!color) return '';
    const value = String(color).trim();
    if (!value) return '';
    const lowerValue = value.toLowerCase();
    if (lowerValue === 'undefined' || lowerValue === 'null') return '';

    if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value)) {
        return value;
    }

    // CSS named colors and global keywords are identifier-only, so they cannot
    // break out of the declaration the way semicolons/functions can.
    if (/^[a-z][a-z0-9-]{0,31}$/i.test(value)) {
        return value;
    }

    const rgbMatch = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|1|0?\.\d+))?\s*\)$/i);
    if (!rgbMatch) return '';

    const channels = rgbMatch.slice(1, 4).map(Number);
    if (channels.some(channel => channel < 0 || channel > 255)) return '';
    if (value.toLowerCase().startsWith('rgba') && rgbMatch[4] === undefined) return '';

    return value;
}

/**
 * 解析分页参数，防止 NaN/负数传入 LIMIT/OFFSET
 */
export function parsePagination(searchParams, options = {}) {
    const defaultPage = options.defaultPage ?? 1;
    const defaultPageSize = options.defaultPageSize ?? 10;
    const maxPageSize = options.maxPageSize ?? 200;

    const requestedPage = parseInt(searchParams.get('page') || String(defaultPage), 10);
    const requestedPageSize = parseInt(searchParams.get('pageSize') || String(defaultPageSize), 10);

    const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : defaultPage;
    const rawPageSize = Number.isFinite(requestedPageSize) && requestedPageSize > 0
        ? requestedPageSize
        : defaultPageSize;
    const pageSize = Math.min(rawPageSize, maxPageSize);

    return {
        page,
        pageSize,
        offset: (page - 1) * pageSize,
    };
}

/**
 * 排序值归一化
 */
export function normalizeSortOrder(val) {
    const num = Number(val);
    return Number.isFinite(num) ? num : 9999;
}

/**
 * 转义 SQL LIKE 通配符
 */
export function escapeLikePattern(str) {
    return String(str).replace(/[%_\\]/g, c => '\\' + c);
}

// 默认走本站图标代理：自带边缘缓存、抓取超时预算和首字母 SVG 兜底。
// 环境变量 ICON_API 仍可覆盖；不要再把第三方慢接口作为默认值。
export const DEFAULT_ICON_API = '/api/icon?url=';

/**
 * 为给定 URL 生成 favicon 图标地址
 * @param {string} siteUrl - 站点 URL
 * @param {string} currentLogo - 现有 logo（非空则直接返回）
 * @param {string} iconAPI - favicon API 前缀
 * @returns {string|null}
 */
export function buildFaviconUrl(siteUrl, currentLogo, iconAPI) {
    if (currentLogo && !currentLogo.startsWith('data:image')) return currentLogo;
    if (!siteUrl || !(siteUrl.startsWith('https://') || siteUrl.startsWith('http://'))) return currentLogo || null;
    try {
        const domain = new URL(siteUrl).host;
        return `${iconAPI}${domain}`;
    } catch {
        return currentLogo || null;
    }
}

/**
 * 图标地址安全化：允许 http(s) 绝对地址，以及以单个 `/` 开头的同源相对路径。
 *
 * 为什么要单独一个函数：站点图标支持用自建代理（ICON_API=/api/icon?url=），
 * 生成出来的是 `/api/icon?url=example.com` 这种同源相对路径。如果沿用
 * sanitizeUrl（只放行 http/https），这些图标会被判定为空，卡片就只剩首字母占位。
 *
 * 安全约束不变：
 * - `//evil.com/x` 这种协议相对地址会跳出本站，必须拒绝；
 * - `data:`、`javascript:`、`blob:` 等一律拒绝；
 * - 含空白、引号、尖括号的地址直接拒绝，避免拼进 src 属性时被注入。
 *
 * @param {unknown} value
 * @returns {string} 可安全放进 <img src> 的地址，非法时返回空字符串
 */
export function sanitizeLogoSrc(value) {
    if (value === null || value === undefined) return '';
    const trimmed = String(value).trim();
    if (!trimmed) return '';
    if (/[\s"'<>]/.test(trimmed)) return '';

    if (/^https?:\/\//i.test(trimmed)) return sanitizeUrl(trimmed);

    // 同源相对路径：只有一个前导斜杠；`//host` 属于协议相对地址，拒绝
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
        return trimmed;
    }

    return '';
}

/**
 * 由站点地址生成本站图标代理地址。
 * 仅在用户没有可用的已存 Logo、或已存 Logo 加载失败时作为下一级尝试，
 * 不直接覆盖数据库里的原始图标地址——很多第三方图标源在访客浏览器里可访问，
 * 但 Cloudflare Worker 抓取可能被目标站拦截，服务端代理失败不等于原地址无效。
 */
export function buildIconProxyUrl(siteUrl) {
    const safeUrl = sanitizeUrl(siteUrl);
    if (!safeUrl) return '';
    try {
        const parsed = new URL(safeUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
        return `${DEFAULT_ICON_API}${encodeURIComponent(parsed.host)}`;
    } catch {
        return '';
    }
}

/**
 * 构建 style 属性字符串（字体名通过 FONT_MAP 白名单校验）
 * @returns {string} 如 'style="font-size: 16px; color: red;"' 或空字符串
 */
export function getStyleStr(size, color, font) {
    let s = '';
    const safeSize = sanitizeStyleSize(size);
    const safeColor = sanitizeStyleColor(color);
    if (safeSize) s += `font-size: ${safeSize}px;`;
    if (safeColor) s += `color: ${safeColor} !important;`;
    if (font && font in FONT_MAP) s += `font-family: ${font} !important;`;
    return s ? `style="${s}"` : '';
}

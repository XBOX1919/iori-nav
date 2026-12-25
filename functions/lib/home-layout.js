// functions/lib/home-layout.js
// 首页「外观」相关的纯函数：主题配色、背景图白名单、网格列数、卡片风格类名。
//
// 这些规则以前都堆在 functions/index.js 里，和缓存、查询、模板注入混在同一个 700 多行的
// onRequest 中间，改一个列数档位要在一整页逻辑里找位置。抽出来后：
//   - index.js 只负责编排（读缓存 → 查库 → 拼 HTML → 回填缓存）
//   - 这里保持无副作用，方便单测直接喂 settings 断言类名
import { sanitizeUrl } from './utils';

// 背景图地址的白名单：http(s) 绝对地址，或站内根路径（默认壁纸都是 /img/ 下的本站图片）。
// sanitizeUrl 只放行绝对地址，直接用会把默认壁纸过滤成空、整页退化成纯色底。
// 这里仍然挡掉 //evil.com（协议相对）与任何带协议的非 http(s) 伪协议。
export function sanitizeBackgroundUrl(url) {
  const value = String(url || '').trim();
  if (!value) return '';
  if (value.startsWith('/') && !value.startsWith('//')) {
    return /^\/[\w\-./%?=&+~]*$/.test(value) ? value : '';
  }
  return sanitizeUrl(value);
}

// 有自定义壁纸时页面背景是半透明的，文字要压深色；没有壁纸时是主色头部 + 白底。
export function getThemeClasses(isCustomWallpaper) {
  return isCustomWallpaper ? {
    headerClass: 'bg-transparent border-none shadow-none transition-colors duration-300',
    containerClass: 'rounded-2xl',
    titleColorClass: 'text-gray-900 dark:text-gray-100',
    subTextColorClass: 'text-gray-600 dark:text-gray-300',
    searchInputClass: 'bg-white/90 backdrop-blur border border-gray-200 text-gray-800 placeholder-gray-400 focus:ring-primary-200 focus:border-primary-400 focus:bg-white dark:bg-gray-800/90 dark:border-gray-600 dark:text-gray-200 dark:focus:bg-gray-800',
    searchIconClass: 'text-gray-400 dark:text-gray-500',
  } : {
    headerClass: 'bg-primary-700 text-white border-b border-primary-600 shadow-sm dark:bg-gray-900 dark:border-gray-800',
    containerClass: 'rounded-2xl border border-primary-100/60 bg-white/80 backdrop-blur-sm shadow-sm dark:bg-gray-800/80 dark:border-gray-700',
    titleColorClass: 'text-white',
    subTextColorClass: 'text-primary-100/90 dark:text-gray-400',
    searchInputClass: 'bg-white/15 text-white placeholder-primary-200 focus:ring-white/30 focus:bg-white/20 border-none dark:bg-gray-800/50 dark:text-gray-200 dark:placeholder-gray-500',
    searchIconClass: 'text-primary-200 dark:text-gray-500',
  };
}

// 只保留数字：设置项可能被写成 "12px"，写进 CSS 变量前统一成 "12"。
export function normalizeCssPixelValue(value, fallback) {
  const normalized = String(value ?? '').trim().replace(/[^0-9]/g, '');
  if (normalized === '') return String(fallback);
  return normalized;
}

// 列数可自定义（桌面 2–12，手机 1–6）。这里把每档列数的完整 Tailwind 类写死成常量表，
// 一是保证 tailwind.config 能扫到（不然任意列数的类不会生成），二是保持窄屏自动降级：
// md（≥768px）最多 3 列、lg（≥1024px）最多 5 列、xl（≥1280px）才用满配置的列数。
const DESKTOP_GRID_CLASS_MAP = {
  '1': 'md:grid-cols-1 lg:grid-cols-1 xl:grid-cols-1',
  '2': 'md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-2',
  '3': 'md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-3',
  '4': 'md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4',
  '5': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-5',
  '6': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6',
  '7': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7',
  '8': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-8',
  '9': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9',
  '10': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-10',
  '11': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-11',
  '12': 'md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-12',
};
const MOBILE_GRID_CLASS_MAP = {
  '1': 'grid-cols-1',
  '2': 'grid-cols-2',
  '3': 'grid-cols-3',
  '4': 'grid-cols-4',
  '5': 'grid-cols-5',
  '6': 'grid-cols-6',
};

export function normalizeGridCols(value, { min, max, fallback }) {
  const cols = Number(String(value ?? '').trim());
  if (!Number.isInteger(cols) || cols < min || cols > max) return fallback;
  return String(cols);
}

export function getMobileGridClass(cols) {
  return MOBILE_GRID_CLASS_MAP[cols] || MOBILE_GRID_CLASS_MAP['3'];
}

export function getDesktopGridClass(cols) {
  return DESKTOP_GRID_CLASS_MAP[cols] || DESKTOP_GRID_CLASS_MAP['4'];
}

// 图标尺寸（px）：留空表示按风格自适应。这里再兜一次范围，避免库里的脏数据写进 CSS。
export function normalizeIconSize(value) {
  const size = Number(String(value ?? '').trim());
  return Number.isFinite(size) && size >= 16 && size <= 120 ? Math.round(size) : '';
}

export function getCardStyleGridClass(style, prefix) {
  if (style === 'style4') return `${prefix}-card-style4`;
  if (style === 'style3') return `${prefix}-card-style3`;
  return style === 'style2' ? `${prefix}-card-style2` : `${prefix}-card-style1`;
}

/**
 * 组装卡片网格的完整类名，并顺带给出自定义图标尺寸。
 * @param {object} S - parseSettings 的结果
 * @returns {{ gridClass: string, desktopIconSize: string, mobileIconSize: string }}
 */
export function buildCardGridLayout(S) {
  const desktopGridCols = normalizeGridCols(S.layout_grid_cols, { min: 2, max: 12, fallback: '4' });
  const mobileGridCols = normalizeGridCols(S.mobile_layout_grid_cols, { min: 1, max: 6, fallback: '3' });
  const desktopIconSize = normalizeIconSize(S.card_icon_size);
  const mobileIconSize = normalizeIconSize(S.mobile_card_icon_size);
  // 桌面与手机端分别挂类名：只设置了桌面图标尺寸时，手机端不能拿到
  // card-icon-custom 却没有 --card-icon-size（CSS 变量失效会让图片 width 退回 auto，
  // 按原始尺寸把整页撑爆）。两端分别由 @media 规则消费对应类名。
  const iconSizeClass = [
    desktopIconSize ? 'card-icon-custom' : '',
    mobileIconSize ? 'mobile-card-icon-custom' : '',
  ].filter(Boolean).join(' ');
  const mobileCardStyleClass = getCardStyleGridClass(S.mobile_layout_card_style, 'mobile');
  const desktopCardStyleClass = getCardStyleGridClass(S.layout_card_style, 'desktop');
  // 风格四是「左图标 + 标题 + 单行描述」的横条卡，需要铺满整格，不再居中收缩
  const isCompactStyle = S.layout_card_style === 'style4';
  const gridClass = `grid ${getMobileGridClass(mobileGridCols)} ${getDesktopGridClass(desktopGridCols)} ${mobileCardStyleClass} ${desktopCardStyleClass} ${iconSizeClass} gap-3 sm:gap-4 ${isCompactStyle ? 'justify-items-stretch' : 'justify-items-center'}`
    .replace(/\s+/g, ' ').trim();

  return { gridClass, desktopIconSize, mobileIconSize };
}

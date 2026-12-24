// functions/lib/wallpaper-defaults.js
// 各卡片风格的默认壁纸（唯一数据源）
// 所有默认壁纸都放在本站 public/img 下：不再依赖第三方图床，国内访问更稳、更快，
// 也能享受静态资源长缓存与 /img/* 绕过 Functions 的直出链路。
// 前台 public/js/wallpaper-defaults.js 由 scripts/update-versions.js 从此文件同步生成，请勿手改前台副本。

export const STYLE_DEFAULT_WALLPAPERS = {
  style1: '/img/wallpaper-style1.webp',
  style2: '/img/wallpaper-style2.webp',
  style3: '/img/wallpaper-default.jpg',
  style4: '/img/wallpaper-default.jpg',
};

/**
 * 获取卡片风格对应的默认壁纸 URL
 * @param {string} cardStyle
 * @returns {string}
 */
export function getStyleDefaultWallpaper(cardStyle = 'style1') {
  return STYLE_DEFAULT_WALLPAPERS[cardStyle] || STYLE_DEFAULT_WALLPAPERS.style1;
}

/**
 * 解析最终壁纸 URL：自定义优先，否则使用风格默认壁纸
 * @param {string} customWallpaper
 * @param {string} cardStyle
 * @returns {string}
 */
export function resolveWallpaperUrl(customWallpaper = '', cardStyle = 'style1') {
  const custom = String(customWallpaper || '').trim();
  return custom || getStyleDefaultWallpaper(cardStyle);
}
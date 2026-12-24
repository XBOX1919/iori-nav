/**
 * 自动生成，请勿手改。
 * 源文件: functions/lib/wallpaper-defaults.js
 * 由 scripts/update-versions.js 同步生成
 */
(function (global) {
  const STYLE_DEFAULT_WALLPAPERS = {
  style1: '/img/wallpaper-style1.webp',
  style2: '/img/wallpaper-style2.webp',
  style3: '/img/wallpaper-default.jpg',
  style4: '/img/wallpaper-default.jpg',
};

  function getStyleDefaultWallpaper(cardStyle) {
    return STYLE_DEFAULT_WALLPAPERS[cardStyle] || STYLE_DEFAULT_WALLPAPERS.style1;
  }

  function resolveWallpaperUrl(customWallpaper, cardStyle) {
    const custom = String(customWallpaper || '').trim();
    return custom || getStyleDefaultWallpaper(cardStyle || 'style1');
  }

  global.IoriWallpaperDefaults = {
    STYLE_DEFAULT_WALLPAPERS: STYLE_DEFAULT_WALLPAPERS,
    getStyleDefaultWallpaper: getStyleDefaultWallpaper,
    resolveWallpaperUrl: resolveWallpaperUrl,
  };
})(typeof window !== 'undefined' ? window : globalThis);

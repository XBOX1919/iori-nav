/**
 * 自动更新 CSS/JS 文件的版本号
 * 
 * 工作原理：
 * 1. 计算每个 CSS/JS 文件的内容 MD5 哈希
 * 2. 取哈希的前 8 位作为版本号
 * 3. 更新 HTML 文件中对应的 ?v=xxx 参数
 * 
 * 使用方式：
 * - 自动：通过 Git pre-commit hook 以 --staged 模式更新暂存区
 * - 手动：node scripts/update-versions.js
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// 项目根目录
const ROOT_DIR = path.resolve(__dirname, '..');

// 需要处理的 HTML 文件及其资源映射
const HTML_FILES = {
  'functions/admin/login.js': [
    { file: 'public/css/login.min.css', pattern: /\/css\/login\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/login.js', pattern: /\/js\/login\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/favicon.svg', pattern: /\/favicon\.svg\?v=[a-zA-Z0-9]+/ },
  ],
  'public/index.html': [
    { file: 'public/css/style.min.css', pattern: /\/css\/style\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/tailwind.min.css', pattern: /\/css\/tailwind\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/home-ui.js', pattern: /\/js\/home-ui\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/home-cards.js', pattern: /\/js\/home-cards\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/home-submit.js', pattern: /\/js\/home-submit\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/home-search.js', pattern: /\/js\/home-search\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/home-category-nav.js', pattern: /\/js\/home-category-nav\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/main.js', pattern: /\/js\/main\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/favicon.svg', pattern: /\/favicon\.svg\?v=[a-zA-Z0-9]+/ },
  ],
  'public/admin/index.html': [
    { file: 'public/css/admin-layout.min.css', pattern: /\/css\/admin-layout\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-forms.min.css', pattern: /\/css\/admin-forms\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-category-tree.min.css', pattern: /\/css\/admin-category-tree\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-card-options.min.css', pattern: /\/css\/admin-card-options\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-preview-shell.min.css', pattern: /\/css\/admin-preview-shell\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-preview-controls.min.css', pattern: /\/css\/admin-preview-controls\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-preview-cards.min.css', pattern: /\/css\/admin-preview-cards\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-settings-modal.min.css', pattern: /\/css\/admin-settings-modal\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-card-preview.min.css', pattern: /\/css\/admin-card-preview\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-feedback.min.css', pattern: /\/css\/admin-feedback\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-dropdown.min.css', pattern: /\/css\/admin-dropdown\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/tailwind.min.css', pattern: /\/css\/tailwind\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/css/admin-graph.min.css', pattern: /\/css\/admin-graph\.min\.css\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-lazy.js', pattern: /\/js\/admin-lazy\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-shared.js', pattern: /\/js\/admin-shared\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-category-chips.js', pattern: /\/js\/admin-category-chips\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-cache.js', pattern: /\/js\/admin-cache\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-bookmark-list.js', pattern: /\/js\/admin-bookmark-list\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-pending.js', pattern: /\/js\/admin-pending\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/home-graph-engine.js', pattern: /\/js\/home-graph-engine\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-graph.js', pattern: /\/js\/admin-graph\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-tabs.js', pattern: /\/js\/admin-tabs\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-bookmark-privacy.js', pattern: /\/js\/admin-bookmark-privacy\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin.js', pattern: /\/js\/admin\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/category-icons.js', pattern: /\/js\/category-icons\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-categories.js', pattern: /\/js\/admin-categories\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-bookmarks.js', pattern: /\/js\/admin-bookmarks\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-batch.js', pattern: /\/js\/admin-batch\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-health.js', pattern: /\/js\/admin-health\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-defaults.js', pattern: /\/js\/admin-settings-defaults\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/wallpaper-defaults.js', pattern: /\/js\/wallpaper-defaults\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-form.js', pattern: /\/js\/admin-settings-form\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-core.js', pattern: /\/js\/admin-settings-core\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-preview-shared.js', pattern: /\/js\/admin-settings-preview-shared\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-preview-data.js', pattern: /\/js\/admin-settings-preview-data\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-preview-nav.js', pattern: /\/js\/admin-settings-preview-nav\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-preview-animation.js', pattern: /\/js\/admin-settings-preview-animation\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-preview-render.js', pattern: /\/js\/admin-settings-preview-render\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-preview-controls.js', pattern: /\/js\/admin-settings-preview-controls\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-preview.js', pattern: /\/js\/admin-settings-preview\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-wallpaper.js', pattern: /\/js\/admin-settings-wallpaper\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-ai.js', pattern: /\/js\/admin-settings-ai\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-backup-ui.js', pattern: /\/js\/admin-settings-backup-ui\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-backup.js', pattern: /\/js\/admin-settings-backup\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings.js', pattern: /\/js\/admin-settings\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-settings-sync.js', pattern: /\/js\/admin-settings-sync\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/js/admin-import-export.js', pattern: /\/js\/admin-import-export\.js\?v=[a-zA-Z0-9]+/ },
    { file: 'public/favicon.svg', pattern: /\/favicon\.svg\?v=[a-zA-Z0-9]+/ },
  ]
};

/**
 * 计算文件内容的 MD5 哈希（取前 8 位）
 */
function getFileHash(filePath) {
  const fullPath = path.join(ROOT_DIR, filePath);
  
  if (!fs.existsSync(fullPath)) {
    console.warn(`  ⚠️  文件不存在: ${filePath}`);
    return null;
  }
  
  const content = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
  return crypto.createHash('md5').update(content).digest('hex').substring(0, 8);
}

/**
 * 从文件路径生成替换字符串
 * 例如: public/css/style.min.css -> /css/style.min.css?v=abc12345
 */
function buildReplacement(filePath, hash) {
  // 移除 public/ 前缀
  const urlPath = filePath.replace(/^public/, '');
  return `${urlPath}?v=${hash}`;
}


/**
 * 将 functions/lib/wallpaper-defaults.js 同步为前台 public/js/wallpaper-defaults.js
 * 保证默认壁纸 URL 只有一处手改源。
 */
function syncWallpaperDefaults({ check = false } = {}) {
  const srcPath = path.join(ROOT_DIR, 'functions/lib/wallpaper-defaults.js');
  const outPath = path.join(ROOT_DIR, 'public/js/wallpaper-defaults.js');
  if (!fs.existsSync(srcPath)) {
    console.warn('  ⚠️  缺少 functions/lib/wallpaper-defaults.js，跳过壁纸默认值同步');
    return false;
  }

  const src = fs.readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n');
  const match = src.match(/export const STYLE_DEFAULT_WALLPAPERS = \{[\s\S]*?\n\};/);
  if (!match) {
    throw new Error('无法从 functions/lib/wallpaper-defaults.js 解析 STYLE_DEFAULT_WALLPAPERS');
  }

  const objectLiteral = match[0].replace('export const STYLE_DEFAULT_WALLPAPERS', 'const STYLE_DEFAULT_WALLPAPERS');
  const out = `/**
 * 自动生成，请勿手改。
 * 源文件: functions/lib/wallpaper-defaults.js
 * 由 scripts/update-versions.js 同步生成
 */
(function (global) {
  ${objectLiteral}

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
`;

  const prev = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : null;
  if (prev !== out) {
    if (check) {
      console.error('  ❌ public/js/wallpaper-defaults.js 与源文件不一致，请运行 node scripts/update-versions.js');
      return true;
    }
    fs.writeFileSync(outPath, out, 'utf8');
    console.log('  ✅ 已同步 public/js/wallpaper-defaults.js');
    return true;
  }
  console.log('  ⏭️  public/js/wallpaper-defaults.js 已是最新');
  return false;
}

/**
 * 将 functions/lib/category-icons.js（分类离线图标库）同步为 public/js/category-icons.js
 * 保证图标路径只有一处手改源，后台图标选择器与前台侧栏用的是同一份数据。
 */
function syncCategoryIcons({ check = false } = {}) {
  const srcPath = path.join(ROOT_DIR, 'functions/lib/category-icons.js');
  const outPath = path.join(ROOT_DIR, 'public/js/category-icons.js');
  if (!fs.existsSync(srcPath)) {
    console.warn('  ⚠️  缺少 functions/lib/category-icons.js，跳过分类图标库同步');
    return false;
  }

  const src = fs.readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n');
  // 去掉 ESM 的 import / export 语法后整段放进 IIFE：文件里没有跨模块依赖，可直接内联
  const body = src
    .replace(/^\s*import[\s\S]*?;\s*$/gm, '')
    .replace(/^export\s+/gm, '');
  if (!/const CATEGORY_ICONS = \{/.test(body)) {
    throw new Error('无法从 functions/lib/category-icons.js 解析 CATEGORY_ICONS');
  }

  const out = `/**
 * 自动生成，请勿手改。
 * 源文件: functions/lib/category-icons.js
 * 由 scripts/update-versions.js 同步生成
 */
(function (global) {
${body.trim()}

  global.IoriCategoryIcons = {
    CATEGORY_ICONS: CATEGORY_ICONS,
    CATEGORY_ICON_GROUPS: CATEGORY_ICON_GROUPS,
    ICON_RULES: ICON_RULES,
    normalizeCategoryIcon: normalizeCategoryIcon,
    searchCategoryIcons: searchCategoryIcons,
    pickCategoryIcon: pickCategoryIcon,
    renderCategoryIconSvg: renderCategoryIconSvg,
  };
})(typeof window !== 'undefined' ? window : globalThis);
`;

  const prev = fs.existsSync(outPath) ? fs.readFileSync(outPath, 'utf8') : null;
  if (prev !== out) {
    if (check) {
      console.error('  ❌ public/js/category-icons.js 与源文件不一致，请运行 node scripts/update-versions.js');
      return true;
    }
    fs.writeFileSync(outPath, out, 'utf8');
    console.log('  ✅ 已同步 public/js/category-icons.js');
    return true;
  }
  console.log('  ⏭️  public/js/category-icons.js 已是最新');
  return false;
}

/**
 * 主函数
 * @param {{ check?: boolean }} [options] check 模式只校验不写文件
 */
function main({ check = false } = {}) {
  console.log(check ? '🔍 校验静态资源版本号...\n' : '📦 开始更新静态资源版本号...\n');
  let stale = 0;
  if (syncWallpaperDefaults({ check })) stale++;
  if (syncCategoryIcons({ check })) stale++;
  console.log('');
  
  let totalUpdated = 0;
  let htmlFilesModified = [];
  
  for (const [htmlFile, assets] of Object.entries(HTML_FILES)) {
    const htmlPath = path.join(ROOT_DIR, htmlFile);
    
    if (!fs.existsSync(htmlPath)) {
      console.warn(`⚠️  HTML 文件不存在: ${htmlFile}`);
      if (check) stale++;
      continue;
    }
    
    let html = fs.readFileSync(htmlPath, 'utf8');
    let modified = false;
    
    console.log(`📄 处理 ${htmlFile}:`);
    
    for (const asset of assets) {
      const hash = getFileHash(asset.file);
      
      if (!hash) {
        if (check) stale++;
        continue;
      }
      
      const replacement = buildReplacement(asset.file, hash);
      const oldMatch = html.match(asset.pattern);
      
      if (oldMatch) {
        const oldValue = oldMatch[0];
        
        if (oldValue !== replacement) {
          if (check) {
            console.error(`   ❌ ${asset.file.replace('public/', '')} 版本号已过期（应为 ?v=${hash}）`);
            stale++;
          } else {
            html = html.replace(asset.pattern, replacement);
            console.log(`   ✅ ${asset.file.replace('public/', '')} -> ?v=${hash}`);
            modified = true;
            totalUpdated++;
          }
        } else {
          console.log(`   ⏭️  ${asset.file.replace('public/', '')} (未变化)`);
        }
      } else {
        console.log(`   ⚠️  未找到匹配: ${asset.pattern}`);
        if (check) stale++;
      }
    }
    
    if (modified) {
      fs.writeFileSync(htmlPath, html, 'utf8');
      htmlFilesModified.push(htmlFile);
    }
    
    console.log('');
  }
  
  if (check) {
    if (stale > 0) {
      console.error(`❌ 静态资源版本号校验失败：${stale} 处需要更新，请运行 node scripts/update-versions.js 后提交`);
      return { updated: false, files: [], stale, ok: false };
    }
    console.log('✨ 静态资源版本号均为最新');
    return { updated: false, files: [], stale: 0, ok: true };
  }

  // 输出汇总
  if (totalUpdated > 0) {
    console.log(`✨ 完成! 更新了 ${totalUpdated} 个资源版本号`);
    console.log(`📝 修改的文件: ${htmlFilesModified.join(', ')}`);
    return { updated: true, files: htmlFilesModified, stale: 0, ok: true };
  } else {
    console.log('✨ 完成! 所有资源版本号均为最新，无需更新');
    return { updated: false, files: [], stale: 0, ok: true };
  }
}

if (require.main === module) {
  const isPostCommit = process.argv.includes('--post-commit');
  if (process.argv.includes('--staged') || isPostCommit) {
    const { updateStagedVersions } = require('./update-staged-versions');
    updateStagedVersions(ROOT_DIR, HTML_FILES, { isPostCommit });
  } else if (process.argv.includes('--check')) {
    const result = main({ check: true });
    if (!result.ok) process.exit(1);
  } else {
    main();
  }
}


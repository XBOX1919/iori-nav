/**
 * CSS 压缩构建脚本
 *
 * 把 public/css 下的手写样式压缩成同名 *.min.css（例如 style.css -> style.min.css），
 * 页面只引用压缩产物；源文件保持可读，单元测试也继续直接读源文件断言规则。
 *
 * - 产物提交进仓库：Cloudflare Pages 构建命令留空，不做现场构建
 * - 版本号仍由 scripts/update-versions.js 按 *.min.css 内容计算 ?v=hash
 * - tailwind.css 是 Tailwind 的输入（@tailwind 指令），由 tailwind CLI 编译成
 *   tailwind.min.css，不在本脚本处理范围内
 *
 * 用法：
 *   node scripts/build-css.js          # 生成 / 更新全部压缩产物
 *   node scripts/build-css.js --check  # 只校验产物是否最新（npm run check / CI）
 */
const fs = require('fs');
const path = require('path');
const { transform } = require('lightningcss');

const ROOT_DIR = path.resolve(__dirname, '..');
const CSS_DIR = path.join(ROOT_DIR, 'public/css');

// 由 tailwind CLI 单独编译的入口，跳过
const SKIPPED_SOURCES = new Set(['tailwind.css']);

function listSources() {
  return fs.readdirSync(CSS_DIR)
    .filter(name => name.endsWith('.css') && !name.endsWith('.min.css') && !SKIPPED_SOURCES.has(name))
    .sort();
}

function minifyCss(fileName, source) {
  // 不传 targets：只做压缩，不降级任何语法（如 @media (width < 550px) 原样保留），
  // 保证压缩产物与源文件的浏览器行为完全一致。
  const result = transform({
    filename: fileName,
    code: Buffer.from(source),
    minify: true,
  });
  return result.code;
}

function main({ check = false } = {}) {
  const changed = [];
  const stale = [];

  for (const fileName of listSources()) {
    const sourcePath = path.join(CSS_DIR, fileName);
    const outputName = fileName.replace(/\.css$/, '.min.css');
    const outputPath = path.join(CSS_DIR, outputName);
    const output = minifyCss(fileName, fs.readFileSync(sourcePath));
    const prev = fs.existsSync(outputPath) ? fs.readFileSync(outputPath) : null;

    if (prev && Buffer.compare(prev, output) === 0) continue;

    if (check) {
      stale.push(outputName);
    } else {
      fs.writeFileSync(outputPath, output);
      changed.push(outputName);
    }
  }

  if (check) {
    if (stale.length > 0) {
      console.error(`❌ CSS 压缩产物已过期：${stale.join(', ')}，请运行 node scripts/build-css.js`);
      return { ok: false, stale };
    }
    console.log('✨ CSS 压缩产物均为最新');
    return { ok: true, stale: [] };
  }

  if (changed.length > 0) {
    console.log(`✨ 已压缩 ${changed.length} 个 CSS 文件：${changed.join(', ')}`);
  } else {
    console.log('✨ CSS 压缩产物均为最新，无需更新');
  }
  return { ok: true, stale: [] };
}

if (require.main === module) {
  const result = main({ check: process.argv.includes('--check') });
  if (!result.ok) process.exit(1);
}

module.exports = { main, listSources, minifyCss, CSS_DIR };
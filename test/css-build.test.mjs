import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { main, listSources, CSS_DIR } = require('../scripts/build-css.js');

test('committed *.min.css bundles match their source stylesheets', () => {
  const result = main({ check: true });
  assert.equal(result.ok, true, `以下 CSS 压缩产物已过期: ${result.stale.join(', ')}`);

  const sources = listSources();
  assert.ok(sources.includes('style.css'));
  assert.ok(sources.includes('admin-layout.css'));
  assert.ok(sources.includes('login.css'));
  // tailwind.css 由 tailwind CLI 编译，不归本脚本处理
  assert.equal(sources.includes('tailwind.css'), false);

  const all = readdirSync(CSS_DIR);
  for (const source of sources) {
    const min = source.replace(/\.css$/, '.min.css');
    assert.ok(all.includes(min), `缺少 ${min}`);
  }
});

test('minified CSS is smaller than the source and keeps modern range syntax', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(CSS_DIR, 'style.css'));
  const min = fs.readFileSync(path.join(CSS_DIR, 'style.min.css'));
  assert.ok(min.length < source.length * 0.85, `style.min.css 应明显小于源文件（${min.length} vs ${source.length}）`);
  // 不传 targets 时 lightningcss 只压缩不降级语法
  assert.match(min.toString(), /@media \(width<550px\)/);
});
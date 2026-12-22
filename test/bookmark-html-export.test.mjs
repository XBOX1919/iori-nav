import test from 'node:test';
import assert from 'node:assert/strict';

import { buildNetscapeBookmarkHtml } from '../functions/lib/bookmark-html-export.js';

const NOW = 1766300000;

test('buildNetscapeBookmarkHtml 输出浏览器可识别的文件头与书签栏', () => {
  const html = buildNetscapeBookmarkHtml({ category: [], sites: [] }, { now: NOW });

  assert.match(html, /^<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  assert.match(html, /<META HTTP-EQUIV="Content-Type" CONTENT="text\/html; charset=UTF-8">/);
  assert.match(html, /<H1>Bookmarks<\/H1>/);
  assert.match(html, /PERSONAL_TOOLBAR_FOLDER="true">书签栏<\/H3>/);
  assert.match(html, /<\/DL><p>\n$/);
});

test('buildNetscapeBookmarkHtml 按分类层级输出文件夹', () => {
  const html = buildNetscapeBookmarkHtml(
    {
      category: [
        { id: 1, catelog: '开发', parent_id: 0 },
        { id: 2, catelog: '前端', parent_id: 1 },
      ],
      sites: [
        { id: 1, name: 'GitHub', url: 'https://github.com/', catelog_id: 1, desc: '代码托管' },
        { id: 2, name: 'MDN', url: 'https://developer.mozilla.org/', catelog_id: 2 },
      ],
    },
    { now: NOW }
  );

  assert.match(html, /<DT><H3 ADD_DATE="1766300000">开发<\/H3>/);
  assert.match(html, /<DT><H3 ADD_DATE="1766300000">前端<\/H3>/);
  assert.match(html, /<DT><A HREF="https:\/\/github.com\/" ADD_DATE="1766300000">GitHub<\/A>/);
  assert.match(html, /<DD>代码托管/);
  assert.match(html, /<DT><A HREF="https:\/\/developer.mozilla.org\/" ADD_DATE="1766300000">MDN<\/A>/);

  // 子分类必须嵌套在父分类的 <DL> 里
  const devIndex = html.indexOf('开发</H3>');
  const feIndex = html.indexOf('前端</H3>');
  const devCloseAfterFe = html.lastIndexOf('</DL><p>', feIndex);
  assert.ok(devIndex < feIndex);
  assert.ok(devCloseAfterFe < devIndex);
});

test('buildNetscapeBookmarkHtml 转义名称并过滤非 http(s) 书签', () => {
  const html = buildNetscapeBookmarkHtml(
    {
      category: [{ id: 1, catelog: '<b>标签</b>', parent_id: 0 }],
      sites: [
        { id: 1, name: '<script>alert(1)</script>', url: 'https://safe.example/a?b=1&c=2', catelog_id: 1 },
        { id: 2, name: 'javascript', url: 'javascript:alert(1)', catelog_id: 1 },
        { id: 3, name: 'ftp', url: 'ftp://example.com', catelog_id: 1 },
      ],
    },
    { now: NOW }
  );

  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('&lt;script&gt;'), true);
  assert.equal(html.includes('&lt;b&gt;标签&lt;/b&gt;'), true);
  assert.equal(html.includes('javascript:alert'), false);
  assert.equal(html.includes('ftp://'), false);
  assert.match(html, /HREF="https:\/\/safe.example\/a\?b=1&amp;c=2"/);
});

test('buildNetscapeBookmarkHtml 处理孤立分类、根书签与循环父级', () => {
  const html = buildNetscapeBookmarkHtml(
    {
      category: [
        { id: 1, catelog: 'A', parent_id: 2 },
        { id: 2, catelog: 'B', parent_id: 1 },
        { id: 3, catelog: '孤儿', parent_id: 99 },
      ],
      sites: [
        { id: 1, name: '根书签', url: 'https://root.example/', catelog_id: 0 },
        { id: 2, name: '未知分类', url: 'https://lost.example/', catelog_id: 404 },
        { id: 3, name: '   ', url: 'https://noname.example/', catelog_id: 3 },
      ],
    },
    { now: NOW }
  );

  // 循环分类只渲染一次，不会栈溢出
  assert.equal(html.split('>A</H3>').length, 2);
  assert.match(html, />孤儿<\/H3>/);
  assert.match(html, />根书签<\/A>/);
  assert.match(html, />未知分类<\/A>/);
  // 名称为空时回落到 URL，避免浏览器里出现空白书签
  assert.match(html, />https:\/\/noname.example\/<\/A>/);
});

test('buildNetscapeBookmarkHtml 只保留 http(s) 图标地址', () => {
  const html = buildNetscapeBookmarkHtml(
    {
      category: [],
      sites: [
        { id: 1, name: '有图标', url: 'https://a.example/', logo: 'https://a.example/favicon.ico' },
        { id: 2, name: '相对图标', url: 'https://b.example/', logo: '/api/icon?url=https%3A%2F%2Fb.example' },
        { id: 3, name: '坏图标', url: 'https://c.example/', logo: 'javascript:alert(1)' },
      ],
    },
    { now: NOW }
  );

  assert.match(html, /ICON="https:\/\/a.example\/favicon.ico"/);
  assert.equal(html.includes('/api/icon?url='), false);
  assert.equal(html.includes('javascript:alert'), false);
});
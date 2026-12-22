import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeTags, MAX_TAGS_PER_SITE, MAX_TAG_LENGTH } from '../functions/lib/site-tags.js';

test('normalizeTags：空输入得到空数组', () => {
  assert.deepEqual(normalizeTags(undefined), { ok: true, value: [] });
  assert.deepEqual(normalizeTags(null), { ok: true, value: [] });
  assert.deepEqual(normalizeTags(''), { ok: true, value: [] });
  assert.deepEqual(normalizeTags([]), { ok: true, value: [] });
});

test('normalizeTags：支持数组与多种分隔符', () => {
  assert.deepEqual(normalizeTags(['工具', 'AI']).value, ['工具', 'AI']);
  assert.deepEqual(normalizeTags('工具,AI').value, ['工具', 'AI']);
  assert.deepEqual(normalizeTags('工具，AI、影音 网盘').value, ['工具', 'AI', '影音', '网盘']);
});

test('normalizeTags：去空白、去重（忽略大小写）、丢弃空项', () => {
  assert.deepEqual(normalizeTags(['  工具 ', '', '   ', 'ai', 'AI']).value, ['工具', 'ai']);
});

test('normalizeTags：控制字符被清洗', () => {
  assert.deepEqual(normalizeTags(['工\u0000具\u001f']).value, ['工具']);
});

test('normalizeTags：单个标签超长报错', () => {
  const longTag = 'a'.repeat(MAX_TAG_LENGTH + 1);
  const result = normalizeTags([longTag]);
  assert.equal(result.ok, false);
  assert.match(result.message, new RegExp(String(MAX_TAG_LENGTH)));
});

test('normalizeTags：超过数量上限报错', () => {
  const tags = Array.from({ length: MAX_TAGS_PER_SITE + 1 }, (_, i) => `t${i}`);
  const result = normalizeTags(tags);
  assert.equal(result.ok, false);
  assert.match(result.message, new RegExp(String(MAX_TAGS_PER_SITE)));
});

test('normalizeTags：刚好达到上限时通过', () => {
  const tags = Array.from({ length: MAX_TAGS_PER_SITE }, (_, i) => `t${i}`);
  const result = normalizeTags(tags);
  assert.equal(result.ok, true);
  assert.equal(result.value.length, MAX_TAGS_PER_SITE);
});

test('normalizeTags：重复项不会占用数量配额', () => {
  const tags = Array.from({ length: MAX_TAGS_PER_SITE + 3 }, () => '重复');
  const result = normalizeTags(tags);
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, ['重复']);
});

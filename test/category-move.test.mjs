import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestPost as moveCategory } from '../functions/api/categories/move.js';
import { onRequestPut as updateCategory } from '../functions/api/categories/[id].js';
import { fixture } from './helpers/bookmark-sync-fixture.mjs';

function callMove(env, body) {
  const request = new Request('https://nav.example/api/categories/move', {
    method: 'POST',
    headers: { Cookie: 'admin_session=admin', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return moveCategory({ env, request });
}

function callDelete(env, id, childrenMode) {
  const request = new Request(`https://nav.example/api/categories/${id}`, {
    method: 'PUT',
    headers: { Cookie: 'admin_session=admin', 'Content-Type': 'application/json' },
    body: JSON.stringify(childrenMode ? { reset: true, children_mode: childrenMode } : { reset: true }),
  });
  return updateCategory({ env, request, params: { id: String(id) } });
}

function rows(db, sql, ...params) {
  return db.prepare(sql).all(...params);
}

function seed(db) {
  db.exec(`
    INSERT INTO category (id, catelog, sort_order, parent_id) VALUES
      (1, '工具', 1, 0),
      (2, '游戏', 2, 0),
      (3, '娱乐', 3, 0),
      (4, '在线看', 1, 3),
      (5, '视频平台', 2, 3),
      (6, '单机游戏', 1, 2);
  `);
}

test('同级拖拽：插到目标之前，整个层级的 sort_order 重新连续编号', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);

  const response = await callMove(env, { id: 3, parent_id: 0, before_id: 1 });
  assert.equal(response.status, 200, await response.clone().text());

  const roots = rows(db, 'SELECT id, sort_order FROM category WHERE parent_id = 0 ORDER BY sort_order');
  assert.deepEqual(roots.map(row => row.id), [3, 1, 2]);
  assert.deepEqual(roots.map(row => row.sort_order), [1, 2, 3]);
});

test('跨父级拖拽：二级分类换父级，旧层级和目标层级都重新编号', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);

  // 把「视频平台(5)」拖到「工具(1)」下、作为第一个子分类
  const response = await callMove(env, { id: 5, parent_id: 1, before_id: null });
  assert.equal(response.status, 200);

  assert.equal(db.prepare('SELECT parent_id FROM category WHERE id = 5').get().parent_id, 1);
  const inTool = rows(db, 'SELECT id, sort_order FROM category WHERE parent_id = 1 ORDER BY sort_order');
  assert.deepEqual(inTool.map(row => row.id), [5]);
  // 娱乐下只剩「在线看」，顺序回到 1，不留空洞
  const inFun = rows(db, 'SELECT id, sort_order FROM category WHERE parent_id = 3 ORDER BY sort_order');
  assert.deepEqual(inFun.map(row => row.id), [4]);
  assert.deepEqual(inFun.map(row => row.sort_order), [1]);
});

test('拖动父分类：子分类跟随父级一起移动，子分类的 parent_id 不变', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);

  // 娱乐(3) 连同 在线看(4) 整体挂到 工具(1) 下
  const response = await callMove(env, { id: 3, parent_id: 1, before_id: null });
  assert.equal(response.status, 200);

  assert.equal(db.prepare('SELECT parent_id FROM category WHERE id = 3').get().parent_id, 1);
  const children = rows(db, 'SELECT id, parent_id FROM category WHERE parent_id = 3 ORDER BY sort_order');
  assert.deepEqual(children.map(row => row.id), [4, 5]);
  assert.ok(children.every(row => row.parent_id === 3));
  // 一级分类里不再有娱乐，剩下的也重新编号
  const roots = rows(db, 'SELECT id, sort_order FROM category WHERE parent_id = 0 ORDER BY sort_order');
  assert.deepEqual(roots.map(row => row.id), [1, 2]);
  assert.deepEqual(roots.map(row => row.sort_order), [1, 2]);
});

test('不允许把分类拖进自己的子树，返回 400 且不改数据', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);

  const response = await callMove(env, { id: 3, parent_id: 4, before_id: null });
  assert.equal(response.status, 400);
  assert.match((await response.json()).message, /循环引用/);
  assert.equal(db.prepare('SELECT parent_id FROM category WHERE id = 3').get().parent_id, 0);

  const self = await callMove(env, { id: 3, parent_id: 3, before_id: null });
  assert.equal(self.status, 400);
});

test('插入位置已失效时返回 409，不写入任何顺序', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);

  const response = await callMove(env, { id: 1, parent_id: 0, before_id: 999 });
  assert.equal(response.status, 409);
  const roots = rows(db, 'SELECT id, sort_order FROM category WHERE parent_id = 0 ORDER BY id');
  assert.deepEqual(roots.map(row => row.sort_order), [1, 2, 3]);
});

test('拖进私密父级：整个子树和书签一起转私密', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);
  db.exec("UPDATE category SET is_private = 1 WHERE id = 1");
  db.exec("INSERT INTO sites (name, url, catelog_id, catelog_name) VALUES ('站点', 'https://a.example', 4, '在线看')");

  const response = await callMove(env, { id: 3, parent_id: 1, before_id: null });
  assert.equal(response.status, 200);
  assert.equal(db.prepare('SELECT is_private FROM category WHERE id = 3').get().is_private, 1);
  assert.equal(db.prepare('SELECT is_private FROM category WHERE id = 4').get().is_private, 1);
  assert.equal(db.prepare('SELECT is_private FROM sites WHERE catelog_id = 4').get().is_private, 1);
});

test('未登录不能移动分类', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);
  const request = new Request('https://nav.example/api/categories/move', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 3, parent_id: 1 }),
  });
  assert.equal((await moveCategory({ env, request })).status, 401);
});

test('删除父分类：默认拒绝，promote 把子分类提升为一级且顺序追加到末尾', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);

  const blocked = await callDelete(env, 3);
  assert.equal(blocked.status, 400);
  assert.match((await blocked.json()).message, /包含子分类/);

  const promoted = await callDelete(env, 3, 'promote');
  assert.equal(promoted.status, 200, await promoted.clone().text());
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM category WHERE id = 3').get().n, 0);
  const roots = rows(db, 'SELECT id, parent_id, sort_order FROM category WHERE parent_id = 0 ORDER BY sort_order');
  assert.deepEqual(roots.map(row => row.id), [1, 2, 4, 5]);
  assert.ok(roots.every(row => row.parent_id === 0));
});

test('删除父分类：cascade 清空整棵子树，但子树里有书签时拒绝', async t => {
  const { db, env } = fixture();
  t.after(() => db.close());
  seed(db);
  db.exec("INSERT INTO sites (name, url, catelog_id, catelog_name) VALUES ('站点', 'https://b.example', 4, '在线看')");

  const refused = await callDelete(env, 3, 'cascade');
  assert.equal(refused.status, 409);
  assert.match((await refused.json()).message, /子分类里还有书签/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM category WHERE id IN (3,4,5)').get().n, 3);

  db.exec('DELETE FROM sites');
  const removed = await callDelete(env, 3, 'cascade');
  assert.equal(removed.status, 200, await removed.clone().text());
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM category WHERE id IN (3,4,5)').get().n, 0);
  // 其它分类不受影响
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM category').get().n, 3);
});

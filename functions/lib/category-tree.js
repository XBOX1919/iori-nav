// functions/lib/category-tree.js
// 分类树的公共逻辑：环检测、兄弟顺序、子树收集。
// 分类的「移动」（改名/改父级）和「拖拽排序」都走这里，避免两套判定漂移。

import { CATEGORY_CYCLE_GUARD_ERROR } from './schema-migration';

// 新的父节点如果本身就是自己的后代，挂上去就会成环。
//
// 一条递归 CTE 走完整条祖先链：起点是拟用的 parentId，问它的祖先里有没有自己。
// 不用「最多向上查 N 层」的预算式检测——预算耗尽既不能证明无环，也不该当作
// 无环放行。UNION（不是 UNION ALL）保证即使库里已有环数据，这条判定自身也能终止。
// 单父节点链若既没有根也没有断开的引用，说明父分类本身已在环中。
export const ANCESTOR_HIT_SQL = `
  WITH RECURSIVE ancestors(id) AS (
    SELECT id FROM category WHERE id = ?
    UNION
    SELECT c.parent_id FROM category c
    INNER JOIN ancestors a ON c.id = a.id
    WHERE c.parent_id IS NOT NULL AND c.parent_id != 0
  )
  SELECT 1 AS hit FROM ancestors
  WHERE id = ?
    OR NOT EXISTS (
      SELECT 1 FROM ancestors a
      LEFT JOIN category c ON c.id = a.id
      WHERE c.id IS NULL OR c.parent_id IS NULL OR c.parent_id = 0
    )
  LIMIT 1
`;

export async function wouldCreateCycle(db, categoryId, parentId) {
  const targetId = Number.isFinite(Number(categoryId)) ? Number(categoryId) : categoryId;
  const hit = await db.prepare(ANCESTOR_HIT_SQL).bind(parentId, targetId).first();
  return Boolean(hit);
}

// D1 把触发器 RAISE(ABORT, 'category_cycle_guard') 的消息包装成
// `D1_ERROR: category_cycle_guard: SQLITE_CONSTRAINT`（批量执行时前面还可能带语句/偏移前缀）。
// 这里只认这个形状：标识符左侧是消息开头或 `: ` 边界，右侧紧跟 `:` / 空白 / 结束。
// 用裸 includes 的话，任何恰好出现该字面量、但实际是别的原因的错误（迁移 SQL 文本、
// 其它约束消息）都会被降级成 400，把真正的 500 级故障藏起来。
const CYCLE_GUARD_ERROR_PATTERN = new RegExp(
  `(?:^|:\\s*)${CATEGORY_CYCLE_GUARD_ERROR}(?=:|\\s|$)`
);

export function isCycleGuardError(error) {
  return CYCLE_GUARD_ERROR_PATTERN.test(String(error?.message || '').trim());
}

/** 某个父分类下的子分类 id，按现有 sort_order 升序（可排除一个 id） */
export async function listChildIds(db, parentId, excludeId = null) {
  const sql = excludeId === null
    ? 'SELECT id FROM category WHERE parent_id = ? ORDER BY sort_order ASC, id ASC'
    : 'SELECT id FROM category WHERE parent_id = ? AND id != ? ORDER BY sort_order ASC, id ASC';
  const statement = db.prepare(sql);
  const { results } = excludeId === null
    ? await statement.bind(parentId).all()
    : await statement.bind(parentId, excludeId).all();
  return (results || []).map(row => Number(row.id));
}

/**
 * 把一组 id 按数组顺序写成 1..n 的 sort_order。
 * 值没变化的行不落库（`AND sort_order != ?`），减少无意义的写入。
 */
export function buildSortOrderStatements(db, ids) {
  return ids.map((categoryId, index) => db.prepare(
    'UPDATE category SET sort_order = ?, update_time = CURRENT_TIMESTAMP WHERE id = ? AND sort_order != ?'
  ).bind(index + 1, categoryId, index + 1));
}

/** 递归收集一棵子树的全部 id（含自身），用于级联删除前的占用检查 */
export async function listSubtreeIds(db, rootId) {
  const { results } = await db.prepare(`
    WITH RECURSIVE sub(id) AS (
      SELECT id FROM category WHERE id = ?
      UNION
      SELECT c.id FROM category c
      INNER JOIN sub s ON c.parent_id = s.id
    )
    SELECT id FROM sub
  `).bind(rootId).all();
  return (results || []).map(row => Number(row.id));
}

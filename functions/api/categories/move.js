// functions/api/categories/move.js
// 拖拽移动分类：一次请求同时落库「父级归属」和「同级顺序」。
//
// body: { id, parent_id, before_id }
// - parent_id：新的父分类，0 表示一级分类
// - before_id：落到该分类之前；null/缺省表示落到目标父级末尾
//
// 为什么不用 reorder + 逐条 PUT：拖拽是「层级 + 顺序」的原子操作，
// 拆成多次请求会出现中途失败留下的半成品树；这里一次 batch 提交。

import { isAdminAuthenticated, errorResponse, jsonResponse, markHomeCacheDirty } from '../../_middleware';
import { isPrivateParentConflict } from '../../lib/category-write';
import { buildPrivateDescendantStatements } from '../../lib/privacy-guard';
import {
  buildSortOrderStatements,
  isCycleGuardError,
  listChildIds,
  wouldCreateCycle,
} from '../../lib/category-tree';
import { serverErrorResponse } from '../../lib/utils';

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  let dbMayHaveChanged = false;

  try {
    const body = await request.json();
    const categoryId = Number(body?.id);
    const parentId = body?.parent_id === undefined || body?.parent_id === null || body?.parent_id === ''
      ? 0
      : Number(body.parent_id);
    const beforeRaw = body?.before_id;
    const beforeId = beforeRaw === undefined || beforeRaw === null || beforeRaw === '' ? null : Number(beforeRaw);

    if (!Number.isFinite(categoryId) || categoryId <= 0) {
      return errorResponse('分类 ID 无效', 400);
    }
    if (!Number.isFinite(parentId) || parentId < 0) {
      return errorResponse('父分类无效', 400);
    }
    if (beforeId !== null && (!Number.isFinite(beforeId) || beforeId <= 0)) {
      return errorResponse('插入位置无效', 400);
    }

    const moved = await env.NAV_DB.prepare(
      'SELECT id, parent_id, is_private FROM category WHERE id = ?'
    ).bind(categoryId).first();
    if (!moved) {
      return errorResponse('分类不存在', 404);
    }

    if (parentId === categoryId) {
      return errorResponse('分类不能放到自己下面', 400);
    }

    let parent = null;
    if (parentId !== 0) {
      parent = await env.NAV_DB.prepare('SELECT id, is_private FROM category WHERE id = ?').bind(parentId).first();
      if (!parent) {
        return errorResponse('父分类不存在', 400);
      }
      if (await wouldCreateCycle(env.NAV_DB, categoryId, parentId)) {
        return errorResponse('不允许创建循环引用的分类层级', 400);
      }
    }

    // 目标层级里除自己以外的现有顺序，再把被拖动的分类插到 beforeId 之前
    const siblings = await listChildIds(env.NAV_DB, parentId, categoryId);
    let insertIndex = siblings.length;
    if (beforeId !== null) {
      const found = siblings.indexOf(beforeId);
      if (found < 0) {
        return errorResponse('目标位置已变化，请刷新后重试', 409);
      }
      insertIndex = found;
    }
    const ordered = [...siblings.slice(0, insertIndex), categoryId, ...siblings.slice(insertIndex)];

    const privateParent = parent?.is_private === 1 ? 1 : 0;
    const statements = [
      env.NAV_DB.prepare(`
        UPDATE category
        SET parent_id = ?,
            sort_order = ?,
            is_private = CASE WHEN ? = 1 THEN 1 ELSE is_private END,
            update_time = CURRENT_TIMESTAMP
        WHERE id = ?
      `).bind(parentId, insertIndex + 1, privateParent, categoryId),
      ...buildSortOrderStatements(env.NAV_DB, ordered),
    ];

    // 从旧父级移走后，旧层级重新紧凑编号，避免留下空洞影响后续插入位置
    const oldParentId = Number(moved.parent_id) || 0;
    if (oldParentId !== parentId) {
      const restOld = await listChildIds(env.NAV_DB, oldParentId, categoryId);
      statements.push(...buildSortOrderStatements(env.NAV_DB, restOld));
    }

    // 挂进私密父级时，整棵子树（含书签）必须一起转私密，否则公共导航会漏出子分类
    if (privateParent === 1) {
      statements.push(...buildPrivateDescendantStatements(env.NAV_DB, categoryId, parentId));
    }

    dbMayHaveChanged = true;
    await env.NAV_DB.batch(statements);

    return jsonResponse({ code: 200, message: '分类已移动' });
  } catch (e) {
    if (isCycleGuardError(e)) {
      return errorResponse('不允许创建循环引用的分类层级', 400);
    }
    if (isPrivateParentConflict(e)) {
      return errorResponse('父分类已转为私密，请刷新后重试', 409);
    }
    console.error('Failed to move category:', e);
    return serverErrorResponse('移动分类失败', e);
  } finally {
    if (dbMayHaveChanged) {
      await markHomeCacheDirty(env, 'all');
    }
  }
}

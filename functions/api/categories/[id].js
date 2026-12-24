// functions/api/categories/[id].js
import { isAdminAuthenticated, errorResponse, jsonResponse, normalizeSortOrder, markHomeCacheDirty } from '../../_middleware';
import { normalizeCategoryName } from '../../lib/validators';
import { normalizeCategoryIcon } from '../../lib/category-icons';
import { isPrivateParentConflict } from '../../lib/category-write';
import { buildPrivateDescendantStatements } from '../../lib/privacy-guard';
import { isCycleGuardError, listChildIds, listSubtreeIds, wouldCreateCycle } from '../../lib/category-tree';
import { serverErrorResponse } from '../../lib/utils';

export async function onRequestPut(context) {
  const { request, env, params } = context;
  const categoryId = decodeURIComponent(params.id);
  
  if (!(await isAdminAuthenticated(request, env))) {
    return errorResponse('Unauthorized', 401);
  }

  try {
    const body = await request.json();
    
    if (!categoryId) {
      return errorResponse('Category id is required', 400);
    }

    if (body && body.reset) {
      const dependencies = await env.NAV_DB.prepare(`
        SELECT EXISTS (SELECT 1 FROM sites WHERE catelog_id = ?) AS sites,
               EXISTS (SELECT 1 FROM pending_sites WHERE catelog_id = ?) AS pending
      `).bind(categoryId, categoryId).first();

      if (dependencies.pending) {
        return errorResponse('无法删除：该分类有待审核投稿，请先审核、驳回或在审核时改选分类', 409);
      }

      // 子分类处理方式：block（默认，拒绝删除）/ promote（提升为一级分类）/ cascade（连同子树删除）
      const childMode = String(body.children_mode || 'block');
      if (!['block', 'promote', 'cascade'].includes(childMode)) {
        return errorResponse('子分类处理方式无效', 400);
      }

      const childIds = await listChildIds(env.NAV_DB, categoryId);
      if (childIds.length > 0 && childMode === 'block') {
        return errorResponse('无法删除：该分类包含子分类，请先删除或移动子分类', 400);
      }
      if (dependencies.sites) {
        return errorResponse('无法删除：该分类包含书签，请先删除或移动书签', 400);
      }

      const statements = [];
      let expectedChanges = 1;

      if (childIds.length > 0 && childMode === 'promote') {
        // 子分类挂到一级分类末尾，书签跟着分类走，不产生任何删除
        const rootIds = await listChildIds(env.NAV_DB, 0);
        childIds.forEach((childId, index) => {
          statements.push(env.NAV_DB.prepare(`
            UPDATE category SET parent_id = 0, sort_order = ?, update_time = CURRENT_TIMESTAMP
            WHERE id = ? AND parent_id = ?
          `).bind(rootIds.length + index + 1, childId, categoryId));
        });
      }

      if (childIds.length > 0 && childMode === 'cascade') {
        const subtreeIds = await listSubtreeIds(env.NAV_DB, categoryId);
        const placeholders = subtreeIds.map(() => '?').join(',');
        // 整棵子树里只要还有书签或待审核投稿就不删，避免连带丢数据
        const used = await env.NAV_DB.prepare(`
          SELECT (SELECT COUNT(*) FROM sites WHERE catelog_id IN (${placeholders})) AS sites,
                 (SELECT COUNT(*) FROM pending_sites WHERE catelog_id IN (${placeholders})) AS pending
        `).bind(...subtreeIds, ...subtreeIds).first();
        if (used?.sites || used?.pending) {
          return errorResponse('无法删除：子分类里还有书签或待审核投稿，请先处理后再删除', 409);
        }
        statements.push(env.NAV_DB.prepare(`DELETE FROM category WHERE id IN (${placeholders})`).bind(...subtreeIds));
        expectedChanges = subtreeIds.length;
      } else {
        // 预检只提供具体提示。删除语句还需防止预检后有新投稿、审核通过或新增子分类。
        statements.push(env.NAV_DB.prepare(`
          DELETE FROM category WHERE id = ?
            AND NOT EXISTS (SELECT 1 FROM category child WHERE child.parent_id = category.id)
            AND NOT EXISTS (SELECT 1 FROM sites WHERE catelog_id = category.id)
            AND NOT EXISTS (SELECT 1 FROM pending_sites WHERE catelog_id = category.id)
        `).bind(categoryId));
      }

      const results = await env.NAV_DB.batch(statements);
      const deleted = results[results.length - 1];
      if (deleted.meta?.changes !== expectedChanges) {
        return errorResponse('分类或关联内容已变化，请刷新后重试', 409);
      }

      await markHomeCacheDirty(env, 'all');

      return jsonResponse({
        code: 200,
        message: 'Category deleted successfully'
      });
    }

    const categoryNameResult = normalizeCategoryName(body.catelog);
    let { sort_order } = body;

    if (!categoryNameResult.ok) {
      return errorResponse(categoryNameResult.message, 400);
    }
    const catelog = categoryNameResult.value;

    const parentId = body.parent_id !== undefined ? parseInt(body.parent_id, 10) : 0;

    // 检查 parent_id 不能指向自身
    if (parentId !== 0 && String(parentId) === String(categoryId)) {
      return errorResponse('分类不能设为自身的子分类', 400);
    }

    // 检查 parent_id 存在性及循环引用
    let parentCategory = null;
    if (parentId !== 0) {
      parentCategory = await env.NAV_DB.prepare('SELECT id, is_private FROM category WHERE id = ?').bind(parentId).first();
      if (!parentCategory) {
        return errorResponse('父分类不存在', 400);
      }
      // 检查新的父节点是否在自己的子树里（是则成环）
      if (await wouldCreateCycle(env.NAV_DB, categoryId, parentId)) {
        return errorResponse('不允许创建循环引用的分类层级', 400);
      }
    }

    // 检查在同一个父分类下，分类名称是否已存在（排除自身）
    const existingCategory = await env.NAV_DB.prepare('SELECT id FROM category WHERE catelog = ? AND parent_id = ? AND id != ?')
      .bind(catelog, parentId, categoryId)
      .first();

    if (existingCategory) {
      return errorResponse('该分类名称在当前父分类下已存在', 409);
    }

    sort_order = normalizeSortOrder(sort_order);
    const isPrivate = parentCategory?.is_private === 1 ? 1 : (body.is_private ? 1 : 0);
    // icon 未传时保持原值（COALESCE 兜住 null），传空串 = 回到「按名称自动匹配」
    const iconProvided = Object.prototype.hasOwnProperty.call(body, 'icon');
    const icon = iconProvided ? normalizeCategoryIcon(body.icon) : null;

    // batch 内零行更新不会触发回滚。改名和私密传播也必须以父级仍在为条件。
    const batchStmts = [
      env.NAV_DB.prepare(`UPDATE category SET catelog = ?, sort_order = ?, parent_id = ?, is_private = ?, icon = COALESCE(?, icon)
        WHERE id = ? AND (? = 0 OR EXISTS (SELECT 1 FROM category WHERE id = ?))`)
        .bind(catelog, sort_order, parentId, isPrivate, icon, categoryId, parentId, parentId),
      env.NAV_DB.prepare(`UPDATE sites SET catelog_name = ? WHERE catelog_id = ?
        AND EXISTS (SELECT 1 FROM category WHERE id = sites.catelog_id AND parent_id = ?)`)
        .bind(catelog, categoryId, parentId),
    ];

    // A private category makes the whole subtree private so public navigation cannot expose descendants.
    if (isPrivate === 1) {
      batchStmts.push(...buildPrivateDescendantStatements(env.NAV_DB, categoryId, parentId));
    }

    const results = await env.NAV_DB.batch(batchStmts);
    if (results?.[0].meta?.changes === 0) return errorResponse('分类或父分类已变化，请刷新后重试', 409);

    await markHomeCacheDirty(env, 'all');

    return jsonResponse({
      code: 200,
      message: 'Category updated successfully'
    });
   
  } catch (e) {
    // 上面的 CTE 已先拦一次；能走到这里说明并发窗口里被数据库触发器兜住了。
    // 触发器只会抛 'category_cycle_guard'，转成用户能看懂的 400，而不是 500。
    if (isCycleGuardError(e)) {
      return errorResponse('不允许创建循环引用的分类层级', 400);
    }
    if (isPrivateParentConflict(e)) return errorResponse('父分类已转为私密，请刷新后重试', 409);
    // 其他错误保留原始信息：既回给调用方，也留一条服务端日志。
    console.error('Failed to process category request:', e);
    return serverErrorResponse('Failed to process category request', e);
  }
}

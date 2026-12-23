/**
 * admin-categories.js
 * 分类管理：树形展示 + 拖拽调整层级/顺序 + 图标选择器。
 *
 * 数据契约（与 admin-shared.js 一致）：
 * - window.categoriesData：扁平分类数组（含 site_count / icon / parent_id / sort_order）
 * - window.categoriesTree：buildCategoryTree 生成的树
 * - window.fetchCategories()：分类变更后重新拉取并重画（书签、批量、待审核模块也会调用）
 */
(function () {
  'use strict';

  const COLLAPSED_KEY = 'iori_admin_cat_collapsed';

  const treeEl = document.getElementById('categoryTree');
  const summaryEl = document.getElementById('categoryTreeSummary');
  const searchInput = document.getElementById('categorySearchInput');
  const addRootBtn = document.getElementById('categoryAddRootBtn');
  const addCategoryBtn = document.getElementById('addCategoryBtn');
  const expandAllBtn = document.getElementById('categoryExpandAllBtn');
  const collapseAllBtn = document.getElementById('categoryCollapseAllBtn');
  const deleteChildrenOptions = document.getElementById('deleteCategoryChildrenOptions');
  const deleteChildCountEl = document.getElementById('deleteCategoryChildCount');

  let categoryCurrentPage = 1;
  const categoryPageSize = 10000;

  const state = {
    collapsed: loadCollapsed(),
    query: '',
    drag: null,
  };

  const SVG = {
    caret: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4.2-4.2"/></svg>',
  };

  function escapeHtml(value) {
    return window.escapeHTML ? window.escapeHTML(value) : String(value ?? '');
  }

  function loadCollapsed() {
    try {
      const raw = window.localStorage.getItem(COLLAPSED_KEY);
      return new Set((JSON.parse(raw || '[]') || []).map(Number));
    } catch (e) {
      return new Set();
    }
  }

  function saveCollapsed() {
    try {
      window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...state.collapsed]));
    } catch (e) { /* 隐私模式下忽略 */ }
  }

  function getCategoryMap() {
    const map = new Map();
    (window.categoriesData || []).forEach(cat => map.set(Number(cat.id), cat));
    return map;
  }

  function getCategoryIconLib() {
    return window.IoriCategoryIcons || null;
  }

  // ========== 树形渲染 ==========
  function buildVisibleIds(nodes, query) {
    const visible = new Set();
    const walk = (list, ancestors) => {
      list.forEach(node => {
        const id = Number(node.id);
        const matched = String(node.catelog || '').toLowerCase().includes(query);
        if (matched) {
          visible.add(id);
          ancestors.forEach(ancestorId => visible.add(ancestorId));
          const addDescendants = children => children.forEach(child => {
            visible.add(Number(child.id));
            addDescendants(child.children || []);
          });
          addDescendants(node.children || []);
        }
        walk(node.children || [], ancestors.concat(id));
      });
    };
    walk(nodes, []);
    return visible;
  }

  function highlightName(name, query) {
    const safe = escapeHtml(name);
    if (!query) return safe;
    const escapedQuery = escapeHtml(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(escapedQuery, 'i'), match => `<span class="cat-tree-mark">${match}</span>`);
  }

  function nodeHtml(node, depth, visible) {
    const id = Number(node.id);
    const name = String(node.catelog || '');
    const children = (node.children || []).filter(child => !visible || visible.has(Number(child.id)));
    const childTotal = (node.children || []).length;
    const hasChildren = childTotal > 0;
    const expanded = state.query ? children.length > 0 : !state.collapsed.has(id);
    const lib = getCategoryIconLib();
    const iconKey = lib ? lib.pickCategoryIcon(name, node.icon) : 'tag';
    const iconLabel = node.icon && lib?.CATEGORY_ICONS?.[node.icon]
      ? `自定义图标：${lib.CATEGORY_ICONS[node.icon].label || node.icon}`
      : '按分类名自动匹配图标';
    const iconSvg = lib ? lib.renderCategoryIconSvg(iconKey, 'admin-cat-icon-svg') : '';
    const siteCount = Number(node.site_count || 0);

    return `
      <div class="cat-node" data-id="${id}" data-depth="${depth}" role="treeitem"${hasChildren ? ` aria-expanded="${expanded}"` : ''}>
        <div class="cat-row">
          <button type="button" class="cat-caret${hasChildren ? '' : ' is-empty'}" aria-label="展开或折叠${hasChildren ? '（' + childTotal + ' 个子分类）' : ''}"${hasChildren ? '' : ' tabindex="-1" aria-hidden="true"'}>${SVG.caret}</button>
          <span class="cat-handle" title="拖动调整顺序或层级">⠿</span>
          <span class="admin-cat-icon${node.icon ? '' : ' is-auto'}" title="${escapeHtml(iconLabel)}">${iconSvg}</span>
          <span class="cat-name" title="${escapeHtml(name)}">${highlightName(name, state.query)}</span>
          ${node.is_private ? `<span class="cat-lock">${SVG.lock}私密</span>` : ''}
          <span class="cat-tag" title="该分类直接包含的书签数">书签 ${siteCount}</span>
          ${hasChildren ? `<span class="cat-tag" title="直接子分类数量">子分类 ${childTotal}</span>` : ''}
          <span class="cat-tag cat-tag-id">ID ${id}</span>
          <div class="cat-actions">
            <button type="button" data-act="add-child" title="新增子分类">${SVG.plus}</button>
            <button type="button" data-act="edit" title="编辑分类">${SVG.edit}</button>
            <button type="button" data-act="delete" title="删除分类">${SVG.trash}</button>
          </div>
        </div>
        ${hasChildren ? `<div class="cat-children"${expanded ? '' : ' hidden'}">${children.map(child => nodeHtml(child, depth + 1, visible)).join('')}</div>` : ''}
      </div>
    `;
  }

  function countCategories(nodes) {
    return nodes.reduce((sum, node) => sum + 1 + countCategories(node.children || []), 0);
  }

  function countVisibleCategories(node, visible) {
    if (!visible.has(Number(node.id))) return 0;
    return 1 + (node.children || []).reduce((sum, child) => sum + countVisibleCategories(child, visible), 0);
  }

  function renderTree() {
    if (!treeEl) return;

    const roots = window.categoriesTree || [];
    const query = state.query.trim().toLowerCase();

    if (!roots.length) {
      treeEl.innerHTML = '<div class="cat-tree-empty">还没有分类，点「新增一级分类」开始。</div>';
      if (summaryEl) summaryEl.textContent = '';
      return;
    }

    const visible = query ? buildVisibleIds(roots, query) : null;
    const shownRoots = visible ? roots.filter(node => visible.has(Number(node.id))) : roots;

    if (!shownRoots.length) {
      treeEl.innerHTML = '<div class="cat-tree-empty">没有匹配「' + escapeHtml(state.query.trim()) + '」的分类。</div>';
      if (summaryEl) summaryEl.textContent = '0 个匹配';
      return;
    }

    treeEl.innerHTML = shownRoots.map(node => nodeHtml(node, 0, visible)).join('');

    if (summaryEl) {
      const total = countCategories(roots);
      const shown = visible
        ? shownRoots.reduce((sum, node) => sum + countVisibleCategories(node, visible), 0)
        : total;
      summaryEl.textContent = visible
        ? `匹配 ${shown} 个 / 共 ${total} 个分类`
        : `共 ${total} 个分类 · ${roots.length} 个一级分类`;
    }
  }

  function toggleNodeExpanded(nodeEl) {
    const id = Number(nodeEl.dataset.id);
    const childrenEl = nodeEl.querySelector(':scope > .cat-children');
    if (!childrenEl) return;
    const expanded = nodeEl.getAttribute('aria-expanded') === 'true';
    const next = !expanded;
    nodeEl.setAttribute('aria-expanded', String(next));
    childrenEl.hidden = !next;
    if (next) state.collapsed.delete(id);
    else state.collapsed.add(id);
    saveCollapsed();
  }

  function setAllExpanded(expanded) {
    state.collapsed = new Set();
    if (!expanded) {
      const walk = nodes => nodes.forEach(node => {
        if ((node.children || []).length > 0) {
          state.collapsed.add(Number(node.id));
          walk(node.children);
        }
      });
      walk(window.categoriesTree || []);
    }
    saveCollapsed();
    renderTree();
  }

  // ========== 拉取数据 ==========
  window.fetchCategories = function (page = categoryCurrentPage) {
    if (!treeEl) return;
    categoryCurrentPage = page;

    treeEl.innerHTML = '<div class="cat-tree-empty">加载中…</div>';

    return fetch(`/api/categories?page=${page}&pageSize=${categoryPageSize}`)
      .then(res => res.json())
      .then(data => {
        if (data.code !== 200) {
          window.showMessage(data.message || '加载分类失败', 'error');
          treeEl.innerHTML = '<div class="cat-tree-empty">加载失败，请刷新重试</div>';
          return;
        }
        window.categoriesData = data.data || [];
        window.categoriesTree = typeof window.buildCategoryTree === 'function'
          ? window.buildCategoryTree(window.categoriesData)
          : (window.categoriesTree || []);
        renderTree();
      })
      .catch(err => {
        console.error('Fetch Categories Error:', err);
        window.showMessage('网络错误: ' + err.message, 'error');
        treeEl.innerHTML = '<div class="cat-tree-empty">加载失败，请刷新重试</div>';
      });
  };

  // ========== 行内交互 ==========
  function bindTreeEvents() {
    if (!treeEl || treeEl.dataset.bound === 'true') return;
    treeEl.dataset.bound = 'true';

    treeEl.addEventListener('click', event => {
      const caret = event.target.closest('.cat-caret');
      if (caret) {
        const nodeEl = caret.closest('.cat-node');
        if (nodeEl) toggleNodeExpanded(nodeEl);
        return;
      }

      const actionBtn = event.target.closest('.cat-actions button');
      if (!actionBtn) return;
      const nodeEl = actionBtn.closest('.cat-node');
      if (!nodeEl) return;
      const category = getCategoryMap().get(Number(nodeEl.dataset.id));
      if (!category) return;

      const act = actionBtn.dataset.act;
      if (act === 'add-child') openAddCategoryModal(category.id);
      else if (act === 'edit') openEditCategoryModal(category.id);
      else if (act === 'delete') openDeleteCategoryModal(category);
    });

    treeEl.addEventListener('pointerdown', onHandlePointerDown);
  }

  // ========== 拖拽 ==========
  function isDescendantOf(candidateId, ancestorId) {
    const map = getCategoryMap();
    let current = map.get(Number(candidateId));
    let guard = 0;
    while (current && guard < 200) {
      guard += 1;
      const parentId = Number(current.parent_id || 0);
      if (!parentId) return false;
      if (parentId === Number(ancestorId)) return true;
      current = map.get(parentId);
    }
    return false;
  }

  function clearDropMarks() {
    treeEl.querySelectorAll('.cat-row').forEach(row => {
      row.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-inside', 'is-drop-invalid');
    });
  }

  function onHandlePointerDown(event) {
    const handle = event.target.closest('.cat-handle');
    if (!handle || event.button > 0) return;
    const nodeEl = handle.closest('.cat-node');
    if (!nodeEl) return;

    event.preventDefault();

    const ghost = document.createElement('div');
    ghost.className = 'cat-drag-ghost';
    ghost.textContent = nodeEl.querySelector('.cat-name')?.textContent || '';
    document.body.appendChild(ghost);

    state.drag = {
      id: Number(nodeEl.dataset.id),
      nodeEl,
      ghost,
      drop: null,
      expandTimer: null,
      expandTarget: null,
    };

    nodeEl.classList.add('is-dragging');
    document.body.classList.add('cat-dragging');
    positionGhost(event.clientX, event.clientY);

    document.addEventListener('pointermove', onDragMove);
    document.addEventListener('pointerup', onDragEnd);
    document.addEventListener('pointercancel', onDragCancel);
    document.addEventListener('keydown', onDragKeydown);
  }

  function positionGhost(x, y) {
    const ghost = state.drag?.ghost;
    if (!ghost) return;
    ghost.style.left = x + 'px';
    ghost.style.top = y + 'px';
  }

  function onDragMove(event) {
    const drag = state.drag;
    if (!drag) return;
    event.preventDefault();
    positionGhost(event.clientX, event.clientY);

    const hit = document.elementFromPoint(event.clientX, event.clientY);
    const row = hit?.closest?.('.cat-row');
    clearDropMarks();

    if (!row || !treeEl.contains(row)) {
      drag.drop = null;
      return;
    }

    const targetNode = row.closest('.cat-node');
    const targetId = Number(targetNode.dataset.id);
    const target = getCategoryMap().get(targetId);
    if (!target) {
      drag.drop = null;
      return;
    }

    const rect = row.getBoundingClientRect();
    const ratio = rect.height ? (event.clientY - rect.top) / rect.height : 0.5;
    const mode = ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'inside';

    let allowed = targetId !== drag.id;
    if (allowed) {
      const parentId = mode === 'inside' ? targetId : Number(target.parent_id || 0);
      // 拖到自己身上、或拖进自己的子树都会成环，直接判非法
      allowed = parentId !== drag.id && !isDescendantOf(parentId, drag.id);
    }

    if (!allowed) {
      row.classList.add('is-drop-invalid');
      drag.drop = null;
      return;
    }

    row.classList.add(`is-drop-${mode}`);
    drag.drop = {
      targetId,
      mode,
      parentId: mode === 'inside' ? targetId : Number(target.parent_id || 0),
    };

    if (mode === 'inside') scheduleAutoExpand(drag, targetNode);
    else cancelAutoExpand(drag);
  }

  function scheduleAutoExpand(drag, nodeEl) {
    const childrenEl = nodeEl.querySelector(':scope > .cat-children');
    if (!childrenEl || !childrenEl.hidden) return;
    if (drag.expandTarget === nodeEl) return;
    cancelAutoExpand(drag);
    drag.expandTarget = nodeEl;
    drag.expandTimer = window.setTimeout(() => {
      const current = state.drag;
      if (!current || current !== drag) return;
      if (nodeEl.isConnected) toggleNodeExpanded(nodeEl);
      drag.expandTimer = null;
      drag.expandTarget = null;
    }, 550);
  }

  function cancelAutoExpand(drag) {
    if (drag.expandTimer) {
      window.clearTimeout(drag.expandTimer);
      drag.expandTimer = null;
    }
    drag.expandTarget = null;
  }

  function onDragKeydown(event) {
    if (event.key === 'Escape') onDragCancel();
  }

  function finishDrag() {
    const drag = state.drag;
    if (!drag) return;
    cancelAutoExpand(drag);
    drag.ghost?.remove();
    drag.nodeEl?.classList.remove('is-dragging');
    document.body.classList.remove('cat-dragging');
    clearDropMarks();
    document.removeEventListener('pointermove', onDragMove);
    document.removeEventListener('pointerup', onDragEnd);
    document.removeEventListener('pointercancel', onDragCancel);
    document.removeEventListener('keydown', onDragKeydown);
    state.drag = null;
  }

  function onDragCancel() {
    finishDrag();
  }

  function onDragEnd() {
    const drag = state.drag;
    if (!drag) return;
    const drop = drag.drop;
    finishDrag();
    if (!drop) return;

    let beforeId = null;
    if (drop.mode === 'before') {
      beforeId = drop.targetId;
    } else if (drop.mode === 'after') {
      beforeId = findNextSiblingId(drop.targetId, drag.id);
    }

    submitMove(drag.id, drop.parentId, beforeId);
  }

  function findNextSiblingId(targetId, draggingId) {
    const nodeEl = treeEl.querySelector(`.cat-node[data-id="${targetId}"]`);
    if (!nodeEl) return null;
    let sibling = nodeEl.nextElementSibling;
    while (sibling) {
      if (sibling.classList.contains('cat-node')) {
        const id = Number(sibling.dataset.id);
        if (id !== draggingId) return id;
      }
      sibling = sibling.nextElementSibling;
    }
    return null;
  }

  function submitMove(id, parentId, beforeId) {
    window.showMessage('正在保存分类位置…', 'info');
    fetch('/api/categories/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, parent_id: parentId, before_id: beforeId }),
    })
      .then(res => res.json())
      .then(data => {
        if (data.code !== 200) {
          window.showMessage(data.message || '移动分类失败', 'error');
        } else {
          window.showMessage('分类位置已保存', 'success');
        }
        return window.fetchCategories();
      })
      .then(() => {
        if (typeof window.loadGlobalCategories === 'function') window.loadGlobalCategories();
      })
      .catch(err => window.showMessage('移动分类失败: ' + err.message, 'error'));
  }

  // ========== 新增 / 编辑 ==========
  function showModal(modal) {
    if (!modal) return;
    modal.style.display = 'block';
    document.body.classList.add('modal-open');
  }

  function hideModal(modal) {
    if (!modal) return;
    modal.style.display = 'none';
    document.body.classList.remove('modal-open');
  }

  function openAddCategoryModal(parentId = 0) {
    const modal = document.getElementById('addCategoryModal');
    if (!modal) return;
    const parent = Number(parentId) || 0;
    const heading = modal.querySelector('h2');
    if (heading) heading.textContent = parent ? '新增子分类' : '新增分类';

    const nameInput = document.getElementById('newCategoryName');
    if (nameInput) nameInput.value = '';
    const sortInput = document.getElementById('newCategorySortOrder');
    if (sortInput) sortInput.value = '';
    const privateInput = document.getElementById('newCategoryIsPrivate');
    if (privateInput) privateInput.checked = false;

    if (typeof window.createCascadingDropdown === 'function') {
      window.createCascadingDropdown('newCategoryParentWrapper', 'newCategoryParent', window.categoriesTree || [], String(parent));
    }
    const parentInput = document.getElementById('newCategoryParent');
    if (parentInput) parentInput.value = String(parent);

    // 先显示弹窗再渲染图标选择器：隐藏状态下容器高度为 0，无法把已选图标滚到可视区
    showModal(modal);
    renderCategoryIconPicker('newCategoryIconPicker', 'newCategoryIcon', '');
    nameInput?.focus();
  }

  function openEditCategoryModal(categoryId) {
    const category = getCategoryMap().get(Number(categoryId));
    if (!category) {
      window.showMessage('找不到分类数据', 'error');
      return;
    }
    const modal = document.getElementById('editCategoryModal');
    if (!modal) return;

    document.getElementById('editCategoryId').value = category.id;
    document.getElementById('editCategoryName').value = category.catelog;
    const sortOrder = category.sort_order;
    document.getElementById('editCategorySortOrder').value =
      (sortOrder === null || sortOrder === undefined || sortOrder === 9999) ? '' : sortOrder;
    document.getElementById('editCategoryIsPrivate').checked = !!category.is_private;

    if (typeof window.createCascadingDropdown === 'function') {
      window.createCascadingDropdown('editCategoryParentWrapper', 'editCategoryParent', window.categoriesTree || [], category.parent_id || '0', category.id);
    }

    showModal(modal);
    renderCategoryIconPicker('editCategoryIconPicker', 'editCategoryIcon', category.icon || '');
  }

  function refreshAfterChange() {
    window.fetchCategories();
    if (typeof window.fetchConfigs === 'function') window.fetchConfigs();
    if (typeof window.loadGlobalCategories === 'function') window.loadGlobalCategories();
  }

  // ========== 删除 ==========
  function openDeleteCategoryModal(category) {
    const siteCount = Number(category.site_count || 0);
    // 扁平数据里没有 children，子分类数量按 parent_id 现算
    const childCount = (window.categoriesData || []).filter(
      item => Number(item.parent_id || 0) === Number(category.id)
    ).length;

    if (siteCount > 0) {
      window.showMessage(`无法删除：该分类包含 ${siteCount} 个书签，请先移动或删除书签`, 'error');
      return;
    }

    const modal = document.getElementById('deleteCategoryConfirmModal');
    if (!modal) return;

    const nameEl = document.getElementById('deleteCategoryName');
    if (nameEl) nameEl.textContent = category.catelog;

    if (deleteChildrenOptions) {
      deleteChildrenOptions.hidden = childCount === 0;
      if (deleteChildCountEl) deleteChildCountEl.textContent = String(childCount);
    }
    modal.querySelectorAll('input[name="deleteChildrenMode"]').forEach(input => {
      input.checked = input.value === 'block';
    });

    const confirmBtn = document.getElementById('confirmDeleteCategoryBtn');
    if (confirmBtn) {
      // 每次都换一个新节点，避免上一次的监听器残留
      const freshBtn = confirmBtn.cloneNode(true);
      confirmBtn.parentNode.replaceChild(freshBtn, confirmBtn);
      freshBtn.addEventListener('click', () => {
        const checked = modal.querySelector('input[name="deleteChildrenMode"]:checked');
        const mode = childCount === 0 ? 'block' : (checked?.value || 'block');
        hideModal(modal);
        deleteCategory(category.id, mode);
      });
    }

    const cancelBtn = document.getElementById('cancelDeleteCategoryBtn');
    if (cancelBtn) cancelBtn.onclick = () => hideModal(modal);
    const closeBtn = document.getElementById('closeDeleteCategoryConfirmModal');
    if (closeBtn) closeBtn.onclick = () => hideModal(modal);
    modal.onclick = event => {
      if (event.target === modal) hideModal(modal);
    };

    showModal(modal);
  }

  function deleteCategory(id, childrenMode = 'block') {
    fetch('/api/categories/' + encodeURIComponent(id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset: true, children_mode: childrenMode }),
    })
      .then(res => res.json())
      .then(data => {
        if (data.code === 200) {
          window.showMessage('删除成功', 'success');
          refreshAfterChange();
        } else {
          window.showMessage(data.message || '删除失败', 'error');
        }
      })
      .catch(err => window.showMessage('网络错误: ' + err.message, 'error'));
  }

  // ========== 表单提交 ==========
  function bindForms() {
    const addForm = document.getElementById('addCategoryForm');
    const addModal = document.getElementById('addCategoryModal');
    if (addForm && addForm.dataset.bound !== 'true') {
      addForm.dataset.bound = 'true';
      addForm.addEventListener('submit', event => {
        event.preventDefault();

        const name = document.getElementById('newCategoryName').value.trim();
        if (!name) {
          window.showMessage('分类名称不能为空', 'error');
          return;
        }
        if ((window.categoriesData || []).some(cat => cat.catelog === name && String(cat.parent_id || 0) === String(document.getElementById('newCategoryParent').value || 0))) {
          window.showMessage('同一父级下已存在同名分类', 'error');
          return;
        }

        const payload = {
          catelog: name,
          parent_id: document.getElementById('newCategoryParent').value || '0',
          is_private: document.getElementById('newCategoryIsPrivate').checked,
          icon: document.getElementById('newCategoryIcon')?.value || '',
        };
        const sortOrder = document.getElementById('newCategorySortOrder').value.trim();
        if (sortOrder !== '') payload.sort_order = Number(sortOrder);

        fetch('/api/categories/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
          .then(res => res.json())
          .then(data => {
            if (data.code === 200 || data.code === 201) {
              window.showMessage('分类创建成功', 'success');
              hideModal(addModal);
              addForm.reset();
              refreshAfterChange();
            } else {
              window.showMessage(data.message || '分类创建失败', 'error');
            }
          })
          .catch(err => window.showMessage('网络错误: ' + err.message, 'error'));
      });
    }

    const editForm = document.getElementById('editCategoryForm');
    const editModal = document.getElementById('editCategoryModal');
    if (editForm && editForm.dataset.bound !== 'true') {
      editForm.dataset.bound = 'true';
      editForm.addEventListener('submit', event => {
        event.preventDefault();

        const id = document.getElementById('editCategoryId').value;
        const name = document.getElementById('editCategoryName').value.trim();
        const parentId = document.getElementById('editCategoryParent').value;
        if (!name) {
          window.showMessage('分类名称不能为空', 'error');
          return;
        }

        const duplicated = (window.categoriesData || []).some(cat =>
          cat.catelog === name && String(cat.id) !== String(id) && String(cat.parent_id || 0) === String(parentId || 0)
        );
        if (duplicated) {
          window.showMessage('同一父级下已存在同名分类', 'error');
          return;
        }

        const payload = {
          catelog: name,
          parent_id: parentId,
          is_private: document.getElementById('editCategoryIsPrivate').checked,
          icon: document.getElementById('editCategoryIcon')?.value || '',
        };
        const sortOrder = document.getElementById('editCategorySortOrder').value.trim();
        if (sortOrder !== '') payload.sort_order = Number(sortOrder);

        fetch(`/api/categories/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
          .then(res => res.json())
          .then(data => {
            if (data.code === 200) {
              window.showMessage('分类更新成功', 'success');
              hideModal(editModal);
              refreshAfterChange();
            } else {
              window.showMessage(data.message || '分类更新失败', 'error');
            }
          })
          .catch(err => window.showMessage('网络错误: ' + err.message, 'error'));
      });
    }

    // 关闭按钮 / 取消按钮
    const closers = [
      ['closeCategoryModal', 'addCategoryModal'],
      ['cancelAddCategoryBtn', 'addCategoryModal'],
      ['closeEditCategoryModal', 'editCategoryModal'],
      ['cancelEditCategoryBtn', 'editCategoryModal'],
    ];
    closers.forEach(([buttonId, modalId]) => {
      const button = document.getElementById(buttonId);
      const modal = document.getElementById(modalId);
      if (!button || !modal || button.dataset.bound === 'true') return;
      button.dataset.bound = 'true';
      button.addEventListener('click', () => hideModal(modal));
    });
  }

  // ========== 图标选择器（离线图标库） ==========
  function shortIconLabel(label) {
    return String(label || '').split(' / ')[0];
  }

  function iconPickerItemHtml(key, selected) {
    const lib = getCategoryIconLib();
    const icon = lib?.CATEGORY_ICONS?.[key] || {};
    const isAuto = key === 'auto';
    const active = isAuto ? selected === '' : selected === key;
    const label = isAuto ? '自动' : shortIconLabel(icon.label || key);
    return `<button type="button" class="icon-picker-item${active ? ' is-selected' : ''}" data-icon-key="${escapeHtml(key)}" title="${escapeHtml(isAuto ? '自动（按分类名匹配）' : (icon.label || key))}" role="option" aria-selected="${active}">
      ${isAuto ? '<span class="icon-picker-auto">自动</span>' : lib.renderCategoryIconSvg(key, 'icon-picker-svg')}
      <span class="icon-picker-label">${escapeHtml(label)}</span>
    </button>`;
  }

  function renderCategoryIconPicker(containerId, inputId, currentKey) {
    const container = document.getElementById(containerId);
    const input = document.getElementById(inputId);
    if (!container || !input) return;

    const lib = getCategoryIconLib();
    const selected = lib ? lib.normalizeCategoryIcon(currentKey) : '';
    input.value = selected;

    if (!lib) {
      container.innerHTML = '<p class="icon-picker-empty is-error">图标库未加载，请刷新页面</p>';
      return;
    }

    const groups = lib.CATEGORY_ICON_GROUPS || [];
    container.__picker = { selected, query: '', group: '' };
    container.innerHTML = `
      <div class="icon-picker-head">
        <label class="icon-picker-search">
          ${SVG.search}
          <input type="search" class="icon-picker-query" placeholder="搜索图标：游戏 / 云 / 钱包 / pdf" autocomplete="off" aria-label="搜索分类图标">
        </label>
        <span class="icon-picker-current"></span>
      </div>
      <div class="icon-picker-groups" role="tablist" aria-label="图标分组">
        <button type="button" class="icon-picker-chip is-active" data-group="">全部</button>
        ${groups.map(group => `<button type="button" class="icon-picker-chip" data-group="${escapeHtml(group.key)}">${escapeHtml(group.label)}</button>`).join('')}
      </div>
      <div class="icon-picker-grid" role="listbox" aria-label="分类图标"></div>
      <p class="icon-picker-count"></p>
    `;

    const grid = container.querySelector('.icon-picker-grid');
    const countEl = container.querySelector('.icon-picker-count');
    const currentEl = container.querySelector('.icon-picker-current');

    container.__paint = () => {
      const picker = container.__picker;
      const keys = lib.searchCategoryIcons(picker.query, picker.group);

      if (keys.length) {
        grid.innerHTML = keys.map(key => iconPickerItemHtml(key, picker.selected)).join('');
      } else {
        grid.innerHTML = '<p class="icon-picker-empty">没有匹配的图标，换个关键词试试</p>';
      }

      const selectedIcon = picker.selected ? lib.CATEGORY_ICONS[picker.selected] : null;
      currentEl.classList.toggle('is-auto', !picker.selected);
      currentEl.title = picker.selected ? `当前图标：${selectedIcon?.label || picker.selected}` : '当前：自动匹配';
      currentEl.innerHTML = picker.selected
        ? `${lib.renderCategoryIconSvg(picker.selected, 'icon-picker-svg')}<span class="icon-picker-current-label">${escapeHtml(shortIconLabel(selectedIcon?.label || picker.selected))}</span>`
        : `${lib.renderCategoryIconSvg('tag', 'icon-picker-svg')}<span class="icon-picker-current-label">自动匹配</span>`;

      countEl.textContent = `共 ${keys.length} 个图标 · 全部内置离线，不联网`;
      container.querySelectorAll('.icon-picker-chip').forEach(chip => {
        chip.classList.toggle('is-active', chip.dataset.group === picker.group);
      });
    };

    container.__paint();

    // 打开时把当前已选图标滚到可见位置，避免用户以为没选中
    if (selected) {
      grid.querySelector('.icon-picker-item.is-selected')?.scrollIntoView({ block: 'nearest' });
    }

    if (container.dataset.pickerBound === 'true') return;
    container.dataset.pickerBound = 'true';

    container.addEventListener('click', event => {
      const chip = event.target.closest('.icon-picker-chip');
      if (chip) {
        container.__picker.group = chip.dataset.group || '';
        container.__paint();
        return;
      }
      const item = event.target.closest('.icon-picker-item');
      if (!item) return;
      const key = item.dataset.iconKey === 'auto' ? '' : item.dataset.iconKey;
      container.__picker.selected = key;
      const target = document.getElementById(container.dataset.target || inputId);
      if (target) target.value = key;
      container.__paint();
    });

    container.addEventListener('input', event => {
      if (!event.target.classList.contains('icon-picker-query')) return;
      container.__picker.query = event.target.value;
      container.__paint();
    });
  }

  // 供后台其它脚本（如新增书签时快速建分类）复用
  window.renderCategoryIconPicker = renderCategoryIconPicker;

  // ========== 初始化 ==========
  function init() {
    bindTreeEvents();
    bindForms();

    if (searchInput && searchInput.dataset.bound !== 'true') {
      searchInput.dataset.bound = 'true';
      searchInput.addEventListener('input', () => {
        state.query = searchInput.value;
        renderTree();
      });
    }

    const openAddRoot = () => openAddCategoryModal(0);
    [addRootBtn, addCategoryBtn].forEach(button => {
      if (!button || button.dataset.bound === 'true') return;
      button.dataset.bound = 'true';
      button.addEventListener('click', openAddRoot);
    });

    if (expandAllBtn) expandAllBtn.addEventListener('click', () => setAllExpanded(true));
    if (collapseAllBtn) collapseAllBtn.addEventListener('click', () => setAllExpanded(false));
  }

  init();
})();

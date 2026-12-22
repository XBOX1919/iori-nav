// public/js/admin-category-chips.js
// 分类选择器：用一排小标题块代替级联下拉框。点击即选中，分类多时默认折叠，可展开全部。
// 只负责把选中值写进配对的 hidden input，表单提交逻辑不用改。
(function () {
  const COLLAPSED_COUNT = 12;

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function flatten(categories) {
    const byId = new Map();
    (categories || []).forEach(category => byId.set(Number(category.id), category));

    return (categories || []).map(category => {
      const id = Number(category.id);
      const names = [];
      let cursor = byId.get(id);
      let guard = 0;

      // 拼出「父 / 子」路径，避免不同父分类下的同名子分类认错
      while (cursor && guard < 10) {
        names.unshift(cursor.catelog || cursor.name || `#${cursor.id}`);
        const parentId = Number(cursor.parent_id || 0);
        cursor = parentId ? byId.get(parentId) : null;
        guard += 1;
      }

      return {
        id,
        label: names.join(' / '),
        isPrivate: Number(category.is_private) === 1,
      };
    });
  }

  window.renderCategoryChips = function renderCategoryChips(wrapperId, hiddenId, categories, selectedId) {
    const wrapper = document.getElementById(wrapperId);
    const hidden = document.getElementById(hiddenId);
    if (!wrapper || !hidden) return;

    if (Array.isArray(categories) && categories.length > 0) {
      window.categoriesData = categories;
    }

    const source = Array.isArray(categories) && categories.length > 0
      ? categories
      : (Array.isArray(window.categoriesData) ? window.categoriesData : []);

    if (source.length === 0) {
      wrapper.innerHTML = '<span class="text-sm text-gray-400">正在加载分类…</span>';
      fetch('/api/categories?pageSize=9999', { credentials: 'same-origin' })
        .then(response => response.json())
        .then(data => {
          const list = Array.isArray(data?.data) ? data.data : [];
          if (list.length === 0) {
            wrapper.innerHTML = '<span class="text-sm text-amber-600">还没有分类，请先到「分类列表」创建一个</span>';
            return;
          }
          window.renderCategoryChips(wrapperId, hiddenId, list, selectedId);
        })
        .catch(() => {
          wrapper.innerHTML = '<span class="text-sm text-red-500">分类加载失败，请刷新页面重试</span>';
        });
      return;
    }

    const items = flatten(source);
    let expanded = items.length <= COLLAPSED_COUNT;
    let current = selectedId ?? (hidden.value || '');

    if (current) hidden.value = current;

    const render = () => {
      const visible = expanded ? items : items.slice(0, COLLAPSED_COUNT);
      const hiddenCount = items.length - visible.length;

      const chips = visible.map(item => {
        const active = String(item.id) === String(current ?? '');
        const cls = active
          ? 'px-3 py-1 rounded-full text-sm bg-primary-600 text-white border border-primary-600 shadow-sm'
          : 'px-3 py-1 rounded-full text-sm bg-white text-gray-700 border border-gray-300 hover:border-primary-400 hover:text-primary-600';
        const lock = item.isPrivate ? '<span class="ml-1 text-[10px] opacity-70">私</span>' : '';
        return `<button type="button" class="${cls}" data-cat="${item.id}" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}${lock}</button>`;
      }).join('');

      const toggle = hiddenCount > 0
        ? `<button type="button" class="px-3 py-1 rounded-full text-sm bg-gray-100 text-gray-600 border border-gray-200 hover:bg-gray-200" data-toggle="1">展开全部（${items.length}）</button>`
        : (items.length > COLLAPSED_COUNT
          ? '<button type="button" class="px-3 py-1 rounded-full text-sm bg-gray-100 text-gray-600 border border-gray-200 hover:bg-gray-200" data-toggle="1">收起</button>'
          : '');

      wrapper.innerHTML = `
        <div class="flex flex-wrap gap-2">${chips}${toggle}</div>
        ${current ? '' : '<p class="text-xs text-amber-600 mt-1">请选择一个分类</p>'}
      `;

      wrapper.querySelectorAll('button[data-cat]').forEach(button => {
        button.addEventListener('click', () => {
          current = button.dataset.cat;
          hidden.value = current;
          hidden.dispatchEvent(new Event('change', { bubbles: true }));
          render();
        });
      });

      const toggleButton = wrapper.querySelector('button[data-toggle]');
      if (toggleButton) {
        toggleButton.addEventListener('click', () => {
          expanded = !expanded;
          render();
        });
      }
    };

    render();
  };
})();

// public/js/admin-category-chips.js
// 分类选择器：一排带底色的小标题块，替代原来的级联下拉框。
// 支持多选：第一个选中的是「主分类」写进 catelog_id（排序/导入导出靠它），
// 全部选中项写进配对的 ids 隐藏域（catelog_ids），后端按数组落关联表。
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

  /**
   * @param {string} wrapperId 容器元素 id
   * @param {string} hiddenId 主分类隐藏域 id（存单个 id）
   * @param {Array} categories 分类列表
   * @param {number|number[]|null} selected 已选分类
   * @param {{multi?: boolean, idsInputId?: string, max?: number}} options
   */
  window.renderCategoryChips = function renderCategoryChips(wrapperId, hiddenId, categories, selected, options = {}) {
    const wrapper = document.getElementById(wrapperId);
    const hidden = document.getElementById(hiddenId);
    if (!wrapper || !hidden) return;

    const multi = options.multi !== false;
    const max = Number(options.max) || 8;
    const idsInput = options.idsInputId ? document.getElementById(options.idsInputId) : null;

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
          window.renderCategoryChips(wrapperId, hiddenId, list, selected, options);
        })
        .catch(() => {
          wrapper.innerHTML = '<span class="text-sm text-red-500">分类加载失败，请刷新页面重试</span>';
        });
      return;
    }

    const items = flatten(source);
    const initial = Array.isArray(selected) ? selected : (selected ? [selected] : []);
    let chosen = initial
      .map(Number)
      .filter(id => items.some(item => item.id === id));

    if (chosen.length === 0 && hidden.value) {
      const fallback = Number(hidden.value);
      if (items.some(item => item.id === fallback)) chosen = [fallback];
    }

    let expanded = items.length <= COLLAPSED_COUNT;

    const sync = () => {
      hidden.value = chosen.length > 0 ? String(chosen[0]) : '';
      if (idsInput) idsInput.value = chosen.join(',');
      hidden.dispatchEvent(new Event('change', { bubbles: true }));
    };

    sync();

    const render = () => {
      const visible = expanded ? items : items.slice(0, COLLAPSED_COUNT);
      const hiddenCount = items.length - visible.length;

      const chips = visible.map(item => {
        const index = chosen.indexOf(item.id);
        const active = index >= 0;
        // 未选中给浅灰底（白弹窗里有明确边界、好点），选中换成实心主色底。
        const base = 'inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border transition-colors cursor-pointer';
        const cls = active
          ? `${base} bg-primary-600 text-white border-primary-600 shadow-sm font-medium`
          : `${base} bg-gray-100 text-gray-700 border-gray-200 hover:bg-gray-200 hover:border-gray-300`;
        const lock = item.isPrivate
          ? `<span class="text-[10px] ${active ? 'text-amber-200' : 'text-amber-600'}">私</span>`
          : '';

        // 已选中的非主分类给一个星标，点它把这个分类提到第一位（即设为主分类）
        // 用 span 而不是 button：button 不能嵌套 button，会破坏点击命中
        const star = active && index > 0
          ? `<span class="ml-0.5 text-[10px] ${active ? 'text-white/80 hover:text-white' : 'text-primary-500'} hover:text-white cursor-pointer" data-primary="${item.id}" title="设为主分类">★</span>`
          : '';
        const primaryBadge = active && index === 0 ? '<span class="text-[10px] text-white/80">主</span>' : '';

        return `<button type="button" class="${cls}" data-cat="${item.id}" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}${lock}${primaryBadge}${star}</button>`;
      }).join('');

      const toggle = hiddenCount > 0
        ? `<button type="button" class="px-2.5 py-1 rounded text-xs bg-gray-50 text-gray-500 border border-dashed border-gray-300 hover:border-primary-400 hover:text-primary-600" data-toggle="1">展开全部（${items.length}）</button>`
        : (items.length > COLLAPSED_COUNT
          ? '<button type="button" class="px-2.5 py-1 rounded text-xs bg-gray-50 text-gray-500 border border-dashed border-gray-300 hover:border-primary-400 hover:text-primary-600" data-toggle="1">收起</button>'
          : '');

      wrapper.innerHTML = `
        <div class="flex flex-wrap items-center gap-1.5">${chips}${toggle}</div>
        <p class="text-xs ${chosen.length === 0 ? 'text-amber-600' : 'text-gray-400'} mt-1.5">
          ${chosen.length === 0
            ? '至少选择一个分类'
            : (multi ? `已选 ${chosen.length} 个分类，第一个为主分类（点 ★ 可改）` : '')}
        </p>
      `;

      wrapper.querySelectorAll('button[data-cat]').forEach(button => {
        button.addEventListener('click', event => {
          // 点星标只改主分类，不触发选中切换
          if (event.target.dataset && event.target.dataset.primary) return;

          const id = Number(button.dataset.cat);
          const index = chosen.indexOf(id);

          if (index >= 0) {
            if (chosen.length === 1) {
              render();
              return; // 至少留一个分类
            }
            chosen.splice(index, 1);
          } else {
            if (chosen.length >= max) {
              window.showMessage?.(`最多选择 ${max} 个分类`, 'error');
              return;
            }
            chosen.push(id);
          }

          sync();
          render();
        });
      });

      wrapper.querySelectorAll('span[data-primary]').forEach(star => {
        star.addEventListener('click', event => {
          event.stopPropagation();
          const id = Number(star.dataset.primary);
          chosen = [id, ...chosen.filter(item => item !== id)];
          sync();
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

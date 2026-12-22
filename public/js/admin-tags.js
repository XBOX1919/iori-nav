// public/js/admin-tags.js
// 后台「标签 · 体检」面板：标签总览 + 死链体检（国外视角由 Worker 探测，国内视角由本机浏览器探测）。
// 纯原生实现，不依赖框架；所有用户数据一律走 textContent / 转义后插入。
(function () {
  const LEVELS = {
    ok: { label: '正常', cls: 'bg-green-100 text-green-700' },
    blocked: { label: '拒绝访问', cls: 'bg-amber-100 text-amber-700' },
    error: { label: '可疑', cls: 'bg-orange-100 text-orange-700' },
    timeout: { label: '超时', cls: 'bg-orange-100 text-orange-700' },
    dead: { label: '死链', cls: 'bg-red-100 text-red-700' },
    fail: { label: '国内不通', cls: 'bg-red-100 text-red-700' },
    unknown: { label: '未体检', cls: 'bg-gray-100 text-gray-500' },
  };

  const FILTERS = [
    { key: 'all', label: '全部' },
    { key: 'dead', label: '死链' },
    { key: 'suspect', label: '可疑 / 超时' },
    { key: 'blocked', label: '拒绝访问' },
    { key: 'ok', label: '正常' },
  ];

  const state = {
    loaded: false,
    loading: false,
    running: false,
    rows: [],
    tags: [],
    categories: [],
    selected: new Set(),
    filter: 'all',
    tagFilter: '',
  };

  const el = {};

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function api(url, options = {}) {
    const init = { credentials: 'same-origin', ...options };
    if (init.body && typeof init.body !== 'string') {
      init.headers = { 'content-type': 'application/json', ...(init.headers || {}) };
      init.body = JSON.stringify(init.body);
    }

    const response = await fetch(url, init);
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }

    if (!response.ok) {
      throw new Error(data?.message || data?.error || `请求失败（HTTP ${response.status}）`);
    }
    return data;
  }

  function notify(message, type = 'info') {
    if (!el.toast) return;
    const color = type === 'error' ? 'bg-red-600' : type === 'success' ? 'bg-green-600' : 'bg-gray-800';
    const node = document.createElement('div');
    node.className = `px-4 py-2 rounded shadow text-white text-sm ${color}`;
    node.style.cssText = 'pointer-events:auto;';
    node.textContent = message;
    el.toast.appendChild(node);
    setTimeout(() => node.remove(), 4000);
  }

  function levelBadge(level) {
    const meta = LEVELS[level] || LEVELS.unknown;
    return `<span class="inline-block px-2 py-0.5 rounded text-xs ${meta.cls}">${esc(meta.label)}</span>`;
  }

  // ---------- 布局 ----------

  function renderShell() {
    el.root.innerHTML = `
      <div class="mb-6 card-like p-4 bg-white rounded-lg border border-gray-200">
        <div class="flex items-center justify-between flex-wrap gap-3 mb-3">
          <div>
            <h3 class="font-semibold text-gray-800">标签总览</h3>
            <p class="text-xs text-gray-500 mt-1">点击标签可把它填进下面的批量加标签输入框</p>
          </div>
          <div class="flex items-center gap-2">
            <input id="tag-create-input" class="px-3 py-1.5 border border-gray-300 rounded text-sm" placeholder="新标签名，回车创建" />
            <span id="tag-create-hint" class="text-xs text-gray-400"></span>
          </div>
        </div>
        <div id="tag-cloud" class="flex flex-wrap gap-2"></div>
      </div>

      <div class="mb-4 card-like p-4 bg-white rounded-lg border border-gray-200">
        <div class="flex items-center justify-between flex-wrap gap-3">
          <div class="flex items-center gap-3 flex-wrap">
            <button id="health-run" class="px-4 py-2 bg-primary-600 text-white rounded hover:bg-primary-700 text-sm">开始体检（国外）</button>
            <button id="health-run-both" class="px-4 py-2 bg-white border border-gray-300 rounded hover:bg-gray-50 text-sm">国外 + 国内一起体检</button>
            <label class="text-sm text-gray-600 flex items-center gap-1">
              <input id="health-autotag" type="checkbox" checked /> 自动给死链打「死链」标签
            </label>
          </div>
          <span id="health-progress" class="text-xs text-gray-500"></span>
        </div>
        <p class="text-xs text-gray-400 mt-2">
          国外视角由 Cloudflare 节点发起；国内视角用你当前浏览器探测，只能判断「连不连得上」，拿不到状态码。
          页面是 https 时探测 http 站点会被浏览器判为混合内容而直接失败，属于预期结果。
        </p>
      </div>

      <div class="mb-3 flex items-center gap-2 flex-wrap" id="health-filters"></div>
      <div id="tag-filter-hint" class="mb-2"></div>

      <div class="card-like bg-white rounded-lg border border-gray-200 overflow-hidden">
        <div id="health-bulk" class="px-4 py-2 border-b border-gray-100 bg-gray-50 text-sm text-gray-600 flex items-center gap-2 flex-wrap">
          <span id="health-selected-count">已选 0 条</span>
        </div>
        <div class="overflow-auto max-h-[60vh]">
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-gray-600 sticky top-0">
              <tr>
                <th class="w-10 px-3 py-2 text-left"><input id="health-select-all" type="checkbox" /></th>
                <th class="px-3 py-2 text-left">名称</th>
                <th class="px-3 py-2 text-left">地址</th>
                <th class="px-3 py-2 text-left">国外</th>
                <th class="px-3 py-2 text-left">国内</th>
                <th class="px-3 py-2 text-left">体检时间</th>
              </tr>
            </thead>
            <tbody id="health-rows">
              <tr><td colspan="6" class="px-3 py-6 text-center text-gray-400">点上面的「开始体检」生成结果</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div id="admin-tags-toast" class="fixed bottom-6 right-6 z-50 flex flex-col gap-2" style="pointer-events:none;"></div>
    `;

    el.cloud = el.root.querySelector('#tag-cloud');
    el.rows = el.root.querySelector('#health-rows');
    el.filters = el.root.querySelector('#health-filters');
    el.tagHint = el.root.querySelector('#tag-filter-hint');
    el.bulk = el.root.querySelector('#health-bulk');
    el.selectedCount = el.root.querySelector('#health-selected-count');
    el.progress = el.root.querySelector('#health-progress');
    el.toast = el.root.querySelector('#admin-tags-toast');
    el.createInput = el.root.querySelector('#tag-create-input');
    el.createHint = el.root.querySelector('#tag-create-hint');

    el.root.querySelector('#health-run').addEventListener('click', () => runCheck(false));
    el.root.querySelector('#health-run-both').addEventListener('click', () => runCheck(true));
    el.root.querySelector('#health-select-all').addEventListener('change', event => {
      const checked = event.target.checked;
      state.selected.clear();
      if (checked) state.visibleRows().forEach(row => state.selected.add(Number(row.id)));
      renderRows();
      renderBulkBar();
    });

    el.createInput.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      createTag(el.createInput.value.trim());
    });

    renderFilters();
  }

  function renderFilters() {
    el.filters.innerHTML = FILTERS.map(item => {
      const active = state.filter === item.key;
      const cls = active
        ? 'px-3 py-1 rounded-full bg-primary-600 text-white text-sm'
        : 'px-3 py-1 rounded-full bg-white border border-gray-300 text-gray-600 text-sm hover:bg-gray-50';
      return `<button data-filter="${item.key}" class="${cls}">${esc(item.label)}</button>`;
    }).join('');

    el.filters.querySelectorAll('button[data-filter]').forEach(button => {
      button.addEventListener('click', () => {
        state.filter = button.dataset.filter;
        renderFilters();
        renderRows();
      });
    });
  }

  state.visibleRows = function visibleRows() {
    return state.rows.filter(row => {
      const level = row.level || 'unknown';
      switch (state.filter) {
        case 'dead': return level === 'dead' || level === 'fail';
        case 'suspect': return level === 'error' || level === 'timeout';
        case 'blocked': return level === 'blocked';
        case 'ok': return level === 'ok';
        default: return true;
      }
    });
  };

  // ---------- 标签 ----------

  function renderTagCloud() {
    if (!el.cloud) return;
    if (state.tags.length === 0) {
      el.cloud.innerHTML = '<span class="text-sm text-gray-400">还没有任何标签</span>';
      return;
    }

    el.cloud.innerHTML = state.tags.map(item => {
      const active = state.tagFilter && state.tagFilter.toLowerCase() === String(item.tag).toLowerCase();
      const chipCls = active
        ? 'px-3 py-1 rounded-full bg-primary-600 text-white text-sm'
        : 'px-3 py-1 rounded-full bg-primary-50 text-primary-700 text-sm';
      const countCls = active ? 'text-primary-100 text-xs' : 'text-primary-400 text-xs';
      return `
      <span class="inline-flex items-center gap-1 ${chipCls}">
        <button data-tag="${esc(item.tag)}" class="hover:underline">${esc(item.tag)}</button>
        <span class="${countCls}">${Number(item.count)}</span>
        <button data-remove="${esc(item.tag)}" class="opacity-60 hover:opacity-100 hover:text-red-600 ml-1" title="从所有书签上删除这个标签">×</button>
      </span>`;
    }).join('');

    el.cloud.querySelectorAll('button[data-tag]').forEach(button => {
      button.addEventListener('click', () => {
        // 点标签 = 只看带这个标签的书签，避免「点一下就批量加标」这种容易误操作的行为
        const tag = button.dataset.tag;
        state.tagFilter = state.tagFilter === tag ? '' : tag;
        state.selected.clear();
        renderTagCloud();
        renderTagFilterHint();
        loadRows();
      });
    });

    el.cloud.querySelectorAll('button[data-remove]').forEach(button => {
      button.addEventListener('click', async () => {
        const tag = button.dataset.remove;
        if (!window.confirm(`确定从所有书签上删除标签「${tag}」？`)) return;
        try {
          const result = await api(`/api/tags?tag=${encodeURIComponent(tag)}`, { method: 'DELETE' });
          notify(result?.message || '标签已删除', 'success');
          await loadTags();
        } catch (error) {
          notify(error.message, 'error');
        }
      });
    });
  }

  function renderTagFilterHint() {
    if (!el.tagHint) return;
    if (!state.tagFilter) {
      el.tagHint.innerHTML = '';
      return;
    }

    el.tagHint.innerHTML = `
      <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-50 text-primary-700 text-sm">
        只看标签：<b>${esc(state.tagFilter)}</b>
        <button id="tag-filter-clear" class="opacity-60 hover:opacity-100 hover:text-red-600">×</button>
      </div>`;

    el.tagHint.querySelector('#tag-filter-clear').addEventListener('click', () => {
      state.tagFilter = '';
      renderTagFilterHint();
      renderTagCloud();
      loadRows();
    });
  }

  async function createTag(name) {
    if (!name) return;
    if (state.selected.size === 0) {
      notify('请先在下方列表勾选要加标签的书签', 'error');
      return;
    }
    await applyTagToSelection('add_tag', name);
    if (el.createInput) el.createInput.value = '';
  }

  // ---------- 数据加载 ----------

  async function loadTags() {
    try {
      const result = await api('/api/tags');
      state.tags = Array.isArray(result?.data) ? result.data : [];
      renderTagCloud();
    } catch (error) {
      notify(`标签加载失败：${error.message}`, 'error');
    }
  }

  async function loadCategories() {
    try {
      const result = await api('/api/categories');
      const list = Array.isArray(result?.data) ? result.data : Array.isArray(result) ? result : [];
      state.categories = list;
    } catch {
      state.categories = [];
    }
  }

  async function loadRows() {
    el.rows.innerHTML = '<tr><td colspan="6" class="px-3 py-6 text-center text-gray-400">加载中…</td></tr>';

    const tagQuery = state.tagFilter ? `&tag=${encodeURIComponent(state.tagFilter)}` : '';

    const [serverRes, browserRes] = await Promise.all([
      api(`/api/health?scope=server&limit=500${tagQuery}`).catch(() => null),
      api(`/api/health?scope=browser&limit=500${tagQuery}`).catch(() => null),
    ]);

    const browserMap = new Map();
    (browserRes?.data?.results || []).forEach(row => browserMap.set(Number(row.id), row));

    state.rows = (serverRes?.data?.results || []).map(row => ({
      ...row,
      id: Number(row.id),
      domestic: browserMap.get(Number(row.id)) || null,
    }));

    state.selected.clear();
    renderRows();
    renderBulkBar();
  }

  function renderRows() {
    if (!el.rows) return;
    const selectAll = el.root.querySelector('#health-select-all');
    if (selectAll) selectAll.checked = false;
    const rows = state.visibleRows();

    if (rows.length === 0) {
      el.rows.innerHTML = '<tr><td colspan="6" class="px-3 py-6 text-center text-gray-400">没有符合筛选条件的记录</td></tr>';
      return;
    }

    el.rows.innerHTML = rows.map(row => {
      const domestic = row.domestic;
      const domesticBadge = domestic ? levelBadge(domestic.level) : '<span class="text-xs text-gray-400">未体检</span>';
      const checked = state.selected.has(row.id) ? 'checked' : '';
      const time = row.checked_at ? String(row.checked_at).replace('T', ' ').slice(0, 16) : '';
      const statusText = row.status ? `HTTP ${row.status}` : (row.error || '');

      return `
        <tr class="border-t border-gray-100 hover:bg-gray-50">
          <td class="px-3 py-2"><input type="checkbox" data-id="${row.id}" ${checked} /></td>
          <td class="px-3 py-2 max-w-[16rem]">
            <div class="truncate" title="${esc(row.name || '')}">${esc(row.name || '(已删除)')}</div>
            ${(row.tags && row.tags.length)
              ? `<div class="flex flex-wrap gap-1 mt-1">${row.tags.map(tag => `<span class="px-1.5 py-0.5 rounded text-[11px] bg-primary-50 text-primary-600 border border-primary-100">${esc(tag)}</span>`).join('')}</div>`
              : ''}
          </td>
          <td class="px-3 py-2 max-w-[18rem] truncate">
            <a href="${esc(row.url || '#')}" target="_blank" rel="noopener noreferrer" class="text-primary-600 hover:underline" title="${esc(row.url || '')}">${esc(row.url || '')}</a>
          </td>
          <td class="px-3 py-2 whitespace-nowrap">${levelBadge(row.level)} <span class="text-xs text-gray-400">${esc(statusText)}</span></td>
          <td class="px-3 py-2 whitespace-nowrap">${domesticBadge}</td>
          <td class="px-3 py-2 whitespace-nowrap text-xs text-gray-400">${esc(time)}</td>
        </tr>`;
    }).join('');

    el.rows.querySelectorAll('input[type="checkbox"][data-id]').forEach(box => {
      box.addEventListener('change', () => {
        const id = Number(box.dataset.id);
        if (box.checked) state.selected.add(id); else state.selected.delete(id);
        renderBulkBar();
      });
    });
  }

  function renderBulkBar() {
    const count = state.selected.size;
    el.selectedCount.textContent = `已选 ${count} 条`;

    el.bulk.querySelectorAll('button[data-bulk]').forEach(button => button.remove());

    if (count === 0) return;

    const buttons = [
      { action: 'delete', label: '删除', cls: 'bg-red-600 text-white hover:bg-red-700' },
      { action: 'add_tag', label: '加标签', cls: 'bg-primary-600 text-white hover:bg-primary-700' },
      { action: 'remove_tag', label: '去标签', cls: 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50' },
      { action: 'move', label: '移动到分类', cls: 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50' },
      { action: 'ignore', label: '忽略体检', cls: 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-50' },
    ];

    buttons.forEach(item => {
      const button = document.createElement('button');
      button.dataset.bulk = item.action;
      button.className = `px-3 py-1 rounded text-xs ${item.cls}`;
      button.textContent = item.label;
      button.addEventListener('click', () => handleBulk(item.action));
      el.bulk.appendChild(button);
    });

    const clearButton = document.createElement('button');
    clearButton.dataset.bulk = 'clear';
    clearButton.className = 'px-3 py-1 rounded text-xs text-gray-500 hover:text-gray-700 hover:bg-gray-100';
    clearButton.textContent = '取消选择';
    clearButton.addEventListener('click', () => {
      state.selected.clear();
      renderRows();
      renderBulkBar();
    });
    el.bulk.appendChild(clearButton);
  }

  // ---------- 批量/单条处置 ----------

  async function runBatch(action, ids, payload) {
    const result = await api('/api/config/batch', { method: 'POST', body: { action, ids, payload } });
    return result;
  }

  async function applyTagToSelection(action, tag) {
    const ids = [...state.selected];
    const verb = action === 'add_tag' ? '添加' : '移除';

    if (ids.length === 0) {
      notify('请先勾选书签', 'error');
      return;
    }
    if (!tag) {
      notify('标签不能为空', 'error');
      return;
    }

    // 批量操作前把范围说清楚，避免「只改一个却影响一片」
    if (!window.confirm(`即将给 ${ids.length} 条书签${verb}标签「${tag}」，确认？`)) return;

    try {
      await runBatch(action, ids, { tag });
      notify(`已为 ${ids.length} 条书签${verb}标签「${tag}」`, 'success');
      state.selected.clear();
      await Promise.all([loadTags(), loadRows()]);
    } catch (error) {
      notify(error.message, 'error');
    }
  }

  async function handleBulk(action) {
    const ids = [...state.selected];
    if (ids.length === 0) return;

    if (action === 'ignore') {
      try {
        await runBatch('add_tag', ids, { tag: '忽略体检' });
        await runBatch('remove_tag', ids, { tag: '死链' });
        notify(`已把 ${ids.length} 条设为忽略体检，并摘掉死链标签`, 'success');
        await Promise.all([loadTags(), loadRows()]);
      } catch (error) {
        notify(error.message, 'error');
      }
      return;
    }

    if (action === 'delete') {
      if (!window.confirm(`确定删除选中的 ${ids.length} 条书签？此操作不可撤销。`)) return;
      try {
        await runBatch('delete', ids, {});
        notify(`已删除 ${ids.length} 条书签`, 'success');
        await Promise.all([loadTags(), loadRows()]);
      } catch (error) {
        notify(error.message, 'error');
      }
      return;
    }

    if (action === 'add_tag' || action === 'remove_tag') {
      const tag = window.prompt(action === 'add_tag' ? '要添加的标签名：' : '要移除的标签名：');
      if (tag === null) return;
      await applyTagToSelection(action, tag.trim());
      return;
    }

    if (action === 'move') {
      if (state.categories.length === 0) await loadCategories();
      if (state.categories.length === 0) {
        notify('没有可用分类，或分类接口读取失败', 'error');
        return;
      }

      const options = state.categories
        .map(category => `${category.id}: ${category.catelog || category.name || ''}`)
        .join('\n');
      const input = window.prompt(`输入目标分类 ID：\n${options}`);
      if (input === null) return;

      const categoryId = Number(input.trim());
      if (!Number.isFinite(categoryId)) {
        notify('分类 ID 无效', 'error');
        return;
      }

      try {
        await runBatch('update_category', ids, { categoryId });
        notify(`已把 ${ids.length} 条书签移动到分类 #${categoryId}`, 'success');
        await loadRows();
      } catch (error) {
        notify(error.message, 'error');
      }
    }
  }

  // ---------- 体检 ----------

  function probeDomestic(url) {
    const started = performance.now();
    return new Promise(resolve => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);

      fetch(url, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: controller.signal })
        .then(() => {
          clearTimeout(timer);
          resolve({ reachable: true, ms: Math.round(performance.now() - started) });
        })
        .catch(() => {
          clearTimeout(timer);
          resolve({ reachable: false, ms: Math.round(performance.now() - started) });
        });
    });
  }

  async function probeDomesticBatch(rows) {
    const results = [];
    const concurrency = 6;
    let cursor = 0;

    const worker = async () => {
      while (cursor < rows.length) {
        const index = cursor;
        cursor += 1;
        const row = rows[index];
        if (!row?.url) {
          results.push({ id: row?.id, reachable: false, ms: 0 });
          continue;
        }
        const probe = await probeDomestic(row.url);
        results.push({ id: row.id, reachable: probe.reachable, ms: probe.ms });
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));

    for (let i = 0; i < results.length; i += 100) {
      const chunk = results.slice(i, i + 100);
      try {
        await api('/api/health/browser', { method: 'POST', body: { results: chunk } });
      } catch (error) {
        notify(`国内视角结果回写失败：${error.message}`, 'error');
      }
    }
  }

  async function runCheck(withDomestic) {
    if (state.running) return;
    state.running = true;

    const autoTagInput = el.root.querySelector('#health-autotag');
    const autoTag = autoTagInput ? autoTagInput.checked : true;

    let afterId = 0;
    let total = 0;
    let dead = 0;
    let loopGuard = 0;

    try {
      while (loopGuard < 200) {
        loopGuard += 1;
        el.progress.textContent = `体检中…已检查 ${total} 条`;

        const result = await api('/api/health/check', {
          method: 'POST',
          body: { afterId, limit: 20, autoTag },
        });

        const data = result?.data || {};
        total += Number(data.checked) || 0;
        dead += Number(data.summary?.dead) || 0;

        if (withDomestic && Array.isArray(data.results) && data.results.length > 0) {
          el.progress.textContent = `国内视角探测中…已完成 ${total} 条`;
          await probeDomesticBatch(data.results);
        }

        if (!data.nextAfterId) break;
        afterId = data.nextAfterId;
      }

      el.progress.textContent = `完成：共 ${total} 条，确认死链 ${dead} 条`;
      notify(`体检完成，共 ${total} 条${autoTag ? '，死链已自动打标' : ''}`, 'success');
      await Promise.all([loadTags(), loadRows()]);
    } catch (error) {
      el.progress.textContent = '体检中断';
      notify(error.message, 'error');
    } finally {
      state.running = false;
    }
  }

  // ---------- 入口 ----------

  async function load(force = false) {
    if (state.loading) return;
    if (state.loaded && !force) return;

    state.loading = true;
    try {
      if (!el.root) el.root = document.getElementById('tagsPanelRoot');
      if (!el.root) return;

      renderShell();
      await Promise.all([loadTags(), loadCategories()]);
      renderTagFilterHint();
      await loadRows();
      state.loaded = true;
    } finally {
      state.loading = false;
    }
  }

  window.AdminTags = { load, refresh: () => load(true) };
})();

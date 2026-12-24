(function () {
  let pendingInitialized = false;

  function reportLoadError(error) {
    console.error('[AdminTabs] 模块加载失败:', error);
    if (typeof window.showMessage === 'function') {
      window.showMessage('功能模块加载失败，请刷新页面后重试', 'error');
    }
  }

  // 各页签的脚本按需加载（见 admin-lazy.js 与 public/admin/index.html 里的 data-lazy-bundle）。
  // 分类/待审核/图谱/体检的脚本不在首屏加载，切到对应页签时才拉取并执行各自的初始化。
  async function activateTabContent(tab) {
    if (tab === 'categories') {
      await window.AdminLazy?.ensure?.('categories');
      window.fetchCategories?.();
    } else if (tab === 'pending') {
      await window.AdminLazy?.ensure?.('pending');
      if (!pendingInitialized) {
        pendingInitialized = true;
        window.AdminPending?.init?.();
      }
      window.fetchPendingConfigs?.();
    } else if (tab === 'graph') {
      await window.AdminLazy?.ensure?.('graph');
      window.AdminGraph?.load?.(true);
    } else if (tab === 'health') {
      await window.AdminLazy?.ensure?.('health');
      window.AdminHealth?.load?.();
    }
  }

  function bindTabSwitching() {
    const tabButtons = document.querySelectorAll('.tab-button');
    const tabContents = document.querySelectorAll('.tab-content');

    tabButtons.forEach(button => {
      button.addEventListener('click', () => {
        const tab = button.dataset.tab;
        tabButtons.forEach(b => b.classList.remove('active'));
        button.classList.add('active');

        tabContents.forEach(content => {
          content.classList.remove('active');
          if (content.id === tab) {
            content.classList.add('active');
          }
        });

        activateTabContent(tab).catch(reportLoadError);
      });
    });
  }

  function syncPendingTabVisibility() {
    fetch('/api/public-config')
      .then(res => res.json())
      .then(data => {
        if (data && !data.submissionEnabled) {
          const pendingTabBtn = document.querySelector('.tab-button[data-tab="pending"]');
          if (pendingTabBtn) {
            pendingTabBtn.style.display = 'none';
          }
        }
      })
      .catch(err => console.error('Failed to fetch public config:', err));
  }

  function init() {
    bindTabSwitching();
    syncPendingTabVisibility();
  }

  window.AdminTabs = {
    init,
  };
})();
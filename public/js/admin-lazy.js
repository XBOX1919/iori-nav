// public/js/admin-lazy.js
// 后台按需加载器。
//
// 后台的很多脚本只在打开某个弹窗 / 页签时才用得到（设置弹窗整套、关系图谱、链接体检、
// 分类管理、批量管理、导入导出）。它们在 public/admin/index.html 里以
// `<script type="text/plain" data-lazy-bundle="..." data-src="/js/xxx.js?v=hash">` 的形式保留，
// 浏览器不会执行，但仍能被 scripts/update-versions.js 扫到并维护 ?v=hash。
// 真正需要时由本文件按 DOM 顺序插入 <script> 逐个加载，保证模块依赖顺序与原来一致。
(function () {
  const loaded = {};
  const loading = {};

  function getTags(bundle) {
    return Array.from(document.querySelectorAll(`script[data-lazy-bundle="${bundle}"]`))
      .filter(tag => tag.dataset.src && tag.dataset.loaded !== 'true');
  }

  /**
   * 加载一个按需 bundle（幂等）：已加载直接返回，加载中复用同一个 Promise。
   * 同一 bundle 的脚本一次性插入（并行下载），都设置 async=false，
   * 浏览器会按插入顺序执行，既保持模块依赖顺序又只需一个 RTT 级别的等待。
   * 失败后清掉进行中的记录并允许下次点击只重试未成功的那部分。
   */
  function ensure(bundle) {
    if (loaded[bundle]) return Promise.resolve();
    if (loading[bundle]) return loading[bundle];

    const tags = getTags(bundle);
    if (tags.length === 0) {
      loaded[bundle] = true;
      return Promise.resolve();
    }

    loading[bundle] = new Promise((resolve, reject) => {
      let pending = tags.length;
      let failed = false;

      tags.forEach(tag => {
        const script = document.createElement('script');
        script.src = tag.dataset.src;
        script.async = false; // 动态插入的同批脚本按插入顺序执行，保证模块依赖顺序
        script.onload = () => {
          tag.dataset.loaded = 'true';
          pending -= 1;
          if (pending === 0 && !failed) resolve();
        };
        script.onerror = () => {
          if (failed) return;
          failed = true;
          script.remove();
          reject(new Error(`脚本加载失败: ${tag.dataset.src}`));
        };
        document.body.appendChild(script);
      });
    })
      .then(() => {
        loaded[bundle] = true;
      })
      .catch(error => {
        delete loading[bundle];
        throw error;
      });
    return loading[bundle];
  }

  function reportError(error) {
    console.error('[AdminLazy] 模块加载失败:', error);
    if (typeof window.showMessage === 'function') {
      window.showMessage('功能模块加载失败，请刷新页面后重试', 'error');
    }
  }

  /**
   * 点击触发型 bundle：首次点击先在捕获阶段拦下，等脚本加载完再自动重放一次点击。
   * 这样管理员只需要点一次，模块内部仍保持「加载即绑定事件」的写法不变。
   */
  function bindClickBundle(bundle, selector) {
    let replaying = false;
    document.addEventListener('click', event => {
      if (loaded[bundle] || replaying) return;
      const target = event.target instanceof Element ? event.target.closest(selector) : null;
      if (!target) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      ensure(bundle)
        .then(() => {
          replaying = true;
          try {
            target.click();
          } finally {
            replaying = false;
          }
        })
        .catch(reportError);
    }, true);
  }

  window.AdminLazy = { ensure };

  // 设置弹窗（首页按钮）与书签页的两个弹窗入口（批量管理 / 导入导出）
  bindClickBundle('settings', '#settingsBtn');
  bindClickBundle('batch', '#batchBtn');
  bindClickBundle('importexport', '#importBtn, #exportBtn');
})();
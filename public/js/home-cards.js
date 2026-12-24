(function () {
  const Home = window.IoriHome = window.IoriHome || {};

  // 首页是「按分类分组的白色区块」：外层 #sitesGrid 只做纵向排列，
  // 每个分类一块 .home-group，块内 .sites-grid 才是卡片网格。
  Home.createCardController = function () {
    const sectionsRoot = document.getElementById('sitesGrid');
    const initialCards = document.querySelectorAll('.site-card.card-anim-enter');
    const defaultCardConfig = {
      hideDesc: false,
      hideLinks: false,
      hideCategory: false,
      hideCopyText: false,
      enableFrostedGlass: false,
      cardStyle: 'style1',
      isCompactStyle: false,
      cardAnimation: 'radial',
      gridCols: '4',
      aboveFoldImageCount: 8,
      baseCardClass: 'site-card group h-full flex flex-col bg-white border border-primary-100/60 shadow-sm overflow-hidden dark:bg-gray-800 dark:border-gray-700',
      frostedClass: '',
      cardStyleClass: '',
      titleClass: 'site-title text-base font-medium text-gray-900 dark:text-gray-100 truncate transition-all duration-300 origin-left',
      descClass: 'mt-2 text-sm text-gray-600 dark:text-gray-400 leading-relaxed line-clamp-2',
      categoryClass: 'site-category inline-flex items-center px-2 py-0.5 mt-1 rounded-full text-xs font-medium bg-secondary-100 text-primary-700 dark:bg-secondary-800 dark:text-primary-300',
      linkRowClass: 'mt-3 flex items-center justify-between',
      urlTextClass: 'text-xs text-primary-600 dark:text-primary-400 truncate flex-1 min-w-0 mr-2',
      copyButtonBaseClass: 'copy-btn relative flex items-center px-2 py-1 rounded-full text-xs font-medium transition-colors',
      copyButtonEnabledClass: 'bg-accent-100 text-accent-700 hover:bg-accent-200 dark:bg-accent-900/30 dark:text-accent-300 dark:hover:bg-accent-900/50',
      copyButtonDisabledClass: 'bg-gray-200 text-gray-400 cursor-not-allowed dark:bg-gray-700 dark:text-gray-500',
      logoClass: 'w-10 h-10 rounded-lg object-cover bg-gray-100 dark:bg-gray-700',
      siteIconClass: 'site-icon flex-shrink-0 mr-4 transition-all duration-300',
    };
    const cardConfigSets = window.IORI_CARD_CONFIGS || {};
    const cardAnimationTypes = ['slideUp', 'radial', 'fadeIn', 'slideLeft', 'slideRight', 'convergeIn', 'flipIn'];
    const cardAnimationClasses = cardAnimationTypes.map(type => `card-anim-${type}`);
    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const mobileCardQuery = window.matchMedia?.('(max-width: 767px)');
    let activeCardDevice = '';
    let cardConfig = getActiveCardConfig();
    let activeRenderedCatalogId = window.IORI_LAYOUT_CONFIG?.ssrCatalogId && window.IORI_LAYOUT_CONFIG.ssrCatalogId !== 'all'
      ? String(window.IORI_LAYOUT_CONFIG.ssrCatalogId)
      : null;

    function getCardDevice() {
      return mobileCardQuery?.matches ? 'mobile' : 'desktop';
    }

    function getActiveCardConfig() {
      const device = getCardDevice();
      activeCardDevice = device;
      return cardConfigSets[device] || cardConfigSets.desktop || defaultCardConfig;
    }

    function getGroupDefs() {
      return Array.isArray(window.IORI_GROUPS) && window.IORI_GROUPS.length > 0 ? window.IORI_GROUPS : null;
    }

    function getSitesForCatalog(catalogId) {
      const allSites = window.IORI_SITES || [];
      if (!catalogId) return allSites;
      const targetId = String(catalogId);
      const parents = getParentMap();
      // 与 SSR 的 collectCategoryAndDescendantIds 保持一致：选中父分类时把子孙分类的书签
      // 一起带上。否则「父分类下只有子分类书签」时，客户端筛选只匹配精确 id，会误报空状态；
      // 父分类自己的块头也会丢掉子分类标签。
      return allSites.filter(site => {
        const ids = Array.isArray(site.categoryIds) && site.categoryIds.length > 0
          ? site.categoryIds
          : [site.catelog_id];
        return ids.some(id => {
          let current = String(id);
          const seen = new Set();
          while (current && current !== 'undefined' && !seen.has(current)) {
            if (current === targetId) return true;
            seen.add(current);
            const parent = parents[current];
            if (!parent || String(parent) === '0') return false;
            current = String(parent);
          }
          return false;
        });
      });
    }

    // 与 SSR 的分组规则一致：按「根分类」归组（主分类是子分类时向上找到父分类），
    // 组顺序跟分类表顺序；块头挂子分类标签，点标签只筛本块卡片。
    function getParentMap() {
      return window.IORI_CATEGORY_PARENTS && typeof window.IORI_CATEGORY_PARENTS === 'object'
        ? window.IORI_CATEGORY_PARENTS
        : {};
    }

    function resolveRootId(id, parents) {
      let current = String(id);
      const seen = new Set();
      while (parents[current] && String(parents[current]) !== '0' && !seen.has(current)) {
        seen.add(current);
        current = String(parents[current]);
      }
      return current;
    }

    function groupSites(sites) {
      const defs = getGroupDefs();
      if (!defs) return [{ id: 'all', name: '', sites, children: [] }];

      const parents = getParentMap();
      const buckets = new Map(defs.map(def => [String(def.id), []]));
      const directCounts = new Map();
      const childCounts = new Map();
      const extras = new Map();
      sites.forEach(site => {
        const ids = Array.isArray(site.categoryIds) && site.categoryIds.length > 0
          ? site.categoryIds.map(String)
          : [];
        const primaryId = ids[0] || '';
        const key = primaryId ? resolveRootId(primaryId, parents) : 'uncategorized';
        if (buckets.has(key)) {
          buckets.get(key).push(site);
          if (key === primaryId) {
            directCounts.set(key, (directCounts.get(key) || 0) + 1);
          } else {
            if (!childCounts.has(key)) childCounts.set(key, new Map());
            const map = childCounts.get(key);
            map.set(primaryId, (map.get(primaryId) || 0) + 1);
          }
        } else {
          if (!extras.has(key)) extras.set(key, []);
          extras.get(key).push(site);
        }
      });

      const groups = defs
        .map(def => {
          const groupSitesList = buckets.get(String(def.id)) || [];
          const counts = childCounts.get(String(def.id)) || new Map();
          const children = (def.children || [])
            .filter(child => (counts.get(String(child.id)) || 0) > 0)
            .map(child => ({ id: String(child.id), name: child.name, count: counts.get(String(child.id)) || 0 }));
          return {
            id: String(def.id),
            name: def.name,
            sites: groupSitesList,
            directCount: directCounts.get(String(def.id)) || 0,
            children,
          };
        })
        .filter(group => group.sites.length > 0);

      extras.forEach((list, key) => {
        // 分类表里找不到的 id（脏数据）也补成块，名字优先用分类名数组
        const name = (Array.isArray(list[0]?.categoryNames) && list[0].categoryNames[0]) || '未分类';
        groups.push({ id: key, name: String(name), sites: list, directCount: list.length, children: [] });
      });
      return groups;
    }

    function getGridCols() {
      return String(cardConfig.gridCols || '4');
    }

    function normalizeCols(value, min, max, fallback) {
      const cols = Number(String(value ?? '').trim());
      if (!Number.isInteger(cols) || cols < min || cols > max) return fallback;
      return cols;
    }

    // 首选直接复用 SSR 算好的完整类名（window.IORI_LAYOUT_CONFIG.gridClass）：
    // 列数降级、风格类、自定义图标类（card-icon-custom）都在那一串里，前端不再维护第二份规则。
    // 只有旧缓存 HTML（没有这个字段）时才走下面的本地拼装兜底；
    // 兜底串不含 card-icon-custom，等缓存过期换成新 HTML 后自动恢复。
    function buildGridClass() {
      const ssrGridClass = window.IORI_LAYOUT_CONFIG?.gridClass;
      if (typeof ssrGridClass === 'string' && /\bgrid\b/.test(ssrGridClass) && ssrGridClass.includes('grid-cols-')) {
        return ssrGridClass;
      }
      const mobileCols = normalizeCols(cardConfigSets.mobile?.gridCols, 1, 6, 3);
      const desktopCols = normalizeCols(cardConfigSets.desktop?.gridCols, 2, 12, 4);
      // 桌面与手机的卡片风格是分开配置的，两个类名各取自己那份配置
      const justify = cardConfigSets.desktop?.cardStyle === 'style4' ? 'justify-items-stretch' : 'justify-items-center';
      return [
        'grid',
        `grid-cols-${mobileCols}`,
        `md:grid-cols-${Math.min(desktopCols, 3)}`,
        `lg:grid-cols-${Math.min(desktopCols, 5)}`,
        `xl:grid-cols-${desktopCols}`,
        getMobileCardStyleClass(cardConfigSets.mobile?.cardStyle),
        getDesktopCardStyleClass(cardConfigSets.desktop?.cardStyle),
        'gap-3 sm:gap-4',
        justify,
      ].join(' ');
    }

    function getMobileCardStyleClass(style = cardConfig.cardStyle) {
      if (style === 'style4') return 'mobile-card-style4';
      return style === 'style3'
        ? 'mobile-card-style3'
        : (style === 'style2' ? 'mobile-card-style2' : 'mobile-card-style1');
    }

    function getDesktopCardStyleClass(style = cardConfig.cardStyle) {
      if (style === 'style4') return 'desktop-card-style4';
      return style === 'style3'
        ? 'desktop-card-style3'
        : (style === 'style2' ? 'desktop-card-style2' : 'desktop-card-style1');
    }

    function getGroupGrids() {
      return sectionsRoot ? Array.from(sectionsRoot.querySelectorAll('[data-group-grid]')) : [];
    }

    function applyCardGridColumns() {
      if (!sectionsRoot) return;
      const device = getCardDevice();
      const transparency = Number(cardConfig.backgroundTransparency ?? 0);
      sectionsRoot.style.setProperty('--card-background-opacity', String(1 - transparency / 100));
      sectionsRoot.style.setProperty('--card-background-filter', transparency > 0 && transparency < 100 ? 'blur(15px)' : 'none');

      const grids = getGroupGrids();
      grids.forEach(grid => {
        if (device !== 'mobile') return;
        const cols = getGridCols();
        const mobileGridClass = ['1', '2', '3', '4', '5', '6'].includes(cols) ? `grid-cols-${cols}` : 'grid-cols-2';
        grid.classList.remove('grid-cols-1', 'grid-cols-2', 'grid-cols-3', 'grid-cols-4', 'grid-cols-5', 'grid-cols-6',
          'mobile-card-style1', 'mobile-card-style2', 'mobile-card-style3', 'mobile-card-style4');
        grid.classList.add(mobileGridClass, getMobileCardStyleClass());
      });
    }

    function syncCardConfigForViewport(options = {}) {
      const device = getCardDevice();
      const nextConfig = cardConfigSets[device] || cardConfigSets.desktop || defaultCardConfig;
      if (!options.force && device === activeCardDevice && nextConfig === cardConfig) return;

      activeCardDevice = device;
      cardConfig = nextConfig;
      renderSites(getSitesForCatalog(activeRenderedCatalogId));
      Home.reapplyLocalSearchFilter?.();
    }

    function prefersReducedCardMotion() {
      return reducedMotionQuery?.matches === true;
    }

    function resolveCardAnimationName() {
      const configured = cardConfig.cardAnimation || window.IORI_LAYOUT_CONFIG?.cardAnimation || 'radial';
      if (configured === 'random') {
        return cardAnimationTypes[Math.floor(Math.random() * cardAnimationTypes.length)];
      }
      return cardAnimationTypes.includes(configured) ? configured : 'radial';
    }

    // 读 gridTemplateColumns 会强制同步样式解析，一次批量渲染只读 1 次并缓存。
    let cachedAnimationCols = 0;

    function invalidateAnimationColumnCount() {
      cachedAnimationCols = 0;
    }

    function getAnimationColumnCount() {
      if (!cachedAnimationCols) {
        cachedAnimationCols = computeAnimationColumnCount();
      }
      return cachedAnimationCols;
    }

    function computeAnimationColumnCount() {
      const firstGrid = getGroupGrids()[0] || null;
      const templateColumns = firstGrid ? window.getComputedStyle(firstGrid).gridTemplateColumns : '';
      if (templateColumns && templateColumns !== 'none') {
        const renderedCols = templateColumns.trim().split(/\s+/).filter(Boolean).length;
        if (renderedCols > 0) return renderedCols;
      }

      const configuredCols = String(cardConfig.gridCols || window.IORI_LAYOUT_CONFIG?.gridCols || (getCardDevice() === 'mobile' ? '2' : '4'));
      const width = window.innerWidth;
      if (width < 768) {
        const mobileCols = Number(configuredCols);
        return Number.isFinite(mobileCols) && mobileCols > 0 ? mobileCols : 2;
      }

      if (getCardDevice() === 'mobile') {
        const mobileCols = Number(configuredCols);
        return Number.isFinite(mobileCols) && mobileCols > 0 ? mobileCols : 2;
      }

      // 与 SSR 的降级规则一致：md 最多 3 列、lg 最多 5 列、xl 用满配置
      const cols = Number(configuredCols);
      const desired = Number.isFinite(cols) && cols > 0 ? cols : 4;
      if (width < 1024) return Math.min(desired, 3);
      if (width < 1280) return Math.min(desired, 5);
      return desired;
    }

    function getCardAnimationDelay(index, animationType) {
      const cols = getAnimationColumnCount();
      const row = Math.floor(index / cols);
      const col = index % cols;
      const centerCol = (cols - 1) / 2;
      let delay = 0;

      if (animationType === 'radial') {
        delay = (Math.abs(col - centerCol) + row) * 80;
      } else if (animationType === 'fadeIn') {
        delay = Math.random() * 500;
      } else if (animationType === 'slideLeft') {
        delay = row * 100;
      } else if (animationType === 'slideRight') {
        delay = (row + (cols - col - 1) * 0.02) * 80;
      } else if (animationType === 'convergeIn') {
        const maxDistance = Math.max(centerCol, cols - centerCol - 1);
        delay = (maxDistance - Math.abs(col - centerCol)) * 80;
      } else if (animationType === 'flipIn') {
        delay = (row + col) * 60;
      } else {
        delay = index * 50;
      }

      return Math.min(delay, 1000);
    }

    function prepareCardAnimation(card, index, animationType) {
      const cols = getAnimationColumnCount();
      const col = index % cols;
      const centerCol = (cols - 1) / 2;

      cardAnimationClasses.forEach(className => card.classList.remove(className));
      card.classList.remove('card-anim-flip-settle', 'card-anim-flip-settle-fade');
      card.style.removeProperty('--card-anim-x');
      card.style.removeProperty('--card-anim-y');

      if (animationType === 'convergeIn') {
        const offset = col - centerCol;
        const distance = Math.abs(offset);
        const isCenter = distance <= 0.5;
        const x = isCenter ? 0 : Math.sign(offset) * Math.min(80, 28 + distance * 22);
        const y = isCenter ? -30 : 0;
        card.style.setProperty('--card-anim-x', `${x}px`);
        card.style.setProperty('--card-anim-y', `${y}px`);
      }

      card.classList.add(`card-anim-${animationType}`);

      const delay = getCardAnimationDelay(index, animationType);
      if (delay > 0) {
        card.style.animationDelay = `${delay}ms`;
      } else {
        card.style.removeProperty('animation-delay');
      }
    }

    function cleanupCardAnimation(card) {
      const wasFlipIn = card.classList.contains('card-anim-flipIn');
      card.classList.add('card-anim-cleanup');
      if (wasFlipIn) {
        card.classList.add('card-anim-flip-settle');
      }
      card.classList.remove('card-anim-enter');
      cardAnimationClasses.forEach(className => card.classList.remove(className));
      card.style.removeProperty('--card-anim-x');
      card.style.removeProperty('--card-anim-y');
      card.style.removeProperty('animation-delay');
      window.requestAnimationFrame(() => {
        card.classList.remove('card-anim-cleanup');
        if (!wasFlipIn) return;
        card.classList.add('card-anim-flip-settle-fade');
        window.setTimeout(() => {
          card.classList.remove('card-anim-flip-settle', 'card-anim-flip-settle-fade');
        }, 160);
      });
    }

    function bindCardAnimationCleanup(card) {
      if (prefersReducedCardMotion()) {
        cleanupCardAnimation(card);
        return;
      }

      let isCleaned = false;
      let fallbackTimer = null;

      const cleanup = () => {
        if (isCleaned) return;
        isCleaned = true;
        cleanupCardAnimation(card);
        card.removeEventListener('animationend', handleAnimationEnd);
        if (fallbackTimer) window.clearTimeout(fallbackTimer);
      };

      const handleAnimationEnd = (event) => {
        if (event.target !== card) return;
        cleanup();
      };

      const delayMs = Number.parseFloat(card.style.animationDelay) || 0;
      fallbackTimer = window.setTimeout(cleanup, delayMs + 900);
      card.addEventListener('animationend', handleAnimationEnd);
    }

    function bindLogoFallback(card, site) {
      const logoImg = card.querySelector('img[data-logo-img]');
      if (!logoImg) return;
      const swapToInitial = () => {
        if (!logoImg.isConnected) return;
        const isCompact = logoImg.classList.contains('s4-logo');
        const fallback = document.createElement(isCompact ? 'span' : 'div');
        // 紧凑卡必须沿用 s4-logo 的尺寸规则，不能换成普通卡的 w-10 把布局撑坏
        fallback.className = isCompact
          ? 's4-logo s4-logo-fallback'
          : 'w-10 h-10 rounded-lg bg-primary-600 flex items-center justify-center text-white font-semibold text-lg shadow-inner';
        if (site?.cardInitialHtml) {
          // 卡片视图模型已经做过 HTML 转义
          fallback.innerHTML = site.cardInitialHtml;
        } else {
          fallback.textContent = (logoImg.alt || '站').trim().charAt(0).toUpperCase() || '站';
        }
        fallback.setAttribute('role', 'img');
        fallback.setAttribute('aria-label', `${logoImg.alt || '书签'}图标`);
        logoImg.replaceWith(fallback);
      };
      let proxyTried = false;
      const handleLogoError = () => {
        const proxyUrl = logoImg.dataset.iconFallback;
        if (!proxyTried && proxyUrl && proxyUrl !== logoImg.getAttribute('src')) {
          proxyTried = true;
          logoImg.src = proxyUrl;
          return;
        }
        logoImg.removeEventListener('error', handleLogoError);
        swapToInitial();
      };
      logoImg.addEventListener('error', handleLogoError);
      // 缓存中的失败响应可能先于 DOMContentLoaded 返回，这里补一次同步检查
      if (logoImg.complete && logoImg.naturalWidth === 0) handleLogoError();
    }

    // 只要书签有描述，悬停整张卡片时就展示完整描述气泡。
    // 描述本身是否截断只影响页面正文，不影响用户明确要求的悬停提示。
    function syncDescriptionTip(card) {
      if (card.querySelector('.site-desc-tip')) {
        card.classList.add('has-desc-tip');
      }
    }

    function scheduleDescriptionTipSync(card) {
      requestAnimationFrame(() => syncDescriptionTip(card));
    }

    function buildLogoHtml(site, imgLoadingAttrs) {
      return site.logoUrlHtml
        ? `<img src="${site.logoUrlHtml}" alt="${site.nameHtml}" width="40" height="40" class="${cardConfig.logoClass}" data-logo-img${site.iconFallbackUrlHtml ? ` data-icon-fallback="${site.iconFallbackUrlHtml}"` : ''} ${imgLoadingAttrs}>`
        : `<div class="w-10 h-10 rounded-lg bg-primary-600 flex items-center justify-center text-white font-semibold text-lg shadow-inner">${site.cardInitialHtml}</div>`;
    }

    // 风格四：紧凑横排卡（左图标 + 标题 + 单行描述），和 SSR 输出同构
    function buildCompactCardInner(site, imgLoadingAttrs) {
      const showDescTip = site.hasDesc;
      const descTipHtml = showDescTip
        ? `<span class="site-desc-tip" role="tooltip">${site.descHtml}</span>`
        : '';
      const descHtml = cardConfig.hideDesc
        ? ''
        : `<span class="s4-desc">${site.descHtml}</span>`;
      const logoHtml = site.logoUrlHtml
        ? `<img src="${site.logoUrlHtml}" alt="${site.nameHtml}" width="40" height="40" class="s4-logo" data-logo-img${site.iconFallbackUrlHtml ? ` data-icon-fallback="${site.iconFallbackUrlHtml}"` : ''} ${imgLoadingAttrs}>`
        : `<span class="s4-logo s4-logo-fallback">${site.cardInitialHtml}</span>`;

      return {
        className: `site-card style-4 card-anim-enter${showDescTip ? ' has-desc-tip' : ''}`,
        html: `
        <a class="s4-link" href="${site.urlHtml || '#'}" ${site.hasValidUrl ? 'target="_blank" rel="noopener noreferrer"' : ''}>
          <span class="s4-icon">${logoHtml}</span>
          <span class="s4-body">
            <span class="s4-name">${site.nameHtml}</span>
            ${descHtml}
          </span>
        </a>
        ${descTipHtml}`,
      };
    }

    function buildDefaultCardInner(site, imgLoadingAttrs) {
      const logoHtml = buildLogoHtml(site, imgLoadingAttrs);
      const descHtml = cardConfig.hideDesc ? '' : `<p class="${cardConfig.descClass}">${site.descHtml}</p>`;
      // 有描述即可在悬停整张卡片时展示完整内容。
      const descTipHtml = site.hasDesc
        ? `<span class="site-desc-tip" role="tooltip">${site.descHtml}</span>`
        : '';
      const linksHtml = cardConfig.hideLinks ? '' : `
          <div class="${cardConfig.linkRowClass}">
            <span class="${cardConfig.urlTextClass}" title="${site.displayUrlHtml}">${site.displayUrlHtml}</span>
            <button class="${cardConfig.copyButtonBaseClass} ${site.hasValidUrl ? cardConfig.copyButtonEnabledClass : cardConfig.copyButtonDisabledClass}" data-url="${site.urlHtml}" ${site.hasValidUrl ? '' : 'disabled'}>
              <svg class="h-3 w-3 ${cardConfig.hideCopyText ? '' : 'mr-1'}"><use href="#icon-copy"/></svg>
              ${cardConfig.hideCopyText ? '' : '<span class="copy-text">复制</span>'}
              <span class="copy-success hidden absolute -top-8 right-0 bg-accent-500 text-white text-xs px-2 py-1 rounded shadow-md">已复制!</span>
            </button>
          </div>`;
      const categoryHtml = cardConfig.hideCategory ? '' : `
                <span class="${cardConfig.categoryClass}">
                  ${site.catalogHtml}
                </span>`;

      return {
        className: `${cardConfig.baseCardClass} ${cardConfig.frostedClass} ${cardConfig.cardStyleClass} card-anim-enter${descTipHtml ? ' has-desc-tip' : ''}`,
        html: `
        <div class="site-card-content">
          <a href="${site.urlHtml || '#'}" ${site.hasValidUrl ? 'target="_blank" rel="noopener noreferrer"' : ''} class="block">
            <div class="flex items-start">
              <div class="${cardConfig.siteIconClass}">
                ${logoHtml}
              </div>
              <div class="flex-1 min-w-0">
                <h3 class="${cardConfig.titleClass}">${site.nameHtml}</h3>
                ${categoryHtml}
                ${cardConfig.hideCategory ? '' : (site.extraCategoriesHtml || '')}
              </div>
            </div>
            ${descHtml}
          </a>
          ${linksHtml}
        </div>
        ${descTipHtml}`,
      };
    }

    function createCardElement(site, index, animationType) {
      const isAboveFold = index < (cardConfig.aboveFoldImageCount || 8);
      const imgLoadingAttrs = isAboveFold ? 'fetchpriority="high" decoding="async"' : 'loading="lazy" decoding="async"';
      const built = cardConfig.isCompactStyle || cardConfig.cardStyle === 'style4'
        ? buildCompactCardInner(site, imgLoadingAttrs)
        : buildDefaultCardInner(site, imgLoadingAttrs);

      const card = document.createElement('div');
      card.className = built.className;
      card.setAttribute('data-id', site.id);
      // 子分类标签筛选靠这个属性（多分类都写进来，和 SSR 的 data-cats 一致）
      card.setAttribute('data-cats', (site.categoryIds || []).join(','));
      card.setAttribute('data-primary-cat', String(site.primaryCategoryId || (site.categoryIds || [])[0] || ''));
      card.innerHTML = built.html;
      prepareCardAnimation(card, index, animationType);
      bindCardAnimationCleanup(card);
      bindLogoFallback(card, site);
      scheduleDescriptionTipSync(card);
      return card;
    }

    function getGroupTabs(group) {
      const tabs = [];
      if ((group.directCount || 0) > 0) {
        tabs.push({ key: 'self', kind: 'parent', label: group.name || '当前分类', count: group.directCount });
      }
      (group.children || []).forEach(child => {
        tabs.push({ key: String(child.id), kind: 'child', label: child.name || '子分类', count: child.count || 0 });
      });
      return tabs;
    }

    function getDefaultGroupTabKey(group) {
      const tabs = getGroupTabs(group);
      return tabs[0]?.key || '';
    }

    // 块头的父子分类切换行：第一项是父分类直接内容，后面是子分类；不再提供聚合“全部”。
    function buildGroupTabs(group, activeKey) {
      if (!Array.isArray(group.children) || group.children.length === 0) return null;
      const tabsData = getGroupTabs(group);
      if (tabsData.length === 0) return null;
      const currentKey = activeKey || getDefaultGroupTabKey(group);

      const tabs = document.createElement('div');
      tabs.className = 'home-group-tabs';
      tabs.setAttribute('role', 'group');
      tabs.setAttribute('aria-label', `${group.name || ''}父子分类`);

      tabsData.forEach(tab => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = tab.key === currentKey;
        btn.className = `hg-tab${tab.kind === 'parent' ? ' hg-tab-parent' : ''}${isActive ? ' is-active' : ''}`;
        btn.setAttribute('data-hg-tab', tab.key);
        btn.setAttribute('data-hg-kind', tab.kind);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        const label = document.createElement('span');
        label.className = 'hg-tab-label';
        label.textContent = tab.label;
        const badge = document.createElement('span');
        badge.className = 'hg-tab-count';
        badge.textContent = String(tab.count);
        btn.append(label, badge);
        tabs.appendChild(btn);
      });
      return tabs;
    }

    function buildSectionElement(group, animationType, indexOffset) {
      const section = document.createElement('section');
      section.className = 'home-group';
      section.setAttribute('data-group-id', group.id);

      const header = document.createElement('header');
      header.className = 'home-group-head';
      const title = document.createElement('h2');
      title.className = 'home-group-title';
      const mark = document.createElement('span');
      mark.className = 'home-group-mark';
      mark.setAttribute('aria-hidden', 'true');
      title.appendChild(mark);
      // 分类名走 textContent，避免书签名/分类名里的 < > 被当成 HTML
      title.appendChild(document.createTextNode(group.name || '未分类'));
      const initialTabKey = getDefaultGroupTabKey(group);
      const initialTab = getGroupTabs(group).find(tab => tab.key === initialTabKey);
      section.setAttribute('data-initial-tab', initialTabKey);
      const count = document.createElement('span');
      count.className = 'home-group-count';
      count.textContent = String(initialTab ? initialTab.count : group.sites.length);
      header.appendChild(title);
      const tabs = buildGroupTabs(group, initialTabKey);
      if (tabs) header.appendChild(tabs);
      header.appendChild(count);

      const grid = document.createElement('div');
      grid.className = `sites-grid ${buildGridClass()}`;
      grid.setAttribute('data-group-grid', group.id);

      group.sites.forEach((site, index) => {
        grid.appendChild(createCardElement(site, indexOffset + index, animationType));
      });

      section.appendChild(header);
      section.appendChild(grid);
      return section;
    }

    // 标签筛选：用 data-tab-hidden 而不是 hidden 类，避免和站内搜索的过滤互相覆盖。
    // self 表示主分类直接内容；子分类按多分类关联匹配。
    function applyGroupTabFilter(section, tabKey) {
      const grid = section?.querySelector('[data-group-grid]');
      if (!grid) return;
      const key = String(tabKey || 'self');
      const rootId = String(section.getAttribute('data-group-id') || '');
      grid.querySelectorAll('.site-card').forEach(card => {
        const ids = String(card.getAttribute('data-cats') || '').split(',').filter(Boolean);
        const primaryId = String(card.getAttribute('data-primary-cat') || ids[0] || '');
        // 主分类缺失（分类被删 / 导入的脏数据）时不能判成「不属于本块」：
        // 这类卡片本来就归在当前块里，隐藏等于整块书签凭空消失。
        // 它们只留在默认标签下，切到子分类标签时仍按真实分类筛选。
        const visible = key === 'self'
          ? (!primaryId || primaryId === rootId)
          : ids.includes(key);
        if (visible) {
          card.removeAttribute('data-tab-hidden');
        } else {
          card.setAttribute('data-tab-hidden', 'true');
        }
      });
      section.querySelectorAll('.hg-tab').forEach(btn => {
        const isActive = btn.getAttribute('data-hg-tab') === key;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      });
      const countEl = section.querySelector('.home-group-count');
      if (countEl) {
        countEl.textContent = String(grid.querySelectorAll('.site-card:not([data-tab-hidden])').length);
      }
      requestAnimationFrame(() => {
        grid.querySelectorAll('.site-card:not([data-tab-hidden])').forEach(syncDescriptionTip);
      });
    }

    function initializeGroupTabFilters() {
      if (!sectionsRoot) return;
      sectionsRoot.querySelectorAll('.home-group[data-initial-tab]').forEach(section => {
        applyGroupTabFilter(section, section.getAttribute('data-initial-tab'));
      });
    }

    // 事件委托：SSR 输出的标签和前端重渲染出来的标签都走这一条路径
    function bindGroupTabs() {
      if (!sectionsRoot || sectionsRoot.dataset.groupTabsBound === 'true') return;
      sectionsRoot.dataset.groupTabsBound = 'true';
      sectionsRoot.addEventListener('click', (event) => {
        const btn = event.target.closest('.hg-tab');
        if (!btn) return;
        event.preventDefault();
        applyGroupTabFilter(btn.closest('.home-group'), btn.getAttribute('data-hg-tab'));
      });
    }

    function renderSites(sites) {
      if (!sectionsRoot) return;

      invalidateAnimationColumnCount();
      Home.clearSearchCardCache?.();
      sectionsRoot.innerHTML = '';

      if (sites.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'home-group text-center text-gray-500 py-10';
        empty.textContent = '本分类下暂无书签';
        sectionsRoot.appendChild(empty);
        return;
      }

      const animationType = resolveCardAnimationName();
      let indexOffset = 0;
      groupSites(sites).forEach(group => {
        sectionsRoot.appendChild(buildSectionElement(group, animationType, indexOffset));
        indexOffset += group.sites.length;
      });

      applyCardGridColumns();
      initializeGroupTabFilters();
    }

    function init() {
      applyCardGridColumns();
      bindGroupTabs();
      initializeGroupTabFilters();

      const initialSitesById = new Map(
        (window.IORI_SITES || []).map(site => [String(site.id), site])
      );
      initialCards.forEach((card) => {
        bindCardAnimationCleanup(card);
        bindLogoFallback(card, initialSitesById.get(String(card.dataset.id)));
        scheduleDescriptionTipSync(card);
      });

      animateCardBatch(initialCards);

      mobileCardQuery?.addEventListener('change', () => {
        syncCardConfigForViewport();
      });

      // 视口跨断点会改变 CSS 网格列数，缓存必须失效
      window.addEventListener('resize', invalidateAnimationColumnCount);

      if (getCardDevice() === 'mobile') {
        syncCardConfigForViewport({ force: true });
      }
    }

    function animateCardBatch(cards) {
      const animationType = resolveCardAnimationName();
      cards.forEach((card, index) => prepareCardAnimation(card, index, animationType));
    }

    return {
      init,
      renderSites,
      getSitesForCatalog,
      setActiveCatalogId(catalogId) {
        activeRenderedCatalogId = catalogId ? String(catalogId) : null;
      },
    };
  };
})();

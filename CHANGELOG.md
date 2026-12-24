# 更新日志

本文件记录本仓库（相对上游）的主要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

---

## [未发布]

### 性能
- 首页按 id 批量查分类关系的分块查询改为**并发执行**（`functions/lib/d1-chunks.js`）：书签 300 条时原来是 6 次串行往返，现在同时发出；某一块失败只丢这一块，保留原有「读不到就降级为空」的语义
- 首页不再为渲染标签单独查一次 `site_tags`：首页早已不展示标签，这次查询纯属浪费，书签多时同样要排 N/50 次往返
- 卡片视图模型去掉 `tags / tagsHtml / hasTags` 三个无人读取的字段，注入到页面的 `window.IORI_SITES` 相应变小

### 变更
- 首页渲染逻辑拆分：外观（主题/网格列数/风格类名）→ `functions/lib/home-layout.js`，分类树与侧栏计数 → `home-categories.js`，左侧栏与「全部」入口 → `home-rail.js`；`functions/index.js` 只留编排
- `HOME_CACHE_VERSION` 升至 `v65`（SSR 输出结构变化）
- 站点分享卡片改用 1200×630 静态封面 `public/img/og-cover.jpg`，并补 `og:image:type/width/height` 与 `twitter:card=summary_large_image`（原来指向 `favicon.svg`，多数平台不认 SVG）
- 页脚 GitHub 链接从个人短链改为仓库地址，并补 `rel="noopener noreferrer"`
- `wrangler.example.toml` 的 `ICON_API` 改为注释占位：代码默认走自建代理 `/api/icon?url=`，模板里再指第三方会让本地开发和线上图标来源不一致

### 工程
- 新增 ESLint 扁平配置（`eslint.config.mjs`）与 `npm run lint`，并接入 `npm run check` 与 CI：拦住未定义变量、重复键、不可达代码这类真问题，格式类规则不启用
- CI 新增独立 `e2e` job（Playwright + Chromium），端到端用例不再只靠本地手跑
- `test/update-staged-versions.test.mjs` 改为跨平台解析 `git` / POSIX shell：Windows 上自动找 Git for Windows 的 `git.exe` / `bash.exe`，找不到时整组 `t.skip` 并打印原因（原来 13 个用例在 Windows 上必红，`npm run check` 形同失效）
- 依赖漏洞修复：`npm audit` 由 6 条（4 high）降到 0，全部为 dev 传递依赖

### 安全
- 所有接口的 500 响应统一走 `serverErrorResponse()`（`functions/lib/utils.js`）：底层异常只写 Workers 日志，不再把 D1 / KV / 上游的 `e.message` 透给客户端
- `/api/wallpaper`：`cid / start / count` 做数字白名单与上限（count 1–30），改用 `URLSearchParams` 拼上游地址，避免参数注入；上游返回的壁纸地址只放行 `http(s)`
- `/api/icon`：从目标站点 HTML 里发现的图标地址也要通过公网 `http(s)` 校验（拦内网地址、非常规端口、带凭据地址）；域名先用 WHATWG URL 归一化，拦截 `0x7f.0.0.1` 这类歧义 IP 写法
- `/api/icon`：多次上游抓取共用 4.5 秒总预算，避免慢站串行超时把图标请求拖到十几秒

### 新增
- **多分类书签**：一条书签可挂多个分类（`site_categories` 关联表，最多 8 个），主分类仍是 `sites.catelog_id`，老数据零迁移；后台用多选分类块，第一个为主分类，点 `★` 可改
- **链接体检**：国外（Worker）+ 国内（浏览器）双视角探测，`404/410/DNS 失败` 自动标红，后台可按死链 / 可疑 / 拒绝访问筛选并批量删除、移动分类、忽略体检
- 导出支持**浏览器书签格式**：`GET /api/config/export?format=html&include_private=false` 生成 Netscape 书签文件，分类层级变成文件夹，Chrome / Edge / Firefox 可直接导入收藏夹；后台「导出」弹窗新增格式选择
- 书签导出会过滤非 `http(s)` 链接与站内相对图标地址，环形分类父级自动提到根目录，不会丢数据
- `test/bookmark-html-export.test.mjs`：5 项用例覆盖文件头、层级嵌套、转义、异常数据与图标过滤

### 变更
- `npm run check:versions`（`update-versions.js --check`）：只校验不写文件，检查 HTML 里的 `?v=hash` 与资源内容、自动生成文件是否一致；已纳入 `npm run check` 与 CI
- `package.json` 补上 `engines`（Node >= 20）与 `license`；GitHub Actions 增加 concurrency 与 15 分钟超时
- 资源哈希计算先统一换行为 LF：避免 Windows 本地 CRLF 工作区与 Git 钩子 / Linux CI 算出不同的 `?v=`；重新编译 `tailwind.min.css`（补上当前源码用到但旧产物缺失的工具类）
- 修正文档中已删除目录与构建说明
- `wrangler` 补进 `devDependencies`：新克隆仓库 `npm install` 后 `npm run dev` 可直接运行（之前缺包会报找不到命令）
- 隐藏描述时改为**悬停气泡**显示描述（`site-desc-tip`）；只要书签存在描述，悬停整张卡片都会显示完整内容，标题、图标和描述不再弹出重复标题的原生 tooltip
- 风格三（纯图标）网格铺满容器，卡片宽度随视口宽度与系统缩放自动变化（原来固定 92px，宽屏两侧空一大片）；图标用容器查询 `clamp()` 跟随缩放，宽屏最多 74px
- 风格三标题改两行截断并固定两行高度：同宽度下多显示约一倍字符，卡片高度仍整齐
- 后台「卡片设置预览」与线上首页使用同一套卡片尺寸/标题规则，避免预览和实际不一致
- 标签 UI 下线：原「标签」页签改为「链接体检」，脚本 `admin-tags.js` → `admin-health.js`；标签只保留为系统标记（`死链` / `忽略体检`），分组职责交给多分类
- 卡片上的死链标记改为体检结果驱动（`site_health.level='dead'`），不再依赖标签写入是否成功
- 探测 404/410 时增加 GET 复核，避免把「禁止 HEAD」的正常站点误判成死链
- `public/css/tailwind.min.css` 重新编译（此前是旧产物，缺失 `gap-1.5`、`px-2.5` 等工具类）
- `HOME_CACHE_VERSION` 升至 `v57`

### 清理
- 删除未再使用的历史素材 `image/`（11 张截图，约 20MB）与 `other/icon-worker.js`
- 删除 `functions/lib/site-categories.js` 中从未被调用的 `findExistingCategoryIds`
- 删除体检面板里残留的标签云、标签筛选、创建标签等死代码（约 170 行）

### 修复
- 首页分组切换条去掉聚合“全部”：第一项为父分类直接书签（父分类无直接书签时不显示该项），其后为各子分类；父/子标签可分别筛选，刷新和 `?catalog=` 直达时保持正确选中态
- 首页 SSR 首屏图标补齐 `data-logo-img` 并在初始化时绑定失败回退；已保存的原始图标优先由浏览器加载，失败后再尝试 `/api/icon`，最终显示书签名称首字符，紧凑卡片保持原尺寸且文字居中
- `/api/icon` 增加安全重定向跟随、favicon.im 与 icon.horse 来源，图标缓存版本升至 v4，减少 Worker 被目标站拦截后长期返回字母图的情况
- `HOME_CACHE_VERSION` 升至 `v63`，避免首页继续命中旧标签结构和旧卡片 HTML 缓存

### 测试
- 新增 `test/api-icon.test.mjs`、`test/api-wallpaper.test.mjs`：覆盖内网图标地址拦截、壁纸参数校验与错误信息不泄露

### 文档
- `AGENTS.md` 新增「改动入口地图」：按需求（首页 / 后台 / 分类 / 体检 / 同步 / 设置 / 迁移）列出该改哪个文件、连带要改什么、交付前自检命令，以及已废弃概念清单
- 新增 `docs/09-多分类与链接体检.md`，README 文档索引与功能表同步更新
- 重构文档体系：根目录只保留 `README.md`，其余拆分为 `docs/01`–`docs/08` 编号中文文档
- 新增 `CHANGELOG.md`、`.gitattributes`、`.editorconfig`
- `部署与优化说明.md` 内容整合进 `docs/07-优化说明与回滚.md`
- 上游 README 存档至 `docs/08-上游原版README.md`

---

## [1.2.0] - 2026-12-21

### 新增
- `CANONICAL_HOST` 环境变量：访问生产 `xxx.pages.dev` 时 301 跳转到自有域名，路径与参数完整保留，预览地址不跳转
- `functions/api/icon.js`：自建 favicon 代理，多源抓取（`favicon.ico` → `favicon.svg` → `apple-touch-icon` → DuckDuckGo → Google → 首页 `<link rel="icon">` 解析），边缘缓存 30 天；全部失败时生成「首字母」SVG，不出现破图

### 修复
- 首页卡片图标只剩首字母：服务端 `sanitizeUrl` 只放行 `http(s)`，相对图标地址 `/api/icon?url=` 被清空。新增 `sanitizeLogoSrc()` 放行站内相对路径
- 图标 404 命中过快导致前端 `onerror` 兜底失效的竞态

### 变更
- `HOME_CACHE_VERSION` 升至 `v54`（渲染逻辑变化，旧缓存自动失效）

---

## [1.1.0] - 2026-12-21

### 新增
- `functions/lib/db-retry.js`：D1 瞬时错误自动重试（50ms / 100ms 线性退避），语法错误与约束冲突不重试
- 首页兜底快照：渲染彻底失败时返回 7 天内最后一次成功页面（`X-Cache: STALE`、`X-Degraded: 1`）
- 页面级异常返回自包含中文错误页（含 Error ID，不泄露堆栈）

### 变更
- `_middleware.js`：`/api/icon` 跳过 schema 检查，减少 D1 读
- `admin/login.js`：支持环境变量 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 登录（KV 仍优先）

---

## [1.0.0] - 2026-12-21

### 新增
- 首次发布：基于上游 `jy02739244/iori-nav` 的可直接部署版本
- 中文 `README.md`：9 步部署流程、绑定与变量总表、报错速查、备份方案
- 本地文档：`docs/preview-home.png`、`docs/preview-admin.png` 预览图

---

## 上游差异速查

| 类别 | 是否改动 |
| :--- | :--- |
| 部署形态（Pages + D1 + KV，无 R2） | 保持上游设计 |
| 数据库表结构 | 兼容上游，首次访问自动迁移 |
| 前端样式（`public/css`） | 未改动既有规则 |
| 前端脚本（`public/js`） | 仅 `home-cards.js` 增加图标兜底 |
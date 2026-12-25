# 更新日志

本文件记录本仓库（相对上游）的主要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

---

## [未发布]

### 性能
- 样式表压缩：新增 `scripts/build-css.js`（基于 `lightningcss`，只压缩不降级语法），把 `public/css/*.css`（`tailwind.css` 除外）生成同名 `*.min.css`，首页 / 后台 / 登录页改为只引用压缩产物；`style.css` 79.7 KB → 55.3 KB，后台 12 个样式 142.6 KB → 约 101 KB（未计 gzip），源文件保持可读、单测仍读源文件断言规则；`npm run check` 增加 `check:css` 校验产物与源文件同步
- 后台按需加载：`public/admin/index.html` 首屏只执行 9 个核心脚本（约 50 KB），设置弹窗整套（17 个脚本约 150 KB）、分类管理（含图标库约 68 KB）、关系图谱（约 33 KB）、链接体检（17 KB）、待审核（11 KB）、批量管理（16 KB）、导入导出（18 KB）改为 `data-lazy-bundle` 声明 + `public/js/admin-lazy.js`（点击设置 / 批量 / 导入导出时装载并自动重放首次点击）与 `admin-tabs.js`（切页签时装载），同批脚本并行下载、按原顺序执行；首次打开后台的脚本体积从约 388 KB 降到约 50 KB
- 匿名首页新增 30 秒边缘缓存（Workers Cache API，`HOME_EDGE_CACHE_TTL = 30`）：同一机房内重复匿名访问直接返回缓存 HTML，不再读 KV / D1，KV 或 D1 出错时这部分访问照样能打开。后台写入时 `markHomeCacheDirty` / `clearHomeCache` 会立即删除本机房边缘缓存，其它机房最长滞后 30 秒；只缓存不含 `admin_session` cookie 的匿名 public 首页。注意它只省 D1/KV 读取，Worker 调用次数不变
- 首页按分类分组渲染卡片时，首屏图片优先级改为**跨分组累计**：只有整页前 8 张卡片图标使用 `fetchpriority="high"`，其余（包括后面所有分类）一律 `loading="lazy"`。此前每组都从第 1 张重新计数，分类一多就等于给几十张图片同时标了高优先级，和壁纸抢首屏带宽；前端重渲染本来就是按整页序号算的，这次 SSR 与服务端规则对齐
- 首页匿名访问的书签查询去掉带参数的 `(is_private = 0 OR ? = 1)` 写法，改为写死 `is_private = 0`，让 SQLite 直接走 `(is_private, sort_order)` 联合索引完成过滤与排序；管理员登录后的全量查询保持原语义。NULL 隐私值在两种写法里都不算公开，行为不变
- `/api/icon` 图标抓取改为**分轮并发竞速**：目标站自身图标（1.5s 预算）→ 公共图标源（1.5s）→ 解析首页 HTML 找 `<link rel="icon">`（1s）→ 下载发现的图标。同一轮谁先返回合法图片就用谁，并立即取消其余请求；原来 7 个候选串行重试，一个慢站就能耗掉大部分 4.5s 预算，首访卡片图标要等很久或直接落到字母图
- 默认壁纸全部改为本站自托管：style1/style2 不再外链 peapix，改用压缩后的 `public/img/wallpaper-style1.webp`（159 KB）与 `wallpaper-style2.webp`（116 KB），首屏不再依赖第三方图床的 DNS/TLS 与跨境下载；`/img/*`、`/downloads/*` 加入 `_routes.json` 排除列表，静态文件直接由边缘返回、不再经过 Functions，并给 `/img/*` 下发 30 天浏览器缓存
- 首页脚本移到 `<head>` 并加 `defer`，下载与 HTML 解析并行且不阻塞解析；`window.IORI_*` 水合数据固定注入到 body 末尾，避免大段内联 JSON 挡住 FCP（defer 脚本在解析完成后才执行，顺序不变）
- 一言请求延迟到 `requestIdleCallback`（带 800ms 超时兜底）再发起，不再和首屏壁纸、脚本抢网络与主线程；失败隐藏逻辑保持不变
- 首页按 id 批量查分类关系的分块查询改为**并发执行**（`functions/lib/d1-chunks.js`）：书签 300 条时原来是 6 次串行往返，现在同时发出；某一块失败只丢这一块，保留原有「读不到就降级为空」的语义
- 首页不再为渲染标签单独查一次 `site_tags`：首页早已不展示标签，这次查询纯属浪费，书签多时同样要排 N/50 次往返
- 卡片视图模型去掉 `tags / tagsHtml / hasTags` 三个无人读取的字段，注入到页面的 `window.IORI_SITES` 相应变小

### 体验
- 手机端首页体验优化（≤767px）：头部不再叠加 `py-10` 与 `.home-horizontal-header` 的 2rem 上下留白（390px 视口头部 369px → 257px，首屏即可看到书签分组）；标题 26px、副标题两行截断、统计行与一言压成单行；分组白卡与卡片间距收紧；3 列 / 2 列卡片网格改用 `auto-fit`，1 张卡占满整行并切换为横向行（保留完整标题与分类），2 张卡平分一行，3 列在窄屏（<约 385px 内容宽）自动降为 2 列，4 列及以上 / 风格三 / 风格四沿用原规则；顶部悬浮按钮补玻璃底、触屏点按不残留 hover 放大；深色模式统计标题补浅色、卡片描边收淡
- 修复线上真实配置下手机端图标撑爆页面：后台只设置了桌面图标大小（如 50px）、手机图标大小留空时，网格仍带 `card-icon-custom`，手机端没有 `--card-icon-size`，`width: var(--card-icon-size)` 失效退回 `auto`，图标按原图尺寸（最大 2000×2000）铺满屏幕盖住分组和卡片。现在桌面 / 手机分别挂 `card-icon-custom` 与 `mobile-card-icon-custom`，对应规则只在各自断点生效；`#sitesGrid` 提供 `2.5rem` 兜底变量，手机自定义尺寸规则放到文件末尾并提权，不被 `<400px` / `<389px` 紧凑规则覆盖
- 手机端 `category-pos-left` 布局补上去掉 `header > div` 的 `py-8`（此前只处理了 `.home-horizontal-header`，线上头部仍多占 64px）；自定义壁纸下给移动端标题 / 副标题加柔和暗影，白字落在浅色壁纸上也能看清

### 变更
- `HOME_CACHE_VERSION` 升至 `v71`（桌面 / 手机图标类名拆分，SSR 输出的网格类名变化，旧缓存整版作废）
- `HOME_CACHE_VERSION` 升至 `v70`（手机端优化改了 `style.min.css`，缓存 HTML 中的资源版本号必须更新才能让浏览器拿到新样式）
- 首页渲染逻辑拆分：外观（主题/网格列数/风格类名）→ `functions/lib/home-layout.js`，分类树与侧栏计数 → `home-categories.js`，左侧栏与「全部」入口 → `home-rail.js`；`functions/index.js` 只留编排
- `HOME_CACHE_VERSION` 升至 `v69`（SSR 首屏图片优先级输出变化，旧缓存整版作废）
- `HOME_CACHE_VERSION` 升至 `v68`（侧栏私密分类增加带锁徽标，SSR 输出变化）
- `HOME_CACHE_VERSION` 升至 `v67`（旧记录：默认壁纸改为自托管 WebP、脚本移到 head+defer、水合数据固定注入 body 末尾；SSR 输出变化，旧缓存整版作废）
- `HOME_CACHE_VERSION` 升至 `v66`（旧记录：SSR 输出结构变化；本次还改了 CSS，缓存 HTML 里带旧资源版本号，必须整版作废）
- 站点分享卡片改用 1200×630 静态封面 `public/img/og-cover.jpg`，并补 `og:image:type/width/height` 与 `twitter:card=summary_large_image`（原来指向 `favicon.svg`，多数平台不认 SVG）
- 页脚 GitHub 链接从个人短链改为仓库地址，并补 `rel="noopener noreferrer"`
- `wrangler.example.toml` 的 `ICON_API` 改为注释占位：代码默认走自建代理 `/api/icon?url=`，模板里再指第三方会让本地开发和线上图标来源不一致

### 工程
- 新增 devDependency `lightningcss` 与构建脚本 `scripts/build-css.js`（`--check` 校验产物是否最新）；`npm run build:css` 与 `predev` 会顺带生成全部 `*.min.css`；`scripts/update-versions.js` 的映射与 `test/update-staged-versions.test.mjs` 夹具同步改为 `.min.css`
- e2e 补齐：`home.spec.mjs` 缓存命中用例接受 `HIT` / `EDGE-HIT` 并断言浏览器缓存头仍是 `public, max-age=0, must-revalidate`；`admin.spec.mjs` 新增「按需加载的后台弹窗与页签都能正常打开，首屏不加载它们」覆盖设置弹窗、分类、批量、体检、图谱与首屏脚本清单
- 新增 ESLint 扁平配置（`eslint.config.mjs`）与 `npm run lint`，并接入 `npm run check` 与 CI：拦住未定义变量、重复键、不可达代码这类真问题，格式类规则不启用
- `test/update-staged-versions.test.mjs` 改为跨平台解析 `git` / POSIX shell：Windows 上自动找 Git for Windows 的 `git.exe` / `bash.exe`，找不到时整组 `t.skip` 并打印原因（原来 13 个用例在 Windows 上必红，`npm run check` 形同失效）
- 依赖漏洞修复：`npm audit` 由 6 条（4 high）降到 0，全部为 dev 传递依赖
- 端到端测试改为自己管服务器生命周期（`scripts/run-e2e.mjs`）：Playwright 的 `webServer` 在 Windows 上只能杀掉 `npm` 包装层，`wrangler` 与两个 `workerd` 孙进程会残留并继续握着 stdout/stderr 管道，导致 73 个用例全部跑完却打不出汇总行、进程也不退出（只能手动 kill）。现在由脚本启动 `wrangler pages dev`、探活后执行用例，结束时按进程树回收（Windows `taskkill /T /F`，POSIX 进程组），并透传退出码；`npm run test:e2e` 与 `test:e2e:ui` 都已切过来
- e2e 接回 GitHub Actions：`check.yml` 新增 `e2e` job（安装 Chromium → 跑整套 → 失败时上传 `playwright-report` / `test-results`）。CI 上没有 `wrangler.toml` 时脚本会按 `wrangler.example.toml` 生成一份占位配置；`wrangler pages dev` 不支持 `--config` 指定其他路径，所以这份配置只能落在仓库根目录（已在 `.gitignore` 里）
- Windows 上 `taskkill` 不在 PATH 时进程回收会静默失败，服务器变成没人管的遗留进程：改用绝对路径 `%SystemRoot%\System32\taskkill.exe`，并保留 `child.kill()` 兜底
- `fs.cpSync(dir, { recursive: true })` 在本机 node 24.21.0 / Windows 上会让进程直接崩溃（退出码 `0xC0000409`，表现是 Playwright 报 `worker process exited unexpectedly`、用例 0ms 结束且没有任何堆栈）：5 个扩展相关用例改用 `e2e/helpers/copy-directory.mjs` 逐条复制
- e2e 自管服务器的 wrangler 输出改为完整落盘 `.wrangler/logs/e2e-server-<port>.log`（stdout+stderr），内存保留 8000 字符尾部；服务就绪后若有用例失败，控制台额外打印这段尾部和完整日志路径，偶发失败事后可回溯，不再只有被截断的 4000 字符 stderr
- `AGENTS.md` 去掉「暂无 lint 工具」的过时说明：ESLint 9 扁平配置与 `npm run lint` 已接入 `npm run check` 和 CI
- 端到端测试凭据自动播种：设置 `E2E_ADMIN_USER` / `E2E_ADMIN_PASS` 时，`scripts/run-e2e.mjs` 会在启动本地服务前把它们写进本次持久化目录的本地 KV（`admin_username` / `admin_password`），不再需要手工执行 `wrangler kv key put`；GitHub Actions 的 `e2e` job 每次运行生成一次性随机密码，后台管理、隐私守卫与 Chrome 扩展同步用例在 CI 上也真正执行而不再跳过（整套 73 项）

### 修复
- 首页 `?catalog=` 直达链接（带查询参数、不走共享首页缓存）在 D1 抖动 / 额度打满时也优先返回兜底快照，不再只有无参首页才有降级页
- 后台管理页加载模板失败时不再把 `e.message` 回传给浏览器（可能带内部地址或绑定名），改为通用提示 + `X-Error-Id` 对照 Worker 日志
- 「记住上次分类」恢复时校验 localStorage 里的值（只接受 `all` 或纯数字分类 id）：被改坏或旧版本残留的脏值不再拼进 `a[data-id="…"]` 选择器抛异常、拖垮整个分类导航初始化
- 点击侧栏父分类时，客户端筛选与 SSR 对齐，包含所有子孙分类书签：父分类本身没有直挂书签时不再误报「本分类下暂无书签」，直接展示父分类块和子分类标签（如 AI工具 → AI对话 / 桌面端）供切换；同时修复客户端切换父分类丢子标签的问题
- 首页侧栏的私密分类（仅登录后可见）右侧徽标改为琥珀色 + 锁图标，并加 `rail-item-private` / `data-private="1"` 标记与深色模式适配，与公开分类明显区分
- 多分类建表失败后被永久缓存成「已完成」：`ensureSiteCategoryTable` 的 `catch` 里照样把 `ready` 置为 `true`，一次瞬态失败（本地 dev 热重载时 `env.NAV_DB.batch` 短暂不可用即会触发）就让它在这个 isolate 的整条生命周期里不再重试，多分类静默失效、只剩一行容易被忽略的告警。现在失败不缓存、下次请求自动重试、告警只报一次，`batch` 不可用时退化为逐条执行（两条 DDL 幂等，语义等价）
- 首页四列手机布局：卡片标题被图标挤成省略号。四列时分组块左右留白收窄到 8px、图标从 24px 缩到 20px，320px 屏上标题可用宽度从约 20px 回到 27px 以上；后台预览同步同一套规则，预览与线上不再一个挤没一个正常
- 首页分组后的死选择器：`style.css` 仍用 `#sitesGrid.grid-cols-*` 匹配列数，但列数和风格类名挂在分组内的 `.sites-grid` 上，四列紧凑规则与 389px 以下的二/三列规则实际一条都没命中
- 无分类书签被块头标签筛选隐藏：书签没有分类（导入数据或分类记录被删）时主分类为空，被判定「不属于本块」并加上 `data-tab-hidden`，整块书签在首页凭空消失
- `e2e/card-layout-regressions.spec.mjs` 的首页夹具仍按分组前的结构拼 DOM：`init()` 重渲染成 `.home-group` 后，列数断言量的是外层堆叠容器（假通过），卡片宽度量到的是塌陷的嵌套网格。改为走 SSR 同一条 `renderHomeSections` 链路、断言真实的 `[data-group-grid]`，并补一条「无分类书签仍可见」的回归用例
- 前台重渲染把桌面列数写死成 4 列：`public/js/home-cards.js` 的 `buildGridClass()` 固定输出 `lg:grid-cols-3 xl:grid-cols-4`，后台把列数改成 5/6 时首屏正确、一触发重渲染（改窗口大小、切分类）就退回 4 列。改为按配置生成，并沿用 SSR「md 最多 3 列、lg 最多 5 列、xl 铺满」的降级规则；同时修掉手机配置被当成桌面风格类的问题（两套风格各取自己那份配置）
- 风格三图标尺寸断言过时：图标实际是 `clamp(46px, 34cqw, 74px)` + `max-width: 100%`，320px 四列时卡片内容宽只有约 53px，`56px/60px` 的硬断言必然失败；`e2e/style3-layout.spec.mjs` 改为校验 46–74px 区间与正方形
- 预览内层网格间距与线上不一致：卡片实际排在 `.preview-group-grid` 里，base 规则是 `0.6rem`，线上是手机 12px / 四列 8px / 桌面 16px（风格三另有一套 clamp），预览一直比线上更挤。现按设备与列数逐档对齐
- `e2e/card-style-presets.spec.mjs` 仍在找 `input[name="gridCols"]:checked`，后台早已改成数字输入（`#gridColsInput` / `#mobileGridColsInput`）：改为直接断言输入框的值
- 后台「图标大小」对默认风格（style1）完全无效：各风格自带的尺寸规则特异性更高（`.site-card:not(.style-2):not(.style-3) .site-icon { 2.5rem }`），`.card-icon-custom… .site-icon { var(--card-icon-size) }` 永远被压掉，设 48px 实际仍是 40px。自定义尺寸改用 `!important`（与同文件里 img/div 的处理一致），线上与后台预览同步
- 自定义图标尺寸在前端重渲染后失效：SSR 把 `card-icon-custom` 写在网格类名里，前端重渲染自己拼类名时漏掉了它。现在 `IORI_LAYOUT_CONFIG` 直接注入 SSR 算好的整串 `gridClass`，前端重渲染优先复用，列数降级/风格类/图标类只维护一份（本地拼装只作为旧缓存 HTML 的兜底）
- `test/renderers.test.mjs` 里两条 CSS 断言原本在给死选择器背书（断言 `#sitesGrid.grid-cols-*` 存在），改为断言真实生效的 `.sites-grid` 选择器，并新增「四列时标题仍有可用宽度」的回归测试，覆盖首页 CSS 与后台预览 CSS 两套规则
- Chrome 双向同步 e2e「项目侧把书签到新建子分类后回写扩展」稳定失败：测试 helper 先 `GET /api/config/:id` 再整体 `PUT`，GET 回传的 `catelog_ids` 旧数组按多分类契约优先于单独覆盖的 `catelog_id`，于是标题/URL 回写成功、分类移动被忽略。用例改为整体提交 `catelog_ids: [目标分类]`。这是测试夹具与多分类 API 契约不一致，不是线上缺陷；带管理员凭据的整套 e2e 因此首次 73/73 通过（此前后台与同步用例因 CI 无凭据长期 skip）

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
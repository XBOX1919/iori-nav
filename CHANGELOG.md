# 更新日志

本文件记录本仓库（相对上游）的主要变更。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

---

## [未发布]

### 新增
- 导出支持**浏览器书签格式**：`GET /api/config/export?format=html&include_private=false` 生成 Netscape 书签文件，分类层级变成文件夹，Chrome / Edge / Firefox 可直接导入收藏夹；后台「导出」弹窗新增格式选择
- 书签导出会过滤非 `http(s)` 链接与站内相对图标地址，环形分类父级自动提到根目录，不会丢数据
- `test/bookmark-html-export.test.mjs`：5 项用例覆盖文件头、层级嵌套、转义、异常数据与图标过滤

### 文档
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
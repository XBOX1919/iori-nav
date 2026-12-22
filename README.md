<div align="center">

# iori-nav · 我的书签导航站

**把浏览器收藏夹变成自己的网站首页 · 跑在 Cloudflare 免费套餐上 · 零服务器 · 零费用**

[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-F38020?logo=cloudflare&logoColor=white)](https://pages.cloudflare.com/)
[![D1](https://img.shields.io/badge/D1-%E5%85%8D%E8%B4%B9%E9%A2%9D%E5%BA%A6-2563eb)](https://developers.cloudflare.com/d1/)
[![KV](https://img.shields.io/badge/KV-%E5%85%8D%E8%B4%B9%E9%A2%9D%E5%BA%A6-2563eb)](https://developers.cloudflare.com/kv/)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

[快速开始](#-5-分钟快速开始) · [安装教程](./docs/01-安装部署.md) · [报错排查](./docs/03-常见问题.md) · [目录结构](./docs/06-开发与目录结构.md)

</div>

![首页预览](./docs/preview-home.png)

---

## 📖 这是什么

一个可以长期自己用的**书签导航站**：左边分类、中间搜索、下面一片卡片，点开就是网站。
后台能增删改书签、导入 Chrome 书签、换壁纸、看关系图谱。

- 数据存放在**你自己的** Cloudflare D1 数据库里，不经过任何第三方；
- 服务器由 Cloudflare 免费提供，不用买 VPS、不用备案、不用绑卡；
- 只用 **2 个资源**：1 个 D1 数据库 + 1 个 KV 命名空间（**不需要 R2**）。

**适合**：想有一个自己的网址首页、又不想维护服务器的人。
**不适合**：日访问上万的高并发站点（免费额度顶不住，需要付费 Workers 或独立服务器）。

---

## ✨ 功能

| 功能 | 说明 |
| :--- | :--- |
| 📚 多级分类 | 分类可无限层级、一条书签可挂多个分类，支持「私有分类」（登录后才可见） |
| 🔍 即时搜索 | 站内模糊搜索 + 站外搜索快捷跳转 |
| 🎨 卡片外观 | 多套卡片风格、自定义壁纸、玻璃拟态、手机 1–4 列自适应 |
| 🔐 安全后台 | 密码登录（支持 PBKDF2 摘要存储）、HttpOnly 会话、CSRF 校验、单 IP + 全站双层登录限流、可选 Turnstile、改密码自动踢下线 |
| 📥 书签导入导出 | 导入 Chrome 书签 HTML / JSON；导出 JSON 备份，或导出 Netscape 书签文件直接导回浏览器收藏夹 |
| 🕸️ 关系图谱 | 后台力导向图，一眼看清分类与书签的归属关系 |
| ✍️ 访客投稿 | 可开关，投稿先进审核队列 |
| 🤖 AI 描述 | 可选接入 Workers AI / OpenAI 兼容接口自动写简介 |
| 🖼️ 图标代理 | 自带 `/api/icon` 抓 favicon + 边缘缓存，抓不到自动生成首字母图，不出现破图 |
| 🔗 链接体检 | 国外 + 国内双视角探测，自动标红确认死链，后台可批量删除 / 移动 / 忽略 |
| 🛡️ 故障兜底 | 数据库抖动时自动重试并返回上次正常页面，不直接甩 500 |

---

## 🚀 5 分钟快速开始

> 完整图文步骤见 **[docs/01-安装部署.md](./docs/01-安装部署.md)**，每一步都写了「点哪里、填什么、怎么确认成功」。

1. **代码进 GitHub**：Fork 本仓库，或把项目文件夹推送到自己的仓库（根目录必须直接是 `functions/`、`public/`）。
2. **建 D1**：`存储和数据库 → D1 → 创建`，名称 `iori-nav-db`。
3. **建 KV**：`存储和数据库 → Workers KV → 创建`，名称 `iori-nav-auth`。
4. **建 Pages**：`Workers 和 Pages → 创建 → Pages → 连接 Git`；构建命令留空，输出目录填 `public`。**必须是 Pages，不是 Workers。**
5. **加绑定**：`设置 → 绑定`，加 `NAV_DB → iori-nav-db`、`NAV_AUTH → iori-nav-auth`。
6. **加变量**：`设置 → 变量和密钥`，加 `ADMIN_USERNAME`、`ADMIN_PASSWORD`。
7. **重新部署**：`部署 → 最新一条 → ⋯ → 重新部署`（不改这一步，绑定和变量不生效）。
8. **登录后台**：打开 `https://你的项目名.pages.dev/admin`，先建分类再加书签。

---

## 📚 文档索引

| 文档 | 内容 |
| :--- | :--- |
| [01 · 安装部署](./docs/01-安装部署.md) | 从零到上线的 9 个步骤、界面路径、成功标志、首次配置 |
| [02 · 绑定与变量](./docs/02-绑定与变量.md) | `NAV_DB` / `NAV_AUTH` / `CANONICAL_HOST` / AI 等全部配置项 |
| [03 · 常见问题](./docs/03-常见问题.md) | 报错速查表、占位符、限流、图标、自定义域名、AI 失败、导出 |
| [04 · 数据备份与恢复](./docs/04-数据备份与恢复.md) | D1 Time Travel、后台导出、WebDAV、迁移换机 |
| [05 · 额度与性能](./docs/05-额度与性能.md) | 免费额度上限、1101/1102 的真实原因、能撑多少访问量 |
| [06 · 开发与目录结构](./docs/06-开发与目录结构.md) | 目录说明、本地开发、测试命令、代码分层 |
| [07 · 优化说明与回滚](./docs/07-优化说明与回滚.md) | 相对上游做了哪些改动、如何回滚、图标迁移 SQL |
| [08 · 上游原版说明](./docs/08-上游原版README.md) | 原项目 README 存档 |
| [09 · 多分类与链接体检](./docs/09-多分类与链接体检.md) | 多分类数据模型、体检判定规则、后台批量处置 |
| [CHANGELOG](./CHANGELOG.md) | 版本与改动记录 |

---

## 🗂 目录结构

```
functions/                 Cloudflare Pages Functions（后端）
  api/                     书签、分类、设置、图标代理、导入导出等接口
  admin/                   后台登录与后台页面
  lib/                     建表迁移、限流、渲染、工具函数
public/                    静态站点（HTML / CSS / JS / 图标）
docs/                      中文文档 + README 预览图
extension/                 Chrome 书签同步扩展
scripts/                   版本号刷新、语法检查等工具脚本
test/                      Node 单元测试
e2e/                       Playwright 端到端测试
image/ other/              历史截图素材（不参与运行）
wrangler.example.toml      本地开发配置模板
```

---

## 🧯 一句话排错

| 现象 | 去哪看 |
| :--- | :--- |
| 首页显示 `{{HEADING_TEXT}}` | 项目建成了 Worker，见 [03 · 常见问题](./docs/03-常见问题.md) |
| `/admin` 提示「限流服务暂时不可用」 | `NAV_DB` 没绑或改完没重新部署 |
| 首页 500 / 1101 / 522 | 看 [05 · 额度与性能](./docs/05-额度与性能.md) |
| 卡片只有首字母没有图标 | 访问 `你的域名/api/icon?url=站点域名` 自查 |
| 想只用自定义域名 | 加变量 `CANONICAL_HOST`，见 [02 · 绑定与变量](./docs/02-绑定与变量.md) |

---

## 🙏 致谢与许可

本项目基于 [jy02739244/iori-nav](https://github.com/jy02739244/iori-nav) 搭建与改造，遵循原仓库 **MIT License**。

相对上游的改动（D1 重试、故障兜底、环境变量登录、自建图标代理、域名统一跳转）见 [07 · 优化说明与回滚](./docs/07-优化说明与回滚.md)。

<div align="center">

如果这个项目帮你省下了折腾服务器的时间，欢迎点个 ⭐ Star。

</div>

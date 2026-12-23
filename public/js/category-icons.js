/**
 * 自动生成，请勿手改。
 * 源文件: functions/lib/category-icons.js
 * 由 scripts/update-versions.js 同步生成
 */
(function (global) {
// functions/lib/category-icons.js
// 分类图标库（离线内置，唯一数据源）。
// 前台 public/js/category-icons.js 由 scripts/update-versions.js 从此文件同步生成，请勿手改前台副本。
//
// 约定：
// - 每个图标是一组 24x24 直线图形（stroke=currentColor），用 path 的 d 描述。
// - group 决定图标选择器的分组标签；keywords 用于搜索（中英文都写）。
// - 分类表 category.icon 存 key（如 'game'），为空时按分类名关键词自动匹配。
// - 历史 key 一律保留，新增只追加，保证已设置的图标不会因为升级丢失。

/** 图标选择器的分组（顺序即展示顺序） */
const CATEGORY_ICON_GROUPS = [
  { key: 'common', label: '常用' },
  { key: 'file', label: '文件' },
  { key: 'media', label: '影音' },
  { key: 'web', label: '网络' },
  { key: 'dev', label: '开发' },
  { key: 'work', label: '办公' },
  { key: 'life', label: '生活' },
  { key: 'fun', label: '娱乐' },
  { key: 'system', label: '系统' },
];

const CATEGORY_ICONS = {
  // ===== 常用 =====
  auto: { label: '自动（按名称匹配）', group: 'common', keywords: '自动 auto 智能匹配', paths: [] },
  tag: { label: '分类 / 标签', group: 'common', keywords: '标签 分类 标记 tag label', paths: ['M4 12.5V5h7.5L21 14.5 14.5 21z', 'M7.5 8h.01'] },
  grid: { label: '总览 / 应用', group: 'common', keywords: '总览 网格 应用 全部 grid apps', paths: ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'] },
  list: { label: '列表', group: 'common', keywords: '列表 清单 目录 list', paths: ['M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'] },
  star: { label: '收藏', group: 'common', keywords: '收藏 星标 评分 star fav', paths: ['M12 3.5l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6L3.3 9.9l6-.9z'] },
  heart: { label: '喜欢', group: 'common', keywords: '喜欢 爱心 点赞 heart like', paths: ['M12 20s-8-4.7-8-9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 3.5C20 15.3 12 20 12 20z'] },
  fire: { label: '热门', group: 'common', keywords: '热门 热榜 火 hot fire', paths: ['M12 21c4 0 6-2.7 6-6 0-4-4-6-4-11-3 2-4 4-4 6-1-1-1.5-2-1.5-3-2 2-2.5 4-2.5 6 0 5 2 8 6 8z'] },
  sparkle: { label: '精选', group: 'common', keywords: '精选 亮点 新 sparkle new', paths: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'] },
  bolt: { label: '加速 / 高速', group: 'common', keywords: '加速 快速 闪电 速度 bolt fast', paths: ['M13 3L5 14h6l-1 7 8-11h-6z'] },
  clock: { label: '时钟 / 最近', group: 'common', keywords: '时钟 时间 最近 clock time', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 8v4l3 2'] },
  calendar: { label: '日历', group: 'common', keywords: '日历 日期 计划 calendar date', paths: ['M4 6h16v14H4z', 'M4 10h16M8 3v4M16 3v4'] },
  search: { label: '搜索', group: 'common', keywords: '搜索 查找 检索 search find', paths: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.2-4.2'] },
  link: { label: '链接', group: 'common', keywords: '链接 网址 外链 link url', paths: ['M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1', 'M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1'] },
  plus: { label: '新增', group: 'common', keywords: '新增 添加 加号 plus add', paths: ['M12 5v14M5 12h14'] },
  check: { label: '完成', group: 'common', keywords: '完成 勾选 通过 check done', paths: ['M5 13l4 4L19 7'] },
  compass: { label: '发现', group: 'common', keywords: '发现 探索 指南针 compass discover', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M15.5 8.5l-2 5-5 2 2-5z'] },
  pin: { label: '置顶', group: 'common', keywords: '置顶 图钉 固定 pin top', paths: ['M9 3h6l-1 5 3 3v2H7v-2l3-3z', 'M12 13v8'] },
  bookmark: { label: '书签', group: 'common', keywords: '书签 收藏 标记 bookmark', paths: ['M6 4h12v17l-6-4-6 4z'] },

  // ===== 文件 =====
  file: { label: '文件', group: 'file', keywords: '文件 file', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'] },
  'file-text': { label: '文本文档', group: 'file', keywords: '文本 文档 txt md doc', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 12h6M9 16h4'] },
  'file-code': { label: '代码文件', group: 'file', keywords: '代码 脚本 json js file-code', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M10 12l-2 2 2 2M14 12l2 2-2 2'] },
  'file-image': { label: '图片文件', group: 'file', keywords: '图片 照片 png jpg file-image', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M9 17l2.5-2.5 2 2 1.5-1.5', 'M10 12h.01'] },
  'file-audio': { label: '音频文件', group: 'file', keywords: '音频 声音 音乐 mp3 file-audio', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M10 18v-5l4-1v5', 'M8.5 18.2a1.5 1.5 0 1 0 3 0'] },
  'file-video': { label: '视频文件', group: 'file', keywords: '视频 影片 mp4 file-video', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M10 12l4 2.5-4 2.5z'] },
  'file-archive': { label: '压缩包', group: 'file', keywords: '压缩 压缩包 zip rar archive', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M10 3v2M12 5v2M10 7v2M12 9v2', 'M9 14h6'] },
  'file-sheet': { label: '表格文件', group: 'file', keywords: '表格 excel csv 表 sheet', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M7 12h10v8H7zM7 15h10M11 12v8'] },
  'file-slides': { label: '演示文件', group: 'file', keywords: '演示 ppt 幻灯片 slides', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4', 'M8 12h8v6H8z', 'M12 18v2'] },
  files: { label: '多文件', group: 'file', keywords: '多文件 文件组 files', paths: ['M8 3h7l4 4v12H8z', 'M15 3v4h4', 'M5 7v14h11'] },
  folder: { label: '文件夹', group: 'file', keywords: '文件夹 目录 folder dir', paths: ['M3 6h6l2 2h10v11H3z'] },
  'folder-open': { label: '打开文件夹', group: 'file', keywords: '打开 文件夹 目录 folder-open', paths: ['M3 6h6l2 2h10v3H7l-4 8z'] },
  'folder-plus': { label: '新建文件夹', group: 'file', keywords: '新建 文件夹 folder-plus', paths: ['M3 6h6l2 2h10v11H3z', 'M12 12v5M9.5 14.5h5'] },
  archive: { label: '归档', group: 'file', keywords: '归档 存档 收纳 archive', paths: ['M3 5h18v4H3z', 'M5 9v11h14V9', 'M10 13h4'] },
  box: { label: '盒子 / 包裹', group: 'file', keywords: '盒子 包裹 收纳 box', paths: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M4 7.5l8 4.5 8-4.5M12 12v9'] },
  inbox: { label: '收件箱', group: 'file', keywords: '收件箱 待处理 inbox', paths: ['M4 13h4l2 3h4l2-3h4', 'M4 13l2-8h12l2 8v7H4z'] },
  clipboard: { label: '剪贴板', group: 'file', keywords: '剪贴板 粘贴 clipboard', paths: ['M9 4h6v3H9z', 'M8 5H6v16h12V5h-2', 'M9 12h6M9 16h4'] },
  print: { label: '打印', group: 'file', keywords: '打印 输出 print', paths: ['M7 8V4h10v4', 'M5 8h14v7H5z', 'M8 15h8v5H8z'] },
  save: { label: '保存', group: 'file', keywords: '保存 存档 save', paths: ['M5 4h11l3 3v13H5z', 'M8 4v5h7V4M8 20v-6h8v6'] },
  book: { label: '书籍 / 资料', group: 'file', keywords: '书 书籍 资料 学习 book', paths: ['M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 3v18'] },
  'book-open': { label: '打开的书', group: 'file', keywords: '读书 打开 书 book-open', paths: ['M12 6c2-1.5 4.5-2 8-2v13c-3.5 0-6 .5-8 2-2-1.5-4.5-2-8-2V4c3.5 0 6 .5 8 2z', 'M12 6v13'] },
  note: { label: '笔记', group: 'file', keywords: '笔记 便签 note memo', paths: ['M6 3h9l4 4v14H6z', 'M15 3v4h4M9 12h7M9 16h5'] },
  notebook: { label: '笔记本', group: 'file', keywords: '笔记本 手账 notebook', paths: ['M7 4h12v16H7z', 'M7 8H5M7 12H5M7 16H5', 'M10 9h6M10 13h4'] },

  // ===== 影音 =====
  film: { label: '影视', group: 'media', keywords: '影视 电影 影片 film movie', paths: ['M4 5h16v14H4zM4 9h16M4 15h16M9 5v14M15 5v14'] },
  play: { label: '视频播放', group: 'media', keywords: '播放 视频 在线看 play video', paths: ['M4 5h16v14H4z', 'M10 9l6 3-6 3z'] },
  music: { label: '音乐', group: 'media', keywords: '音乐 歌曲 music song', paths: ['M9 18V6l10-2v12', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'] },
  live: { label: '直播', group: 'media', keywords: '直播 live stream', paths: ['M4 8h16v9H4zM8 21h8M12 17v4', 'M12 5a1 1 0 1 0 0-2 1 1 0 0 0 0 2z'] },
  video: { label: '摄像机', group: 'media', keywords: '视频 拍摄 录像 video', paths: ['M3 6h12v12H3z', 'M15 10l6-3v10l-6-3z'] },
  mic: { label: '麦克风', group: 'media', keywords: '麦克风 录音 语音 mic record', paths: ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z', 'M5 11a7 7 0 0 0 14 0M12 18v3'] },
  headphones: { label: '耳机', group: 'media', keywords: '耳机 听歌 音频 headphones', paths: ['M4 14v-2a8 8 0 0 1 16 0v2', 'M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z'] },
  radio: { label: '电台', group: 'media', keywords: '电台 广播 收音机 radio', paths: ['M4 9h16v11H4z', 'M8 9l10-5', 'M12 13a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', 'M17 12h.01'] },
  tv: { label: '电视', group: 'media', keywords: '电视 电视盒 tv', paths: ['M3 7h18v12H3z', 'M9 3l3 4 3-4'] },
  clapper: { label: '场记板', group: 'media', keywords: '场记 拍片 影视制作 clapper', paths: ['M3 8h18v11H3z', 'M3 8l2-4h4l-2 4M11 8l2-4h4l-2 4'] },
  subtitles: { label: '字幕', group: 'media', keywords: '字幕 台词 subtitles', paths: ['M3 6h18v12H3z', 'M7 12h4M7 15h6M14 12h3'] },
  speaker: { label: '音箱', group: 'media', keywords: '音箱 喇叭 声音 speaker', paths: ['M6 9h3l4-3v12l-4-3H6z', 'M16 9a4 4 0 0 1 0 6'] },
  disc: { label: '唱片', group: 'media', keywords: '唱片 专辑 光盘 disc cd', paths: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'] },
  images: { label: '图集', group: 'media', keywords: '图集 相册 图片组 images gallery', paths: ['M4 7h10v12H4z', 'M8 4h12v12'] },
  image: { label: '图片', group: 'media', keywords: '图片 图像 照片 image photo', paths: ['M3 5h18v14H3z', 'M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM21 16l-5-5-9 8'] },
  camera: { label: '摄影', group: 'media', keywords: '摄影 相机 拍照 camera', paths: ['M3 8h4l2-3h6l2 3h4v11H3z', 'M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'] },
  design: { label: '设计 / 素材', group: 'media', keywords: '设计 素材 创意 design', paths: ['M12 3a9 9 0 0 0 0 18h2a2 2 0 0 0 0-4h-2a2 2 0 0 1 0-4h4a3 3 0 0 0 3-3 7 7 0 0 0-7-7z', 'M7.5 10h.01M10 7h.01M14 7h.01'] },
  palette: { label: '调色板', group: 'media', keywords: '调色 配色 颜色 palette color', paths: ['M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 0-4H12a2 2 0 0 1 0-4h3.5A4.5 4.5 0 0 0 20 8.5 5.5 5.5 0 0 0 12 3z', 'M8 8h.01M12 7h.01M16 9h.01'] },
  brush: { label: '画笔', group: 'media', keywords: '画笔 绘画 涂鸦 brush paint', paths: ['M14 4l6 6-9 9H6v-5z', 'M6 18c-1.2 0-2 1-2 3 2 0 3.2-.8 3-3'] },

  // ===== 网络 =====
  globe: { label: '网站 / 网络', group: 'web', keywords: '网站 网络 全球 globe web', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18', 'M12 3c2.5 2.4 3.8 5.5 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.5-3.8-9S9.5 5.4 12 3z'] },
  browser: { label: '浏览器', group: 'web', keywords: '浏览器 网页 browser', paths: ['M3 5h18v14H3z', 'M3 9h18', 'M6 7h.01M8.5 7h.01'] },
  wifi: { label: '无线网络', group: 'web', keywords: '无线 网络 信号 wifi', paths: ['M4 9a12 12 0 0 1 16 0', 'M7 12.5a8 8 0 0 1 10 0', 'M10 16a4 4 0 0 1 4 0', 'M12 19h.01'] },
  signal: { label: '信号 / 网速', group: 'web', keywords: '信号 强度 网速 signal', paths: ['M4 20v-4M9 20v-8M14 20v-12M19 20V4'] },
  server: { label: '服务器', group: 'web', keywords: '服务器 vps 主机 运维 server', paths: ['M4 4h16v6H4zM4 14h16v6H4z', 'M7 7h.01M7 17h.01'] },
  cloud: { label: '云服务', group: 'web', keywords: '云 云服务 云盘 部署 cloud', paths: ['M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.5 3.5 0 0 1 18 18z'] },
  database: { label: '数据库', group: 'web', keywords: '数据库 数据 db database', paths: ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'] },
  download: { label: '下载 / 网盘', group: 'web', keywords: '下载 网盘 资源 download', paths: ['M12 4v10m0 0l4-4m-4 4l-4-4M4 17v3h16v-3'] },
  upload: { label: '上传', group: 'web', keywords: '上传 提交 upload', paths: ['M12 16V5m0 0l-4 4m4-4l4 4', 'M4 18v2h16v-2'] },
  share: { label: '分享', group: 'web', keywords: '分享 转发 share', paths: ['M15 5l5 5-5 5', 'M20 10H9a4 4 0 0 0-4 4v5'] },
  rss: { label: '订阅 / RSS', group: 'web', keywords: '订阅 rss 博客 feed', paths: ['M5 4a15 15 0 0 1 15 15', 'M5 11a8 8 0 0 1 8 8', 'M6 19h.01'] },
  mail: { label: '邮箱', group: 'web', keywords: '邮箱 邮件 mail email', paths: ['M3 6h18v12H3z', 'M3 7l9 6 9-6'] },
  'mail-open': { label: '打开邮件', group: 'web', keywords: '邮件 已读 mail-open', paths: ['M3 10l9-6 9 6v10H3z', 'M3 10l9 6 9-6'] },
  chat: { label: '聊天 / 社交', group: 'web', keywords: '聊天 社交 群 chat', paths: ['M4 5h16v10H9l-5 4z'] },
  forum: { label: '论坛', group: 'web', keywords: '论坛 社区 讨论 forum bbs', paths: ['M4 5h16v10H10l-6 4z', 'M8 9h8M8 12h5'] },
  news: { label: '新闻 / 资讯', group: 'web', keywords: '新闻 资讯 博客 rss news', paths: ['M4 5h13v14H4zM17 9h3v8a2 2 0 0 1-3 0z', 'M7 9h7M7 12h7M7 15h4'] },
  network: { label: '网络节点', group: 'web', keywords: '节点 网络 拓扑 network node', paths: ['M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M12 8v4M12 12H7v4M12 12h5v4'] },

  // ===== 开发 =====
  code: { label: '代码', group: 'dev', keywords: '代码 开发 编程 code dev', paths: ['M9 8l-4 4 4 4M15 8l4 4-4 4M13 5l-2 14'] },
  terminal: { label: '终端', group: 'dev', keywords: '终端 命令行 shell terminal', paths: ['M3 5h18v14H3z', 'M7 10l2 2-2 2M12 14h4'] },
  'git-branch': { label: '分支', group: 'dev', keywords: '分支 git 版本 branch', paths: ['M6 8v10a3 3 0 0 0 3 3h6', 'M6 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM17 13a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM17 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M17 8v5'] },
  'git-merge': { label: '合并', group: 'dev', keywords: '合并 git merge', paths: ['M7 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM7 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM17 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M7 8v8M9 18c4 0 6-2 6-6'] },
  bug: { label: '缺陷 / 调试', group: 'dev', keywords: 'bug 缺陷 漏洞 调试 debug', paths: ['M8 7h8v7a4 4 0 0 1-8 0z', 'M8 10H4M20 10h-4M8 14l-3 1M16 14l3 1M9 4l1.5 3M15 4l-1.5 3M9 19l-1 2M15 19l1 2'] },
  container: { label: '容器', group: 'dev', keywords: '容器 docker 镜像 container', paths: ['M4 8h16v8H4z', 'M8 8v8M12 8v8M16 8v8'] },
  cpu: { label: '处理器', group: 'dev', keywords: 'cpu 芯片 处理器 chip', paths: ['M7 7h10v10H7z', 'M10 10h4v4h-4z', 'M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4'] },
  robot: { label: '机器人 / 自动化', group: 'dev', keywords: '机器人 bot 自动 robot', paths: ['M6 8h12v9H6z', 'M9 12h.01M15 12h.01M12 4v4M9 20v-3M15 20v-3'] },
  ai: { label: 'AI / 智能', group: 'dev', keywords: 'ai 人工智能 智能 gpt 模型 model', paths: ['M8 8h8v8H8z', 'M12 3v3M12 18v3M3 12h3M18 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'] },
  puzzle: { label: '插件 / 扩展', group: 'dev', keywords: '插件 扩展 拼图 plugin extension', paths: ['M10 4a2 2 0 1 1 4 0v1h3v4h1a2 2 0 1 1 0 4h-1v4h-4v-1a2 2 0 1 0-4 0v1H5v-4H4a2 2 0 1 1 0-4h1V5h4z'] },
  plug: { label: '接口 / 连接', group: 'dev', keywords: '接口 插件 api 连接 plug', paths: ['M9 3v5M15 3v5', 'M7 8h10v3a5 5 0 0 1-10 0z', 'M12 16v5'] },
  function: { label: '函数 / 公式', group: 'dev', keywords: '函数 公式 数学 function math', paths: ['M6 20c2 0 3-1 3.5-4l1.5-8C11.5 5 12.5 4 14 4h2', 'M7 12h8'] },
  asterisk: { label: '正则 / 通配', group: 'dev', keywords: '正则 通配 星号 regex wildcard', paths: ['M12 4v16M4.5 8l15 8M19.5 8l-15 8'] },
  package: { label: '包管理', group: 'dev', keywords: '包 npm 依赖 package module', paths: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M4 7.5l8 4.5 8-4.5M12 12v9', 'M9 5.5l8 4.5'] },

  // ===== 办公 =====
  tool: { label: '工具 / 效率', group: 'work', keywords: '工具 效率 软件 tool', paths: ['M14.5 4.5a4 4 0 1 0 5 5L20 9l-1-1', 'M14.5 4.5L9 10v4h4l5.5-5.5'] },
  briefcase: { label: '工作 / 项目', group: 'work', keywords: '工作 项目 商务 briefcase work', paths: ['M4 8h16v11H4z', 'M9 8V5h6v3M4 13h16'] },
  'chart-bar': { label: '柱状图', group: 'work', keywords: '图表 统计 柱状图 chart bar', paths: ['M4 4v16h16', 'M8 20v-6M12 20v-9M16 20v-4'] },
  'chart-pie': { label: '饼图', group: 'work', keywords: '饼图 占比 chart pie', paths: ['M12 3a9 9 0 1 0 9 9h-9z', 'M12 3v9h9'] },
  'chart-line': { label: '折线图', group: 'work', keywords: '折线 趋势 增长 chart line', paths: ['M4 4v16h16', 'M7 15l4-4 3 3 5-6'] },
  target: { label: '目标', group: 'work', keywords: '目标 靶心 计划 target goal', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z', 'M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z'] },
  kanban: { label: '看板', group: 'work', keywords: '看板 项目 任务板 kanban board', paths: ['M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v6h-4z'] },
  tasks: { label: '任务清单', group: 'work', keywords: '任务 待办 清单 tasks todo', paths: ['M4 6h10M4 12h10M4 18h10', 'M16 6l2 2 3-3M16 17l2 2 3-3'] },
  send: { label: '发送', group: 'work', keywords: '发送 提交 send', paths: ['M21 3L3 11l7 3 3 7z', 'M10 14l4-4'] },
  users: { label: '团队', group: 'work', keywords: '团队 用户组 成员 users team', paths: ['M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M2 20c0-3.3 2.7-5 6-5s6 1.7 6 5', 'M16 5.5a3 3 0 0 1 0 5.5M18 20c0-2.2-.8-3.8-2-4.8'] },
  user: { label: '个人 / 账号', group: 'work', keywords: '个人 用户 账号 user account', paths: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c0-4 3.6-6 8-6s8 2 8 6'] },
  building: { label: '公司 / 机构', group: 'work', keywords: '公司 企业 机构 大楼 building company', paths: ['M5 21V4h9v17', 'M14 9h5v12', 'M8 8h3M8 12h3M8 16h3M17 13h.01M17 17h.01'] },
  'id-card': { label: '名片 / 身份', group: 'work', keywords: '名片 身份 证件 id card', paths: ['M3 6h18v12H3z', 'M7 15c0-1.7 1.3-2.5 3-2.5s3 .8 3 2.5', 'M10 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3', 'M15 10h4M15 14h3'] },
  invoice: { label: '票据 / 账单', group: 'work', keywords: '发票 账单 收据 invoice bill', paths: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6M9 12h6M9 16h3'] },
  calculator: { label: '计算器', group: 'work', keywords: '计算器 计算 财务 calculator', paths: ['M6 3h12v18H6z', 'M9 7h6v3H9z', 'M9 14h.01M12 14h.01M15 14h.01M9 17h.01M12 17h.01M15 17h.01'] },
  megaphone: { label: '公告 / 推广', group: 'work', keywords: '公告 推广 喇叭 megaphone announce', paths: ['M4 10v4h3l9 4V6L7 10z', 'M7 14v5', 'M19 9a3 3 0 0 1 0 6'] },
  award: { label: '荣誉', group: 'work', keywords: '荣誉 奖章 成就 award medal', paths: ['M12 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10z', 'M9 14l-2 7 5-3 5 3-2-7'] },
  presentation: { label: '演示', group: 'work', keywords: '演示 汇报 ppt presentation', paths: ['M3 4h18v11H3z', 'M12 15v4M8 21l4-2 4 2'] },
  edu: { label: '教育 / 课程', group: 'work', keywords: '教育 课程 学习 学校 edu course', paths: ['M3 8l9-4 9 4-9 4z', 'M7 10v5c0 1.7 2.2 3 5 3s5-1.3 5-3v-5'] },
  law: { label: '法律 / 政务', group: 'work', keywords: '法律 政务 政策 law', paths: ['M12 4v16M7 20h10', 'M6 8h12M9 8l-3 6h6zM15 8l-3 6h6z'] },

  // ===== 生活 =====
  home: { label: '家居 / 主页', group: 'life', keywords: '家居 主页 房子 home', paths: ['M4 11l8-7 8 7v9H4z', 'M10 20v-6h4v6'] },
  food: { label: '美食', group: 'life', keywords: '美食 吃饭 菜谱 food', paths: ['M6 3v8a3 3 0 0 0 6 0V3M9 11v10', 'M17 3v18M17 8h3a2 2 0 0 0 0-4h-3z'] },
  coffee: { label: '咖啡', group: 'life', keywords: '咖啡 饮品 休息 coffee', paths: ['M5 8h11v6a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z', 'M16 9h2a2.5 2.5 0 0 1 0 5h-2', 'M4 21h14'] },
  cake: { label: '甜点 / 庆祝', group: 'life', keywords: '蛋糕 甜点 生日 cake', paths: ['M3 20h18v-6H3z', 'M6 14V9h12v5', 'M8 9V6M12 9V5M16 9V6'] },
  shop: { label: '购物', group: 'life', keywords: '购物 商城 商店 shop', paths: ['M5 8h14l-1.2 11H6.2z', 'M9 8V6a3 3 0 0 1 6 0v2'] },
  'shopping-cart': { label: '购物车', group: 'life', keywords: '购物车 下单 cart', paths: ['M3 4h2l3 10h9l3-7H6', 'M9 20a2 2 0 1 1 0-4 2 2 0 0 1 0 4z', 'M17 20a2 2 0 1 1 0-4 2 2 0 0 1 0 4z'] },
  'shopping-bag': { label: '购物袋', group: 'life', keywords: '购物袋 商店 bag', paths: ['M5 9h14v10H5z', 'M9 9V7a3 3 0 0 1 6 0v2', 'M5 13h14'] },
  wallet: { label: '钱包 / 支付', group: 'life', keywords: '钱包 支付 账户 wallet', paths: ['M3 7h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 7V5a2 2 0 0 1 2-2h11M16 13h.01'] },
  bank: { label: '银行', group: 'life', keywords: '银行 金融 存款 bank', paths: ['M3 10l9-6 9 6', 'M5 10v8M9 10v8M15 10v8M19 10v8', 'M3 21h18'] },
  'credit-card': { label: '银行卡', group: 'life', keywords: '银行卡 信用卡 付费 card', paths: ['M3 7h18v10H3z', 'M3 11h18M7 15h3'] },
  car: { label: '汽车', group: 'life', keywords: '汽车 车 出行 car', paths: ['M4 16V12l2-5h12l2 5v4zM4 16h16', 'M7 16v2M17 16v2M7 12h10'] },
  plane: { label: '飞机', group: 'life', keywords: '飞机 航班 机票 plane flight', paths: ['M10 3c1 0 1.5.8 1.5 2v4l8 4v2l-8-2v4l3 2v2l-4-1-4 1v-2l3-2v-4l-8 2v-2l8-4V5c0-1.2.5-2 1.5-2z'] },
  train: { label: '火车 / 地铁', group: 'life', keywords: '火车 地铁 高铁 train', paths: ['M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2z', 'M5 9h14', 'M8 20l2-3M16 20l-2-3'] },
  bike: { label: '骑行', group: 'life', keywords: '骑行 自行车 运动 bike', paths: ['M6 20a3 3 0 1 1 0-6 3 3 0 0 1 0 6z', 'M18 20a3 3 0 1 1 0-6 3 3 0 0 1 0 6z', 'M9 17l3-7h4l2 7M9 10h4'] },
  map: { label: '地图 / 出行', group: 'life', keywords: '地图 导航 出行 map', paths: ['M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11z', 'M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'] },
  travel: { label: '旅行', group: 'life', keywords: '旅行 旅游 出发 travel', paths: ['M3 12l18-7-7 18-3-7z'] },
  bed: { label: '住宿', group: 'life', keywords: '住宿 酒店 床 bed hotel', paths: ['M3 18v-6h18v6', 'M3 12V7M21 18v3M3 18v3', 'M7 12V9h4v3'] },
  shirt: { label: '服饰', group: 'life', keywords: '服装 衣服 穿搭 shirt', paths: ['M8 4l4 2 4-2 3 4-3 2v10H8V8L5 6z'] },
  gift: { label: '礼物', group: 'life', keywords: '礼物 赠送 gift', paths: ['M3 9h18v4H3zM5 13v8h14v-8M12 9v12', 'M12 9C10 9 8 8 8 6a2 2 0 0 1 4 0zM12 9c2 0 4-1 4-3a2 2 0 0 0-4 0z'] },
  ticket: { label: '票券', group: 'life', keywords: '票 门票 优惠券 ticket', paths: ['M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z', 'M12 7v10'] },
  sun: { label: '晴天', group: 'life', keywords: '天气 晴 太阳 sun', paths: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'] },
  moon: { label: '夜间', group: 'life', keywords: '月亮 夜间 睡眠 moon night', paths: ['M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z'] },
  rain: { label: '雨天', group: 'life', keywords: '天气 雨 降雨 rain', paths: ['M7 14a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.5 3.5 0 0 1 18 14z', 'M8 18l-1 3M12 18l-1 3M16 18l-1 3'] },
  umbrella: { label: '雨伞', group: 'life', keywords: '雨伞 防护 umbrella', paths: ['M3 12a9 9 0 0 1 18 0z', 'M12 12v6a2 2 0 0 0 4 0'] },
  leaf: { label: '自然 / 环保', group: 'life', keywords: '自然 植物 环保 leaf eco', paths: ['M4 20c0-8 6-14 16-16 0 10-6 16-16 16z', 'M9 15l7-7'] },
  pet: { label: '宠物', group: 'life', keywords: '宠物 猫 狗 pet', paths: ['M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M8 19a4 4 0 0 1 8 0H8z'] },
  dumbbell: { label: '健身', group: 'life', keywords: '健身 哑铃 锻炼 gym', paths: ['M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10'] },
  sport: { label: '运动', group: 'life', keywords: '运动 体育 sport', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 3c3 3 3 15 0 18M3.5 9c3.5 1.5 13.5 1.5 17 0M3.5 15c3.5-1.5 13.5-1.5 17 0'] },
  medical: { label: '医疗 / 健康', group: 'life', keywords: '医疗 健康 医院 medical', paths: ['M12 4v16M4 12h16'] },
  pill: { label: '药品', group: 'life', keywords: '药 药品 医疗 pill', paths: ['M10 4l10 10-6 6L4 10z', 'M8.5 8.5l7 7'] },
  glasses: { label: '眼镜', group: 'life', keywords: '眼镜 视力 glasses', paths: ['M2 10h4M18 10h4', 'M7 17a4 4 0 1 1 0-8 4 4 0 0 1 0 8zM17 17a4 4 0 1 1 0-8 4 4 0 0 1 0 8z', 'M11 12h2'] },
  scissors: { label: '剪刀 / 手工', group: 'life', keywords: '剪刀 裁剪 手工 scissors', paths: ['M7 7l9 9M17 7l-9 9', 'M5 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0z', 'M5 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0z'] },
  watch: { label: '手表', group: 'life', keywords: '手表 时间 穿戴 watch', paths: ['M9 3h6l1 4H8zM8 17h8l-1 4H9z', 'M6 8h12v9H6z', 'M12 10v3l2 1'] },

  // ===== 娱乐 =====
  game: { label: '游戏', group: 'fun', keywords: '游戏 steam 主机 game', paths: ['M7 12h3m-1.5-1.5v3M15.5 11.5h.01M18 13.5h.01', 'M7 8h10a5 5 0 0 1 0 10H7a5 5 0 0 1 0-10z'] },
  smile: { label: '娱乐 / 趣味', group: 'fun', keywords: '娱乐 搞笑 趣味 梗 smile', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9 10h.01M15 10h.01M8.5 14.5a4.5 4.5 0 0 0 7 0'] },
  dice: { label: '骰子 / 随机', group: 'fun', keywords: '骰子 随机 抽签 dice random', paths: ['M4 4h16v16H4z', 'M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01'] },
  trophy: { label: '奖杯', group: 'fun', keywords: '奖杯 冠军 胜利 trophy', paths: ['M8 4h8v5a4 4 0 0 1-8 0z', 'M8 5H5v2a3 3 0 0 0 3 3M16 5h3v2a3 3 0 0 1-3 3', 'M12 13v4M10 17h4M8 21h8'] },
  mask: { label: '面具 / 剧', group: 'fun', keywords: '面具 戏剧 匿名 mask', paths: ['M4 7c2-1 4-1 8-1s6 0 8 1v5c0 4-4 7-8 7s-8-3-8-7z', 'M8 11h.01M16 11h.01', 'M9 15a4 4 0 0 0 6 0'] },
  ghost: { label: '幽灵', group: 'fun', keywords: '幽灵 鬼 神秘 ghost', paths: ['M6 21V9a6 6 0 0 1 12 0v12l-3-2-3 2-3-2z', 'M10 9h.01M14 9h.01'] },
  wand: { label: '魔法棒', group: 'fun', keywords: '魔法 特效 创意 wand magic', paths: ['M4 20l10-10', 'M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1z', 'M19 9l.7 1.3L21 11l-1.3.7L19 13l-.7-1.3L17 11l1.3-.7z'] },
  confetti: { label: '派对', group: 'fun', keywords: '派对 庆祝 彩带 confetti party', paths: ['M4 20l6-14 8 8z', 'M15 3l1 2M20 8l-2 1M18 4l1.5 1.5'] },
  guitar: { label: '乐器', group: 'fun', keywords: '乐器 吉他 音乐 guitar', paths: ['M15 4l5 5-3 3-5-5z', 'M12 7L6 13', 'M6 13a4 4 0 1 0 6 6 4 4 0 0 0-6-6z'] },

  // ===== 系统 =====
  gear: { label: '设置 / 系统', group: 'system', keywords: '设置 系统 配置 gear settings', paths: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 11.5 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 11a2 2 0 1 1 0 4z'] },
  lock: { label: '加密 / 隐私', group: 'system', keywords: '加密 隐私 锁 lock private', paths: ['M6 11h12v9H6z', 'M9 11V8a3 3 0 0 1 6 0v3'] },
  'lock-open': { label: '解锁 / 公开', group: 'system', keywords: '解锁 公开 unlock public', paths: ['M6 11h12v9H6z', 'M9 11V7a3 3 0 0 1 6 0', 'M12 15v2'] },
  shield: { label: '安全', group: 'system', keywords: '安全 防护 拦截 shield', paths: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'] },
  'shield-check': { label: '安全验证', group: 'system', keywords: '安全 验证 已保护 shield-check', paths: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M8.5 12l2.5 2.5 4.5-5'] },
  key: { label: '密钥', group: 'system', keywords: '密钥 密码 访问 key', paths: ['M14 4a5 5 0 1 0 3 8.9L20 16v3h-3l-2-2h-2l-1-1', 'M7 9h.01'] },
  fingerprint: { label: '指纹', group: 'system', keywords: '指纹 生物识别 fingerprint', paths: ['M6 11a6 6 0 0 1 12 0v3', 'M9 11a3 3 0 0 1 6 0v4', 'M12 11v6', 'M6 15v2M18 17v1'] },
  eye: { label: '可见 / 浏览', group: 'system', keywords: '可见 查看 浏览 eye view', paths: ['M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'] },
  'eye-off': { label: '隐藏', group: 'system', keywords: '隐藏 不可见 隐私 eye-off hide', paths: ['M3 3l18 18', 'M10 6.5A9 9 0 0 1 22 12a15 15 0 0 1-3 3.5M6 7.5A15 15 0 0 0 2 12s3.5 6 10 6c1.3 0 2.4-.2 3.4-.6', 'M9.5 9.5a3 3 0 0 0 4 4'] },
  alert: { label: '警告', group: 'system', keywords: '警告 注意 风险 alert warn', paths: ['M12 4l9 16H3z', 'M12 10v4M12 17h.01'] },
  info: { label: '信息', group: 'system', keywords: '信息 说明 info', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v5M12 8h.01'] },
  help: { label: '帮助', group: 'system', keywords: '帮助 疑问 支持 help', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7', 'M12 17h.01'] },
  power: { label: '开关 / 电源', group: 'system', keywords: '电源 开关 启动 power', paths: ['M12 4v7', 'M7.5 7a7 7 0 1 0 9 0'] },
  battery: { label: '电量', group: 'system', keywords: '电量 电池 battery', paths: ['M3 8h15v8H3z', 'M18 11h2v2h-2z', 'M6 11h4'] },
  bell: { label: '通知', group: 'system', keywords: '通知 提醒 铃铛 bell', paths: ['M6 16V10a6 6 0 0 1 12 0v6l2 2H4z', 'M10 20a2 2 0 0 0 4 0'] },
  filter: { label: '筛选', group: 'system', keywords: '筛选 过滤 filter', paths: ['M3 5h18l-7 8v6l-4 2v-8z'] },
  sliders: { label: '调节', group: 'system', keywords: '调节 参数 设置 sliders', paths: ['M4 6h16M4 12h16M4 18h16', 'M9 4v4M15 10v4M8 16v4'] },
  scan: { label: '扫描', group: 'system', keywords: '扫描 检测 scan', paths: ['M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4', 'M4 12h16'] },
  trash: { label: '回收站', group: 'system', keywords: '删除 回收站 垃圾 trash delete', paths: ['M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6'] },
  'log-in': { label: '登录', group: 'system', keywords: '登录 进入 login', paths: ['M10 4H5v16h5', 'M14 8l4 4-4 4M8 12h10'] },
  keyboard: { label: '键盘', group: 'system', keywords: '键盘 输入 keyboard', paths: ['M2 7h20v10H2z', 'M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10'] },
  mouse: { label: '鼠标', group: 'system', keywords: '鼠标 点击 mouse', paths: ['M6 7a6 6 0 0 1 12 0v10a6 6 0 0 1-12 0z', 'M12 4v6'] },
  monitor: { label: '显示器', group: 'system', keywords: '显示器 屏幕 桌面 monitor screen', paths: ['M3 5h18v11H3z', 'M9 20h6M12 16v4'] },
  smartphone: { label: '手机', group: 'system', keywords: '手机 移动端 smartphone phone', paths: ['M8 3h8v18H8z', 'M11 18h2'] },
  laptop: { label: '笔记本电脑', group: 'system', keywords: '笔记本 电脑 laptop', paths: ['M5 5h14v10H5z', 'M3 18h18l-1 2H4z'] },
  'hard-drive': { label: '硬盘 / 存储', group: 'system', keywords: '硬盘 存储 disk drive', paths: ['M4 4h16v16H4z', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 12h.01'] },
  bluetooth: { label: '蓝牙', group: 'system', keywords: '蓝牙 连接 bluetooth', paths: ['M7 7l10 10-5 4V3l5 4L7 17'] },
  usb: { label: 'USB', group: 'system', keywords: 'usb 接口 存储 usb', paths: ['M12 21V7', 'M8 11l4-4 4 4', 'M12 21a2 2 0 1 1 0-4 2 2 0 0 1 0 4z'] },
};

/** 图标 key 是否合法（'auto' 与空值表示按名称自动匹配） */
function normalizeCategoryIcon(value) {
  const key = String(value ?? '').trim();
  if (!key) return '';
  return Object.prototype.hasOwnProperty.call(CATEGORY_ICONS, key) ? key : '';
}

/**
 * 按关键词 / 分组筛选图标 key（选择器的搜索与分组浏览共用这一份逻辑）。
 * - group 为空表示全部分组
 * - query 为空表示当前分组内全部图标
 * - 「自动」始终排在第一位，方便随时切回自动匹配
 */
function searchCategoryIcons(query = '', group = '') {
  const keyword = String(query ?? '').trim().toLowerCase();
  const scope = String(group ?? '').trim();
  const keys = Object.keys(CATEGORY_ICONS).filter(key => {
    if (key === 'auto') return true;
    const icon = CATEGORY_ICONS[key];
    if (scope && icon.group !== scope) return false;
    if (!keyword) return true;
    const haystack = `${key} ${icon.label || ''} ${icon.keywords || ''}`.toLowerCase();
    return haystack.includes(keyword);
  });
  return keys;
}

// 分类名 → 图标 key 的关键词规则（没设自定义图标时使用）
const ICON_RULES = [
  [/(游戏|game|steam|switch|主机|掌机)/i, 'game'],
  [/(影视|电影|追剧|番剧|动漫|二次元|剧)/i, 'film'],
  [/(在线看|视频|播放|短片)/i, 'play'],
  [/(音乐|music|歌|电台|播客|podcast)/i, 'music'],
  [/(直播)/i, 'live'],
  [/(github|gitlab|git|代码|开发|编程|code|dev|技术|文档|mdn)/i, 'code'],
  [/(网盘|下载|资源|盘)/i, 'download'],
  [/(搜索|google|百度|必应|bing|引擎|检索)/i, 'search'],
  [/(ai|智能|gpt|模型|绘画)/i, 'ai'],
  [/(设计|素材|图库|icon|字体|配色|图片|摄影|相机)/i, 'design'],
  [/(工具|软件|效率|office|办公|系统)/i, 'tool'],
  [/(ip|代理|网络|加速|vpn|节点|机场|订阅|dns|梯子)/i, 'globe'],
  [/(云|cloudflare|vercel|部署|hosting)/i, 'cloud'],
  [/(安全|杀毒|隐私|加密|密码)/i, 'shield'],
  [/(购物|商城|淘宝|京东|买)/i, 'shop'],
  [/(钱包|支付|银行|理财|记账)/i, 'wallet'],
  [/(邮箱|邮件|mail)/i, 'mail'],
  [/(社交|聊天|论坛|社区|群)/i, 'chat'],
  [/(地图|出行|导航|旅行|机票|酒店)/i, 'map'],
  [/(新闻|资讯|博客|rss)/i, 'news'],
  [/(体育|运动|健身|球)/i, 'sport'],
  [/(美食|菜谱|外卖|吃)/i, 'food'],
  [/(学习|书|资料|教育|论文|学术|课程|笔记|考试)/i, 'book'],
  [/(医疗|健康|医院|药)/i, 'medical'],
  [/(法律|政务|政策|合同)/i, 'law'],
  [/(汽车|车)/i, 'car'],
  [/(家居|装修|房)/i, 'home'],
  [/(宠物|猫|狗)/i, 'pet'],
  [/(沙雕|搞笑|摸鱼|趣|梗|表情)/i, 'smile'],
  [/(服务器|vps|主机|运维)/i, 'server'],
];

/** 取分类图标 key：自定义优先，其次按名称关键词，最后回落标签图标 */
function pickCategoryIcon(name, customIcon = '') {
  const custom = normalizeCategoryIcon(customIcon);
  if (custom && custom !== 'auto') return custom;
  const text = String(name || '');
  for (const [pattern, key] of ICON_RULES) {
    if (pattern.test(text)) return key;
  }
  return 'tag';
}

/** 输出图标的 svg 字符串（离线内置路径，无需外链） */
function renderCategoryIconSvg(key, className = '') {
  const icon = CATEGORY_ICONS[key] || CATEGORY_ICONS.tag;
  const paths = icon.paths.map(d => `<path d="${d}"/>`).join('');
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

  global.IoriCategoryIcons = {
    CATEGORY_ICONS: CATEGORY_ICONS,
    CATEGORY_ICON_GROUPS: CATEGORY_ICON_GROUPS,
    ICON_RULES: ICON_RULES,
    normalizeCategoryIcon: normalizeCategoryIcon,
    searchCategoryIcons: searchCategoryIcons,
    pickCategoryIcon: pickCategoryIcon,
    renderCategoryIconSvg: renderCategoryIconSvg,
  };
})(typeof window !== 'undefined' ? window : globalThis);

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
// 约定：每个图标都是一组 24x24 直线图形（stroke=currentColor），用 path 的 d 描述。
// 分类表 category.icon 存 key（如 'game'），为空时按分类名关键词自动匹配。

const CATEGORY_ICONS = {
  auto: { label: '自动（按名称匹配）', paths: [] },
  game: { label: '游戏', paths: ['M7 12h3m-1.5-1.5v3M15.5 11.5h.01M18 13.5h.01', 'M7 8h10a5 5 0 0 1 0 10H7a5 5 0 0 1 0-10z'] },
  film: { label: '影视', paths: ['M4 5h16v14H4zM4 9h16M4 15h16M9 5v14M15 5v14'] },
  music: { label: '音乐', paths: ['M9 18V6l10-2v12', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'] },
  play: { label: '视频播放', paths: ['M4 5h16v14H4z', 'M10 9l6 3-6 3z'] },
  live: { label: '直播', paths: ['M4 8h16v9H4zM8 21h8M12 17v4', 'M12 5a1 1 0 1 0 0-2 1 1 0 0 0 0 2z'] },
  code: { label: '代码', paths: ['M9 8l-4 4 4 4M15 8l4 4-4 4M13 5l-2 14'] },
  terminal: { label: '终端', paths: ['M3 5h18v14H3z', 'M7 10l2 2-2 2M12 14h4'] },
  server: { label: '服务器', paths: ['M4 4h16v6H4zM4 14h16v6H4z', 'M7 7h.01M7 17h.01'] },
  cloud: { label: '云服务', paths: ['M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5 1.5A3.5 3.5 0 0 1 18 18z'] },
  database: { label: '数据库', paths: ['M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3z', 'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'] },
  browser: { label: '浏览器', paths: ['M3 5h18v14H3z', 'M3 9h18', 'M6 7h.01M8.5 7h.01'] },
  search: { label: '搜索', paths: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4.2-4.2'] },
  globe: { label: '网站 / 网络', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18', 'M12 3c2.5 2.4 3.8 5.5 3.8 9S14.5 18.6 12 21c-2.5-2.4-3.8-5.5-3.8-9S9.5 5.4 12 3z'] },
  link: { label: '链接', paths: ['M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1', 'M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1'] },
  book: { label: '学习 / 文档', paths: ['M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2zM8 3v18'] },
  note: { label: '笔记', paths: ['M6 3h9l4 4v14H6z', 'M15 3v4h4M9 12h7M9 16h5'] },
  file: { label: '文件', paths: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'] },
  shop: { label: '购物', paths: ['M5 8h14l-1.2 11H6.2z', 'M9 8V6a3 3 0 0 1 6 0v2'] },
  wallet: { label: '钱包 / 支付', paths: ['M3 7h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 7V5a2 2 0 0 1 2-2h11M16 13h.01'] },
  mail: { label: '邮箱', paths: ['M3 6h18v12H3z', 'M3 7l9 6 9-6'] },
  chat: { label: '社交 / 聊天', paths: ['M4 5h16v10H9l-5 4z'] },
  map: { label: '地图 / 出行', paths: ['M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11z', 'M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'] },
  news: { label: '新闻 / 资讯', paths: ['M4 5h13v14H4zM17 9h3v8a2 2 0 0 1-3 0z', 'M7 9h7M7 12h7M7 15h4'] },
  sport: { label: '运动', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 3c3 3 3 15 0 18M3.5 9c3.5 1.5 13.5 1.5 17 0M3.5 15c3.5-1.5 13.5-1.5 17 0'] },
  food: { label: '美食', paths: ['M6 3v8a3 3 0 0 0 6 0V3M9 11v10', 'M17 3v18M17 8h3a2 2 0 0 0 0-4h-3z'] },
  travel: { label: '旅行', paths: ['M3 12l18-7-7 18-3-7z'] },
  pet: { label: '宠物', paths: ['M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M8 19a4 4 0 0 1 8 0H8z'] },
  car: { label: '汽车', paths: ['M4 16V12l2-5h12l2 5v4zM4 16h16', 'M7 16v2M17 16v2M7 12h10'] },
  home: { label: '家居', paths: ['M4 11l8-7 8 7v9H4z', 'M10 20v-6h4v6'] },
  medical: { label: '医疗 / 健康', paths: ['M12 4v16M4 12h16'] },
  edu: { label: '教育 / 课程', paths: ['M3 8l9-4 9 4-9 4z', 'M7 10v5c0 1.7 2.2 3 5 3s5-1.3 5-3v-5'] },
  law: { label: '法律 / 政务', paths: ['M12 4v16M7 20h10', 'M6 8h12M9 8l-3 6h6zM15 8l-3 6h6z'] },
  lock: { label: '加密 / 隐私', paths: ['M6 11h12v9H6z', 'M9 11V8a3 3 0 0 1 6 0v3'] },
  shield: { label: '安全', paths: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'] },
  key: { label: '密钥', paths: ['M14 4a5 5 0 1 0 3 8.9L20 16v3h-3l-2-2h-2l-1-1', 'M7 9h.01'] },
  ai: { label: 'AI / 智能', paths: ['M8 8h8v8H8z', 'M12 3v3M12 18v3M3 12h3M18 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'] },
  design: { label: '设计 / 素材', paths: ['M12 3a9 9 0 0 0 0 18h2a2 2 0 0 0 0-4h-2a2 2 0 0 1 0-4h4a3 3 0 0 0 3-3 7 7 0 0 0-7-7z', 'M7.5 10h.01M10 7h.01M14 7h.01'] },
  image: { label: '图片', paths: ['M3 5h18v14H3z', 'M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM21 16l-5-5-9 8'] },
  camera: { label: '摄影', paths: ['M3 8h4l2-3h6l2 3h4v11H3z', 'M12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'] },
  download: { label: '下载 / 网盘', paths: ['M12 4v10m0 0l4-4m-4 4l-4-4M4 17v3h16v-3'] },
  tool: { label: '工具 / 效率', paths: ['M14.5 4.5a4 4 0 1 0 5 5L20 9l-1-1', 'M14.5 4.5L9 10v4h4l5.5-5.5'] },
  gear: { label: '设置 / 系统', paths: ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 11.5 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 11a2 2 0 1 1 0 4z'] },
  calendar: { label: '日历', paths: ['M4 6h16v14H4z', 'M4 10h16M8 3v4M16 3v4'] },
  clock: { label: '时钟', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 8v4l3 2'] },
  star: { label: '收藏', paths: ['M12 3.5l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6L3.3 9.9l6-.9z'] },
  heart: { label: '喜欢', paths: ['M12 20s-8-4.7-8-9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 3.5C20 15.3 12 20 12 20z'] },
  fire: { label: '热门', paths: ['M12 21c4 0 6-2.7 6-6 0-4-4-6-4-11-3 2-4 4-4 6-1-1-1.5-2-1.5-3-2 2-2.5 4-2.5 6 0 5 2 8 6 8z'] },
  bolt: { label: '加速 / 高速', paths: ['M13 3L5 14h6l-1 7 8-11h-6z'] },
  sparkle: { label: '精选', paths: ['M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'] },
  tag: { label: '分类 / 标签', paths: ['M4 12.5V5h7.5L21 14.5 14.5 21z', 'M7.5 8h.01'] },
  folder: { label: '文件夹', paths: ['M3 6h6l2 2h10v11H3z'] },
  grid: { label: '总览', paths: ['M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'] },
  list: { label: '列表', paths: ['M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'] },
  smile: { label: '娱乐 / 趣味', paths: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9 10h.01M15 10h.01M8.5 14.5a4.5 4.5 0 0 0 7 0'] },
};

/** 图标 key 是否合法（'auto' 与空值表示按名称自动匹配） */
function normalizeCategoryIcon(value) {
  const key = String(value ?? '').trim();
  if (!key) return '';
  return Object.prototype.hasOwnProperty.call(CATEGORY_ICONS, key) ? key : '';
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
    ICON_RULES: ICON_RULES,
    normalizeCategoryIcon: normalizeCategoryIcon,
    pickCategoryIcon: pickCategoryIcon,
    renderCategoryIconSvg: renderCategoryIconSvg,
  };
})(typeof window !== 'undefined' ? window : globalThis);

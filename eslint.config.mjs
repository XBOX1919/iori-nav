// eslint.config.mjs —— 扁平配置（ESLint 9）
//
// 目标不是「全绿洁癖」，而是拦住真正会出事的问题：未定义变量、重复键、不可达代码、
// 声明后从未使用的导入。风格类规则（缩进/引号/分号）交给 .editorconfig 与编辑器，
// 避免一次提交刷出几千行纯格式 diff。
import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/**',
      '.wrangler/**',
      '.husky/**',
      'docs/**',
      'public/css/**',
      'public/downloads/**',
      'public/js/vendor/**',
      'extension/**',
      'coverage/**',
    ],
  },
  js.configs.recommended,

  // 后端（Pages Functions）与 Node 脚本/测试
  {
    files: ['functions/**/*.js', 'scripts/**/*.mjs', 'test/**/*.mjs', '*.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.node,
        // Cloudflare Workers 运行时补充
        caches: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-control-regex': 'warn',
      'no-console': 'off',
    },
  },

  // 测试与 e2e：Node 里跑，但 page.evaluate/executeScript 里写的是浏览器代码，
  // 所以要同时给 Node 与浏览器两组全局（含扩展的 chrome.*）。
  {
    files: ['test/**/*.mjs', 'e2e/**/*.mjs', 'playwright.config.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.webextensions,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-console': 'off',
    },
  },

  // 生成测试数据的脚本是 ESM，其余构建脚本是 CommonJS
  {
    files: ['scripts/generate-test-data.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },

  // 构建脚本仍是 CommonJS（require / module.exports / __dirname）
  {
    files: ['scripts/**/*.js'],
    ignores: ['scripts/generate-test-data.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-console': 'off',
    },
  },

  // Playwright 端到端用例：Node 环境里跑，个别用例会读扩展的 chrome.* API
  {
    files: ['e2e/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.node,
        ...globals.webextensions,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-console': 'off',
    },
  },

  // 前端脚本：经典 <script>，多个文件通过 window 上的全局函数协作。
  // no-undef 降为 warning：跨文件全局（showMessage / fetchConfigs 等）是既有约定，
  // 改成 error 会一次性刷出几百条噪音，反而让真正的错误看不见。
  {
    files: ['public/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        Home: 'writable',
        IoriHome: 'writable',
        IoriAdmin: 'writable',
      },
    },
    rules: {
      'no-undef': 'warn',
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-console': 'off',
    },
  },
];

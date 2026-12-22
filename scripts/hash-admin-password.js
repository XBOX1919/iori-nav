#!/usr/bin/env node
/**
 * 生成后台密码摘要（ADMIN_PASSWORD_HASH / KV 里的 admin_password_hash）。
 *
 * 用法：
 *   node scripts/hash-admin-password.js '你的新密码'
 *   node scripts/hash-admin-password.js '你的新密码' --iterations 100000
 *   NEW_ADMIN_PASSWORD='你的新密码' node scripts/hash-admin-password.js
 *
 * 说明：
 * - 密码不进 shell 历史的前提下推荐用环境变量传参。
 * - 迭代次数默认 50000（Workers 上约几毫秒）。**免费计划 CPU 只有 10ms**，
 *   如果登录出现 1102（CPU 超限），把它降到 10000 重新生成即可。
 * - 摘要生成后，登录只认摘要：ADMIN_PASSWORD / admin_password 明文可以删掉，
 *   留着也不参与比对。
 */

const crypto = require('crypto');

const PREFIX = 'pbkdf2-sha256';
const DEFAULT_ITERATIONS = 50000;
const MIN_ITERATIONS = 10000;
const MAX_ITERATIONS = 500000;
const KEY_BYTES = 32;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let password = '';
  let iterations = DEFAULT_ITERATIONS;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--iterations' || arg === '-n') {
      const value = Number(args[i + 1]);
      if (!Number.isInteger(value)) fail('--iterations 需要一个整数');
      iterations = value;
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      console.log('用法: node scripts/hash-admin-password.js <密码> [--iterations 50000]');
      process.exit(0);
    } else if (arg.startsWith('--')) {
      fail(`未知参数: ${arg}`);
    } else if (!password) {
      password = arg;
    } else {
      fail('只接受一个密码参数（密码里有空格请用引号包起来）');
    }
  }

  if (!password) password = process.env.NEW_ADMIN_PASSWORD || '';
  if (!password) fail('缺少密码。用法: node scripts/hash-admin-password.js <密码>');
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    fail(`--iterations 需要在 ${MIN_ITERATIONS} 和 ${MAX_ITERATIONS} 之间`);
  }

  return { password, iterations };
}

// 弱密码提示：不影响生成，只提醒。上线后每 10 分钟最多只放 5 次尝试，
// 但密码本身太弱时，拿到 KV / 变量的人照样能离线撞。
function warnIfWeak(password) {
  const warnings = [];
  if (password.length < 12) warnings.push('长度不足 12 位');
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password)) warnings.push('建议大小写混合');
  if (!/[0-9]/.test(password)) warnings.push('建议包含数字');
  if (!/[^A-Za-z0-9]/.test(password)) warnings.push('建议包含符号');
  if (warnings.length > 0) {
    console.warn(`⚠ 密码偏弱：${warnings.join('、')}。后台只有单账号，建议用密码管理器生成 16 位以上随机串。`);
  }
}

function main() {
  const { password, iterations } = parseArgs(process.argv);
  warnIfWeak(password);

  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(password, salt, iterations, KEY_BYTES, 'sha256');
  const value = [
    PREFIX,
    iterations,
    salt.toString('base64'),
    hash.toString('base64'),
  ].join('$');

  console.log('');
  console.log('第 1 步：把下面这一整行保存成机密（二选一）');
  console.log('  · Pages → 设置 → 变量和密钥 → 新增 ADMIN_PASSWORD_HASH');
  console.log('  · KV (NAV_AUTH) → 新增键 admin_password_hash');
  console.log('');
  console.log(value);
  console.log('');
  console.log('第 2 步：改完重新部署（KV 方式立即生效，不用部署）。');
  console.log('第 3 步：确认能用新密码登录后，删除明文 ADMIN_PASSWORD / admin_password。');
  console.log('');
  console.log('注意：改了密码，所有已登录设备会自动掉线（会话绑定了凭据指纹）。');
  if (iterations > 20000) {
    console.log(`提示：当前迭代 ${iterations}，Workers 免费计划 CPU 只有 10ms，登录若报 1102 请用 --iterations 10000 重新生成。`);
  }
}

main();

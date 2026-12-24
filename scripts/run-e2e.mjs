#!/usr/bin/env node
/**
 * 端到端测试运行器。
 *
 * 为什么不直接用 Playwright 的 `webServer`：
 * 它会 `npm run dev -- ...` 启动，Windows 上只能杀掉 npm / cmd 这层包装，
 * 真正干活的是 node(wrangler) → workerd（还有 wrangler 的 worker 子进程）。
 * 这些孙进程杀不掉，会继续握着 stdout/stderr 管道，于是整套用例跑完、日志停在
 * `[73/73] ...`，汇总行和进程退出都被卡住（只能手动 kill）。
 *
 * 这里改成自己管：显式拉起 wrangler → 等端口就绪 → 跑 playwright → 无论成败
 * 都按「进程树」整棵回收（Windows 用 taskkill /T /F，POSIX 用进程组信号）。
 *
 * 用法：
 *   node scripts/run-e2e.mjs                # 跑全部
 *   node scripts/run-e2e.mjs --ui           # UI 模式（同样自管服务器）
 *   node scripts/run-e2e.mjs e2e/home.spec.mjs   # 只跑某个文件
 */
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';

// 端口与持久化目录和 playwright.config.mjs 用同一套环境变量，方便并行跑多组
const parsedPort = Number.parseInt(process.env.E2E_PORT ?? '', 10);
const port = parsedPort > 0 && parsedPort < 65536 ? parsedPort : 8799;
const baseUrl = `http://127.0.0.1:${port}`;
const persistTo = process.env.E2E_PERSIST_TO || '.wrangler/e2e-state';
// 服务端完整日志落盘：用例失败时 wrangler/workerd 的报错是排查线索，
// 只留在内存尾部会被截断，直接丢弃则偶发失败无法回溯。该目录已 gitignore。
const logDir = join(root, '.wrangler', 'logs');
const serverLogPath = join(logDir, `e2e-server-${port}.log`);
// wrangler pages dev 只认项目根的标准配置文件名，不支持 --config 指定别的路径
// （会报 "Pages does not support custom paths for the Wrangler configuration file"），
// 所以自动生成的那份也必须落在根目录。它在 .gitignore 里，不会进仓库。
const rootConfigPath = join(root, 'wrangler.toml');

const wranglerBin = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const playwrightBin = join(root, 'node_modules', '@playwright', 'test', 'cli.js');

/**
 * CI 上没有 wrangler.toml（它被 gitignore），这里从示例模板生成一份。
 * 占位 ID 换成全 0 的合法 UUID：本地模式下 D1 / KV 只用它做持久化命名，不连云端。
 * 已经是开发者自己的配置时什么都不做，避免覆盖真实 ID。
 */
function ensureWranglerConfig() {
  if (existsSync(rootConfigPath) || existsSync(join(root, 'wrangler.jsonc'))) return false;
  if (!existsSync(join(root, 'wrangler.example.toml'))) {
    throw new Error('找不到 wrangler.toml，也没有 wrangler.example.toml，无法启动本地服务');
  }
  const placeholder = '00000000-0000-0000-0000-000000000000';
  const config = readFileSync(join(root, 'wrangler.example.toml'), 'utf8')
    .replace('PASTE_YOUR_D1_DATABASE_ID_HERE', placeholder)
    .replace('PASTE_YOUR_KV_NAMESPACE_ID_HERE', placeholder);
  writeFileSync(rootConfigPath, config, 'utf8');
  console.log('[e2e] 仓库里没有 wrangler.toml，已按 wrangler.example.toml 生成一份占位配置（gitignored）');
  return true;
}

/**
 * 设置了 E2E_ADMIN_USER / E2E_ADMIN_PASS 时，把这对一次性测试凭据写进本次
 * 持久化目录的本地 KV（NAV_AUTH），带凭据的用例就不用再手工播种。
 * 键名与线上登录读取的一致（admin_username / admin_password），每次运行覆盖。
 * 两个变量都没设置时不写，相关用例按原有逻辑自动跳过。
 */
function seedTestCredentials() {
  const username = process.env.E2E_ADMIN_USER;
  const password = process.env.E2E_ADMIN_PASS;
  if (!username && !password) return;
  if (!username || !password) {
    throw new Error('E2E_ADMIN_USER 与 E2E_ADMIN_PASS 需要同时设置');
  }
  for (const [key, value] of [['admin_username', username], ['admin_password', password]]) {
    const result = spawnSync(
      process.execPath,
      [wranglerBin, 'kv', 'key', 'put', key, value, '--binding', 'NAV_AUTH', '--local', '--persist-to', persistTo],
      { cwd: root, encoding: 'utf8' }
    );
    if (result.status !== 0) {
      // 只报键名与输出末尾，不把凭据打进日志
      const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-3).join('\n');
      throw new Error(`写入本地测试管理员 KV 失败（${key}）：${detail || `退出码 ${result.status}`}`);
    }
  }
  console.log(`[e2e] 已把 E2E_ADMIN_USER / E2E_ADMIN_PASS 写入本地 KV（${persistTo}），带凭据的用例将启用`);
}

/** 整棵进程树回收：Windows 只能靠 taskkill /T，POSIX 用进程组信号。
 *  注意不能用裸 `taskkill`：精简过的环境里 PATH 可能不含 System32，spawnSync 会
 *  静默失败，服务器就成了没人管的遗留进程。 */
const taskkillPath = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');

function killTree(child, force = false) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (isWindows) {
    if (existsSync(taskkillPath)) {
      const result = spawnSync(taskkillPath, ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      if (result.status === 0) return;
    }
    child.kill('SIGKILL');
    return;
  }
  const signal = force ? 'SIGKILL' : 'SIGTERM';
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

async function waitForServer(server, tail) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`本地服务启动失败（退出码 ${server.exitCode}）：\n${tail()}`);
    }
    try {
      const response = await fetch(baseUrl, { redirect: 'manual' });
      // 首页 200 才算真的能用；3xx/5xx 说明 Functions 还没挂上
      if (response.status === 200) return;
    } catch {
      // 还没监听，继续等
    }
    await delay(500);
  }
  throw new Error(`等待 ${baseUrl} 就绪超时（180s）：\n${tail()}`);
}

function runPlaywright(extraArgs) {
  return new Promise(resolveExit => {
    const child = spawn(process.execPath, [playwrightBin, 'test', ...extraArgs], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, E2E_EXTERNAL_SERVER: '1' },
    });
    child.on('exit', code => resolveExit(code ?? 1));
    child.on('error', () => resolveExit(1));
  });
}

async function main() {
  const passthrough = process.argv.slice(2);

  if (!existsSync(wranglerBin)) throw new Error('未安装 wrangler，请先执行 npm ci');
  if (!existsSync(playwrightBin)) throw new Error('未安装 @playwright/test，请先执行 npm ci');
  ensureWranglerConfig();
  seedTestCredentials();

  const serverArgs = ['pages', 'dev', 'public', '--port', String(port), '--persist-to', persistTo];

  console.log(`[e2e] 启动本地服务：${baseUrl}（持久化目录 ${persistTo}）`);
  mkdirSync(logDir, { recursive: true });
  const logStream = createWriteStream(serverLogPath);
  const server = spawn(process.execPath, [wranglerBin, ...serverArgs], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    // POSIX 下单独成组，才能整组回收；Windows 交给 taskkill /T
    detached: !isWindows,
    windowsHide: true,
  });

  // 完整输出写日志文件，内存只留尾部用于启动失败/测试失败时直接打印
  let tailText = '';
  const ingest = chunk => {
    const text = chunk.toString();
    logStream.write(text);
    tailText = (tailText + text).slice(-8000);
  };
  server.stdout.on('data', ingest);
  server.stderr.on('data', ingest);
  const tail = () => tailText || '（服务没有输出日志）';

  let ready = false;
  let exitCode = 1;
  try {
    await waitForServer(server, tail);
    ready = true;
    console.log('[e2e] 服务就绪，开始执行用例');
    exitCode = await runPlaywright(passthrough);
  } catch (error) {
    console.error(`[e2e] ${error.message}`);
    exitCode = 1;
  } finally {
    killTree(server);
    // 给 wrangler 一点时间收尾 workerd，再强杀一次兜底
    await delay(500);
    killTree(server, true);
    // 等被回收进程的最后几行输出到达，再关闭文件流，避免日志尾部被截
    await delay(300);
    await new Promise(resolve => logStream.end(resolve));
  }

  // 用例失败（区别于服务根本没起来——那种情况上面已经打印过尾部）时，
  // 把服务端日志尾部和完整文件路径亮出来，偶发失败才有据可查
  if (exitCode !== 0 && ready) {
    console.error(`\n[e2e] 用例未全部通过，本地服务日志尾部（完整日志：${serverLogPath}）：\n${tail()}`);
  }

  console.log(`[e2e] 结束，退出码 ${exitCode}`);
  process.exit(exitCode);
}

main().catch(error => {
  console.error(`[e2e] 运行失败：${error.message}`);
  process.exit(1);
});

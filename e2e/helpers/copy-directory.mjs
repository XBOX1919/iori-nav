import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * 递归复制目录（含子目录与文件）。
 *
 * 刻意不用 `fs.cpSync(..., { recursive: true })`：本机 node 24.21.0 在 Windows 上
 * 走这条路径会直接让进程崩溃（退出码 0xC0000409 / -1073740791），表现是 Playwright
 * 报 `worker process exited unexpectedly`，整个用例 0ms 就没了、连堆栈都没有。
 * 实测逐条 readdir + copyFileSync 稳定，且 cpSync 带上 filter 也不崩（同样说明是
 * node 内部递归实现的问题），所以这里手写一份，本机与 CI 行为一致。
 */
export function copyDirectory(source, destination) {
  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to);
    else if (entry.isFile()) copyFileSync(from, to);
  }
}

/** 把仓库里的 `extension/` 复制到临时目录，便于用例就地改 manifest / 探测地址。 */
export function copyExtension(destination) {
  copyDirectory(path.resolve('extension'), destination);
  return destination;
}

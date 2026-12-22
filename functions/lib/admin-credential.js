// functions/lib/admin-credential.js
//
// 管理员凭据的读取、口令摘要与会话指纹。
//
// 为什么单独成模块：登录（admin/login.js）与会话校验（_middleware.js）必须
// 用同一份「当前凭据」判断。会话里存一份凭据指纹后，改密码（环境变量或 KV）
// 会让所有旧会话在下一次请求时自然失效，不用手动去 KV 删 session_ 键。
//
// 凭据优先级与登录保持一致：KV 覆盖 > 环境变量。
// 密码支持两种存储形态：
//   - ADMIN_PASSWORD / admin_password：明文（兼容旧部署）
//   - ADMIN_PASSWORD_HASH / admin_password_hash：PBKDF2-SHA256 摘要（推荐，
//     格式 pbkdf2-sha256$<迭代次数>$<盐 base64>$<摘要 base64>，用
//     `npm run hash-password` 生成）

const encoder = new TextEncoder();

export const PASSWORD_HASH_PREFIX = 'pbkdf2-sha256';

// 迭代次数上下限。上限防止有人写错把登录变成 CPU 黑洞；下限防止把摘要退化成
// 单次哈希。Workers 免费计划 CPU 只有 10ms，迭代次数给太高会直接 1102。
const MIN_PBKDF2_ITERATIONS = 10_000;
const MAX_PBKDF2_ITERATIONS = 500_000;
const DERIVED_BITS = 256;
const DERIVED_BYTES = DERIVED_BITS / 8;

// sha256 十六进制摘要长度，用于校验会话里的指纹字段
export const CREDENTIAL_FINGERPRINT_LENGTH = 64;

function toHex(bytes) {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

function base64ToBytes(value) {
  if (typeof value !== 'string' || !value) return null;
  // 兼容 base64url（把 -_ 换回 +/），并补齐被省略的 padding
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return toHex(new Uint8Array(digest));
}

/**
 * 读取「当前生效」的管理员凭据。
 * NAV_AUTH 不存在时（本地裸跑、极端配置错误）只回退环境变量，不抛错。
 */
export async function readAdminCredentials(env = {}) {
  const auth = env.NAV_AUTH;
  let kvUsername = null;
  let kvPassword = null;
  let kvPasswordHash = null;

  if (auth && typeof auth.get === 'function') {
    [kvUsername, kvPassword, kvPasswordHash] = await Promise.all([
      auth.get('admin_username'),
      auth.get('admin_password'),
      auth.get('admin_password_hash'),
    ]);
  }

  const envUsername = typeof env.ADMIN_USERNAME === 'string' ? env.ADMIN_USERNAME.trim() : '';
  const envPassword = typeof env.ADMIN_PASSWORD === 'string' ? env.ADMIN_PASSWORD : '';
  const envPasswordHash = typeof env.ADMIN_PASSWORD_HASH === 'string' ? env.ADMIN_PASSWORD_HASH.trim() : '';

  return {
    username: kvUsername || envUsername,
    password: kvPassword || envPassword,
    // 配了摘要就优先用摘要，明文只在没配摘要时参与比对
    passwordHash: kvPasswordHash || envPasswordHash,
  };
}

export function hasAdminCredentials(credentials) {
  if (!credentials) return false;
  return Boolean(credentials.username && (credentials.passwordHash || credentials.password));
}

/**
 * 解析 PBKDF2 摘要串，格式不合法返回 null（调用方按配置错误处理，不放行）。
 */
export function parsePasswordHash(raw) {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return null;

  const parts = value.split('$');
  if (parts.length !== 4 || parts[0] !== PASSWORD_HASH_PREFIX) return null;

  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations)) return null;
  if (iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) return null;

  const salt = base64ToBytes(parts[2]);
  const hash = base64ToBytes(parts[3]);
  if (!salt || salt.byteLength < 8) return null;
  if (!hash || hash.byteLength !== DERIVED_BYTES) return null;

  return { iterations, salt, hash };
}

/**
 * 用候选密码 + 摘要配置派生出摘要字节，交给恒定时间比较。
 */
export async function derivePasswordBytes(password, hashConfig) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hashConfig.salt,
      iterations: hashConfig.iterations,
      hash: 'SHA-256',
    },
    key,
    DERIVED_BITS
  );
  return new Uint8Array(bits);
}

/**
 * 凭据指纹：用户名 + 生效中的密码（摘要或明文）的 SHA-256。
 *
 * 它只存在会话值里，用来判断「签发这张会话时的凭据」和「现在的凭据」是否一致，
 * 本身不能反推密码（配了摘要时连摘要原文都不落盘）。
 */
export async function computeCredentialFingerprint(credentials) {
  const secret = credentials.passwordHash
    ? `hash:${credentials.passwordHash}`
    : `plain:${credentials.password || ''}`;
  return sha256Hex(`iori-nav/admin-credential/v1\n${credentials.username || ''}\n${secret}`);
}

/**
 * 新会话值：带版本号的 JSON，含凭据指纹与签发时间。
 */
export function buildSessionValue(fingerprint, issuedAt = Date.now()) {
  return JSON.stringify({ v: 1, fp: fingerprint, ts: issuedAt });
}

/**
 * 从会话值里取出指纹。升级前签发的会话值只有时间戳，解析不出指纹时返回 null，
 * 由调用方按「旧格式，保持兼容」处理。
 */
export function readSessionFingerprint(sessionValue) {
  if (typeof sessionValue !== 'string' || !sessionValue.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(sessionValue);
    if (parsed && parsed.v === 1
      && typeof parsed.fp === 'string'
      && parsed.fp.length === CREDENTIAL_FINGERPRINT_LENGTH) {
      return parsed.fp;
    }
  } catch {
    // 旧格式或损坏的值，交给上层按兼容路径处理
  }
  return null;
}

export const RATE_LIMIT_UNAVAILABLE_MESSAGE = '限流服务暂时不可用，请稍后重试';

// 登录限额是「一窄一宽」两道闸：
//   单 IP：挡单点爆破（一个脚本换着密码试）
//   全站：挡代理池 / IPv6 段轮换。只按 IP 限流时，攻击者换个出口就是全新额度，
//         所以必须再叠一个与 IP 无关的全局计数。全站上限取得比单 IP 宽很多，
//         正常登录（哪怕每天几十次）不会触碰。
export const LOGIN_IP_LIMIT = { maxAttempts: 5, windowSeconds: 600 };
export const LOGIN_GLOBAL_LIMIT = { maxAttempts: 30, windowSeconds: 600 };
export const LOGIN_GLOBAL_RATE_LIMIT_KEY = 'login_global';

export function getClientIp(request) {
  return request.headers.get('CF-Connecting-IP')?.trim() || 'unknown';
}

// 判断与占用必须在同一条写语句内完成，不能先读计数再写回。
export async function consumeRateLimit(env, key, maxRequests, windowSeconds) {
  let row;
  try {
    row = await env.NAV_DB.prepare(`
      INSERT INTO rate_limits (key, attempts, expires_at, window_id)
      VALUES (?, 1, unixepoch() + ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        attempts = CASE WHEN rate_limits.expires_at <= unixepoch() THEN 1 ELSE rate_limits.attempts + 1 END,
        expires_at = excluded.expires_at,
        window_id = CASE WHEN rate_limits.expires_at <= unixepoch() THEN excluded.window_id ELSE rate_limits.window_id END
      WHERE rate_limits.expires_at <= unixepoch() OR rate_limits.attempts < ?
      RETURNING attempts, window_id
    `).bind(key, windowSeconds, crypto.randomUUID(), maxRequests).first();
  } catch (error) {
    console.error('Rate limit unavailable:', error);
    return { allowed: false, remaining: 0, unavailable: true };
  }

  // 概率清理摊薄查询成本；过期判断不依赖清理，失败也不改变本次额度结果。
  if (Math.random() < 0.01) {
    try {
      await env.NAV_DB.prepare(`DELETE FROM rate_limits WHERE key IN (
        SELECT key FROM rate_limits WHERE expires_at <= unixepoch() ORDER BY expires_at LIMIT 200
      )`).run();
    } catch (error) {
      console.warn('Rate limit cleanup failed:', error);
    }
  }

  return row
    ? { allowed: true, remaining: maxRequests - row.attempts, key, attempts: row.attempts, windowId: row.window_id }
    : { allowed: false, remaining: 0 };
}

export async function clearRateLimitIfUnchanged(env, grant) {
  try {
    // 旧登录成功只能清自己的计数，不能删除后续尝试或新窗口。
    await env.NAV_DB.prepare('DELETE FROM rate_limits WHERE key = ? AND window_id = ? AND attempts = ?')
      .bind(grant.key, grant.windowId, grant.attempts).run();
    return true;
  } catch (error) {
    console.error('Rate limit reset failed:', error);
    return false;
  }
}

/**
 * 登录用的额度占用：先占单 IP 额度，再占全站额度。
 *
 * 顺序不能反。单 IP 被挡住之后就不再消耗全站额度，否则一个 IP 狂刷 30 次
 * 就能把全站额度吃光，变成「用 30 个请求锁死管理员的登录」。
 */
export async function consumeLoginRateLimit(env, ip) {
  const ipGrant = await consumeRateLimit(
    env,
    `login_${ip}`,
    LOGIN_IP_LIMIT.maxAttempts,
    LOGIN_IP_LIMIT.windowSeconds
  );
  if (ipGrant.unavailable) return { status: 'unavailable' };
  if (!ipGrant.allowed) return { status: 'blocked', scope: 'ip' };

  const globalGrant = await consumeRateLimit(
    env,
    LOGIN_GLOBAL_RATE_LIMIT_KEY,
    LOGIN_GLOBAL_LIMIT.maxAttempts,
    LOGIN_GLOBAL_LIMIT.windowSeconds
  );
  if (globalGrant.unavailable) return { status: 'unavailable' };
  if (!globalGrant.allowed) return { status: 'blocked', scope: 'global' };

  return { status: 'allowed', grants: [ipGrant, globalGrant] };
}

/**
 * 登录成功后清掉本次占用的额度。任一层清零失败都返回 false，由调用方按 503
 * 处理，避免「计数没清掉却当成功」导致后续正常登录被莫名挡住。
 */
export async function clearLoginRateLimit(env, grants) {
  for (const grant of grants || []) {
    if (!(await clearRateLimitIfUnchanged(env, grant))) return false;
  }
  return true;
}

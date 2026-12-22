const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * 是否强制要求人机验证。
 *
 * 默认不强制的理由：既有部署可能一个 key 都没配，强制会把人锁在自己后台外面。
 * 但「未配置就等于不校验」本身就是缺口，所以给一个显式开关
 * `LOGIN_REQUIRE_TURNSTILE=true`：打开后没配 key 直接拒绝登录，而不是静默放行。
 */
export function isTurnstileRequired(env = {}) {
  return String(env.LOGIN_REQUIRE_TURNSTILE || '').trim().toLowerCase() === 'true';
}

export function getTurnstileConfig(env = {}) {
  const siteKey = String(env.TURNSTILE_SITE_KEY || '').trim();
  const secretKey = String(env.TURNSTILE_SECRET_KEY || '').trim();
  return {
    siteKey,
    secretKey,
    isConfigured: Boolean(siteKey || secretKey),
    isComplete: Boolean(siteKey && secretKey),
    isRequired: isTurnstileRequired(env),
  };
}

export async function verifyTurnstileToken(token, env, ip) {
  const { secretKey, isConfigured, isComplete, isRequired } = getTurnstileConfig(env);

  if (!isConfigured) {
    if (isRequired) {
      return {
        ok: false,
        message: '后台已要求人机验证但未配置 Turnstile，登录被拒绝。请配置 TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY，或移除 LOGIN_REQUIRE_TURNSTILE',
      };
    }
    return { ok: true };
  }

  if (!isComplete) {
    return { ok: false, message: 'Turnstile 配置不完整，请检查环境变量' };
  }

  if (!token) {
    return { ok: false, message: '请先完成人机验证' };
  }

  const formData = new FormData();
  formData.append('secret', secretKey);
  formData.append('response', token);
  if (ip && ip !== 'unknown') {
    formData.append('remoteip', ip);
  }

  // 校验失败一律按「不通过」处理：宁可让管理员重试，也不在验证服务抖动时放行。
  try {
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(8000),
    });
    const result = await response.json();

    if (!response.ok || !result.success) {
      return { ok: false, message: '人机验证失败，请重试' };
    }

    return { ok: true };
  } catch (error) {
    console.error('Turnstile verification failed:', error);
    return { ok: false, message: '人机验证服务暂时不可用，请稍后重试' };
  }
}

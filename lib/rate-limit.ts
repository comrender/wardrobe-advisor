type RateLimitEntry = {
  count: number;
  resetAt: number;
};

type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

const globalWithRateLimit = globalThis as typeof globalThis & {
  closetContextRateLimits?: Map<string, RateLimitEntry>;
};

const store =
  globalWithRateLimit.closetContextRateLimits ??
  new Map<string, RateLimitEntry>();
globalWithRateLimit.closetContextRateLimits = store;

function requestIdentity(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  const firstForwarded = forwarded?.split(",")[0]?.trim();
  return (
    firstForwarded ||
    request.headers.get("x-real-ip") ||
    request.headers.get("cf-connecting-ip") ||
    "local"
  );
}

/**
 * A best-effort demo guard. Production deployments should also enforce limits
 * at the hosting/firewall layer because serverless instances do not share memory.
 */
export function checkRateLimit(
  request: Request,
  bucket: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  const key = `${bucket}:${requestIdentity(request)}`;
  const current = store.get(key);

  if (!current || current.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (current.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((current.resetAt - now) / 1000),
      ),
    };
  }

  current.count += 1;
  store.set(key, current);
  return { allowed: true, retryAfterSeconds: 0 };
}

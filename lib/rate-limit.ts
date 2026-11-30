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

const MAX_IDENTITIES = 256;

function prune(now: number) {
  for (const [key, value] of store) {
    if (value.resetAt <= now) store.delete(key);
  }
  while (store.size >= MAX_IDENTITIES) {
    const oldest = [...store.entries()].sort(
      ([, a], [, b]) => a.resetAt - b.resetAt,
    )[0]?.[0];
    if (!oldest) break;
    store.delete(oldest);
  }
}

/**
 * Local-development guard. Worker deployments use the FAL_QUOTA Durable Object;
 * client-supplied forwarding headers are deliberately not trusted here.
 */
export function checkRateLimit(
  request: Request,
  bucket: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  prune(now);
  const key = `${bucket}:local`;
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

import { NextResponse } from "next/server";

interface RateLimitBucket {
  timestamps: number[];
}

const globalRateLimit = globalThis as typeof globalThis & {
  __jdjsRateLimitStore?: Map<string, RateLimitBucket>;
};

function getRateLimitStore(): Map<string, RateLimitBucket> {
  if (!globalRateLimit.__jdjsRateLimitStore) {
    globalRateLimit.__jdjsRateLimitStore = new Map<string, RateLimitBucket>();
  }
  return globalRateLimit.__jdjsRateLimitStore;
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

/**
 * Enforces a sliding-window rate limit per client IP and scope.
 * Returns a 429 NextResponse when exceeded, or null when allowed.
 */
export function checkRateLimit(
  request: Request,
  scope: string,
  maxRequests = 5,
  windowMs = 15_000
): NextResponse | null {
  const store = getRateLimitStore();
  const key = `${scope}:${getClientIp(request)}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  const bucket = store.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    store.set(key, bucket);

    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfterSec),
        },
      }
    );
  }

  bucket.timestamps.push(now);
  store.set(key, bucket);
  return null;
}

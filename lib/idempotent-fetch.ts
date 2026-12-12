export interface IdempotentResponse<T> {
  ok: boolean;
  status: number;
  data: T;
  replayed: boolean;
  idempotencyKey: string;
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function sendIdempotent<T>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  payload: unknown,
  idempotencyKey: string
): Promise<IdempotentResponse<T>> {
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });

  let data: T;
  try {
    data = (await response.json()) as T;
  } catch {
    data = {
      error: `Server returned HTTP ${response.status}.`,
    } as T;
  }
  const replayed = response.headers.get("X-Idempotent-Replayed") === "true";

  return {
    ok: response.ok,
    status: response.status,
    data,
    replayed,
    idempotencyKey,
  };
}

export async function postIdempotent<T>(
  url: string,
  payload: unknown,
  idempotencyKey: string
): Promise<IdempotentResponse<T>> {
  return sendIdempotent<T>(url, "POST", payload, idempotencyKey);
}

/**
 * Checks whether a client-side action has exceeded `maxRequests` within `windowMs`
 * and updates the timestamp/cooldown refs accordingly.
 */
export function isClientRateLimited(
  timestampsRef: { current: number[] },
  cooldownUntilRef: { current: number },
  maxRequests = 4,
  windowMs = 10_000
): boolean {
  const now = Date.now();
  if (cooldownUntilRef.current > now) {
    return true;
  }
  const recent = timestampsRef.current.filter((t) => now - t < windowMs);
  if (recent.length >= maxRequests) {
    cooldownUntilRef.current = now + windowMs;
    timestampsRef.current = recent;
    return true;
  }
  recent.push(now);
  timestampsRef.current = recent;
  return false;
}

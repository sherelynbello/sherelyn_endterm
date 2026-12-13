import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  type ConnectedSiteAdmin,
  type JdjsConnectedAdminSession,
  verifyJdjsConnectedAdminToken,
} from "@/lib/jdjs-connect";
import { getSupabaseAdmin } from "@/lib/supabase";

const COOKIE = "jdjs_equipment_session";
const SEALED_PREFIX = "sealed.";

function isHttpsRequest(request: NextRequest): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim() === "https";
  }
  return request.nextUrl.protocol === "https:";
}

function getCookieOptions(request: NextRequest) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsRequest(request),
    path: "/api/admin",
  };
}

function getSessionEncryptionKey(): Buffer {
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "jdjs-equipment-admin-fallback-secret";
  return createHash("sha256").update(`jdjs-admin-session:${secret}`).digest();
}

function sealSessionRecord(record: AdminSessionRecord): string {
  const key = getSessionEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(record), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${SEALED_PREFIX}${iv.toString("base64url")}.${tag.toString(
    "base64url"
  )}.${encrypted.toString("base64url")}`;
}

function unsealSessionRecord(token: string): AdminSessionRecord | null {
  if (!token.startsWith(SEALED_PREFIX)) return null;
  const parts = token.slice(SEALED_PREFIX.length).split(".");
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const encrypted = Buffer.from(dataB64, "base64url");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getSessionEncryptionKey(),
      iv
    );
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]);
    const parsed = JSON.parse(decrypted.toString("utf8")) as AdminSessionRecord;
    if (
      !parsed ||
      typeof parsed.admin_id !== "string" ||
      typeof parsed.email !== "string" ||
      typeof parsed.access_token !== "string" ||
      typeof parsed.created_at !== "string" ||
      typeof parsed.expires_at !== "string"
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

interface AdminSessionRecord {
  admin_id: string;
  email: string;
  access_token: string;
  created_at: string;
  expires_at: string;
}

const globalForAdminSessions = globalThis as typeof globalThis & {
  __jdjsEquipmentAdminSessions?: Map<string, AdminSessionRecord>;
};

function getFallbackSessionStore(): Map<string, AdminSessionRecord> {
  if (!globalForAdminSessions.__jdjsEquipmentAdminSessions) {
    globalForAdminSessions.__jdjsEquipmentAdminSessions = new Map();
  }
  return globalForAdminSessions.__jdjsEquipmentAdminSessions;
}

function purgeExpiredFallbackSessions(nowIso: string) {
  const store = getFallbackSessionStore();
  for (const [hash, rec] of store.entries()) {
    if (rec.expires_at <= nowIso) {
      store.delete(hash);
    }
  }
}

function hashSession(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

function getSessionHash(request: NextRequest) {
  const key = request.cookies.get(COOKIE)?.value;
  return key && /^[A-Za-z0-9_-]{43}$/.test(key) ? hashSession(key) : null;
}

export function adminResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function signInRequired() {
  return adminResponse({
    error: "Sign in to the Admin Console.",
    code: "ADMIN_SIGN_IN_REQUIRED",
  }, 401);
}

export function checkAdminOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin && origin !== request.nextUrl.origin
    ? adminResponse({ error: "This request must come from the Admin Console." }, 403)
    : null;
}

function adminProfile(admin: ConnectedSiteAdmin, email: string, createdAt: string) {
  return {
    id: admin.id,
    fullName: admin.displayName,
    email,
    department: "Equipment Control Office",
    adminId: admin.id.slice(0, 8).toUpperCase(),
    contactNumber: "—",
    roleTitle: "Equipment Borrowing Administrator",
    createdAt,
  };
}

export async function startAdminSession(
  request: NextRequest,
  session: JdjsConnectedAdminSession,
  email: string
) {
  const key = randomBytes(32).toString("base64url");
  const sessionHash = hashSession(key);
  const now = new Date();
  const nowIso = now.toISOString();
  const maxAge = Math.min(session.expiresIn, 3600);
  const expiresAt = new Date(now.getTime() + maxAge * 1000).toISOString();
  const oldHash = getSessionHash(request);

  const supabase = getSupabaseAdmin();
  let storedInDb = false;
  if (supabase) {
    const { error } = await supabase.from("equipment_admin_sessions").insert({
      session_hash: sessionHash,
      admin_id: session.admin.id,
      email,
      access_token: session.accessToken,
      expires_at: expiresAt,
    });
    if (!error) {
      storedInDb = true;
      const cleanup = supabase.from("equipment_admin_sessions").delete();
      const { error: cleanupError } = await (oldHash
        ? cleanup.or(`expires_at.lte.${nowIso},session_hash.eq.${oldHash}`)
        : cleanup.lte("expires_at", nowIso));
      if (cleanupError) {
        console.warn("Equipment admin session cleanup failed", { code: cleanupError.code });
      }
    } else {
      console.warn("Falling back to in-memory Equipment admin session", { code: error.code });
    }
  }

  let cookieValue = key;
  if (!storedInDb) {
    const fallbackRecord: AdminSessionRecord = {
      admin_id: session.admin.id,
      email,
      access_token: session.accessToken,
      created_at: nowIso,
      expires_at: expiresAt,
    };
    const store = getFallbackSessionStore();
    if (oldHash) store.delete(oldHash);
    purgeExpiredFallbackSessions(nowIso);
    store.set(sessionHash, fallbackRecord);
    cookieValue = sealSessionRecord(fallbackRecord);
  }

  const response = adminResponse({ admin: adminProfile(session.admin, email, nowIso) });
  response.cookies.set(COOKIE, cookieValue, {
    ...getCookieOptions(request),
    maxAge,
  });
  return response;
}

export async function requireEquipmentAdmin(request: NextRequest) {
  const originError = request.method !== "GET" ? checkAdminOrigin(request) : null;
  if (originError) return { error: originError };

  const rawCookie = request.cookies.get(COOKIE)?.value;
  if (!rawCookie) return { error: signInRequired() };

  const nowIso = new Date().toISOString();
  let record: Omit<AdminSessionRecord, "expires_at"> | null = null;

  if (rawCookie.startsWith(SEALED_PREFIX)) {
    const unsealed = unsealSessionRecord(rawCookie);
    if (unsealed && unsealed.expires_at > nowIso) {
      record = unsealed;
    }
  } else {
    const sessionHash = getSessionHash(request);
    if (!sessionHash) return { error: signInRequired() };

    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { data, error } = await supabase
        .from("equipment_admin_sessions")
        .select("admin_id,email,access_token,created_at")
        .eq("session_hash", sessionHash)
        .gt("expires_at", nowIso)
        .maybeSingle();
      if (!error && data) {
        record = data;
      } else if (error) {
        console.warn("Reading fallback Equipment admin session", { code: error.code });
      }
    }

    if (!record) {
      purgeExpiredFallbackSessions(nowIso);
      const fb = getFallbackSessionStore().get(sessionHash);
      if (fb && fb.expires_at > nowIso) {
        record = fb;
      }
    }
  }

  if (!record) return { error: signInRequired() };

  const verified = await verifyJdjsConnectedAdminToken(record.access_token);
  if (!verified.ok) {
    return { error: adminResponse({ error: verified.error, code: verified.code }, verified.status) };
  }
  if (verified.admin.id !== record.admin_id) return { error: signInRequired() };
  return { admin: adminProfile(verified.admin, record.email, record.created_at) };
}

export async function endAdminSession(request: NextRequest) {
  const originError = checkAdminOrigin(request);
  if (originError) return originError;
  const sessionHash = getSessionHash(request);
  if (sessionHash) {
    getFallbackSessionStore().delete(sessionHash);
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { error } = await supabase.from("equipment_admin_sessions")
        .delete().eq("session_hash", sessionHash);
      if (error) {
        console.warn("Equipment admin session delete fallback", { code: error.code });
      }
    }
  }
  const response = adminResponse({ signedOut: true });
  response.cookies.set(COOKIE, "", { ...getCookieOptions(request), maxAge: 0 });
  return response;
}

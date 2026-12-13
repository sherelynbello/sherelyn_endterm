import { NextRequest } from "next/server";
import { adminResponse, checkAdminOrigin, startAdminSession } from "@/lib/admin-session";
import { signInJdjsConnectedAdmin } from "@/lib/jdjs-connect";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-helpers";
import { EMAIL_REGEX, normalizeEmail } from "@/lib/university-store";

interface AdminLoginPayload {
  email?: unknown;
  password?: unknown;
}

const MAX_SIGN_IN_BODY_BYTES = 8192;

export async function POST(request: NextRequest) {
  const originError = checkAdminOrigin(request);
  if (originError) return originError;
  const limited = checkRateLimit(request, "admin:login", 6, 15_000);
  if (limited) return limited;

  const parsed = await readJsonBody<AdminLoginPayload>(request);
  if ("error" in parsed) {
    return adminResponse({ error: parsed.error, code: "INVALID_SIGN_IN_REQUEST" }, 400);
  }
  if (Buffer.byteLength(parsed.rawBody, "utf8") > MAX_SIGN_IN_BODY_BYTES) {
    return adminResponse({ error: "The sign-in request is too large.", code: "INVALID_SIGN_IN_REQUEST" }, 413);
  }
  const email = typeof parsed.data?.email === "string" ? normalizeEmail(parsed.data.email) : "";
  const password = parsed.data?.password;
  if (!EMAIL_REGEX.test(email) || typeof password !== "string" || !password || Buffer.byteLength(password, "utf8") > 72) {
    return adminResponse({
      error: "Enter a valid administrator email and a password of up to 72 UTF-8 bytes.",
      code: "INVALID_SIGN_IN_REQUEST",
    }, 400);
  }

  const result = await signInJdjsConnectedAdmin(email, password);
  if (!result.ok) {
    return adminResponse({ error: result.error, code: result.code }, result.status);
  }
  return startAdminSession(request, result.session, email);
}

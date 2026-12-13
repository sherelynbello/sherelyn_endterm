import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import {
  EMAIL_REGEX,
  getMemberByEmail,
  normalizeEmail,
  recordAuditLog,
  serializeStudent,
  verifyPassword,
} from "@/lib/university-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-helpers";

interface LoginPayload {
  email?: string;
  password?: string;
}

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "auth:login", 6, 15_000);
  if (limited) return limited;
  const parsed = await readJsonBody<LoginPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(request, "auth:login", parsed.rawBody, async () => {
    const email = normalizeEmail(parsed.data.email ?? "");
    const password = parsed.data.password ?? "";

    if (!EMAIL_REGEX.test(email)) {
      return {
        status: 400,
        body: { error: "Enter a valid email address." },
      };
    }

    if (password.length < 6) {
      return {
        status: 400,
        body: { error: "Password must be at least 6 characters." },
      };
    }

    const account = await getMemberByEmail(email);

    if (!account) {
      return {
        status: 404,
        body: { error: "No account found with that email address." },
      };
    }

    const passwordCheck = await verifyPassword(email, password);
    if (passwordCheck === "unavailable") {
      return {
        status: 503,
        body: { error: "Authentication service is unavailable. Try again later." },
      };
    }
    if (passwordCheck === "invalid") {
      return {
        status: 401,
        body: { error: "Invalid password." },
      };
    }

    if (account.deactivated) {
      return {
        status: 403,
        body: {
          error:
            "This account has been deactivated. Contact the administrator to reactivate.",
        },
      };
    }

    await recordAuditLog({
      actorName: account.fullName,
      actorEmail: account.email,
      actorRole: "Member",
      category: "Auth",
      action: "Member Signed In",
      target: account.fullName,
      details: `${account.memberRole ?? "Member"} signed in to the borrower portal.`,
    });

    return {
      status: 200,
      body: {
        message: "Signed in to JDJS Equipment Borrowing System.",
        student: serializeStudent(account),
      },
    };
  });
}

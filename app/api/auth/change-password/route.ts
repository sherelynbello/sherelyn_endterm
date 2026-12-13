import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import { validateStrongPassword } from "@/lib/password";
import {
  EMAIL_REGEX,
  getMemberByEmail,
  normalizeEmail,
  recordAuditLog,
  updateAuthPassword,
  verifyPassword,
} from "@/lib/university-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-helpers";

interface ChangePasswordPayload {
  email?: string;
  currentPassword?: string;
  newPassword?: string;
}

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "auth:change-password", 5, 15_000);
  if (limited) return limited;
  const parsed = await readJsonBody<ChangePasswordPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    "auth:change-password",
    parsed.rawBody,
    async () => {
      const email = normalizeEmail(parsed.data.email ?? "");
      const currentPassword = parsed.data.currentPassword ?? "";
      const newPassword = parsed.data.newPassword ?? "";

      if (!EMAIL_REGEX.test(email)) {
        return {
          status: 400,
          body: { error: "Valid email address is required." },
        };
      }

      if (!currentPassword) {
        return {
          status: 400,
          body: { error: "Enter your current password." },
        };
      }

      const passwordError = validateStrongPassword(newPassword);
      if (passwordError) {
        return {
          status: 400,
          body: { error: passwordError },
        };
      }

      const account = await getMemberByEmail(email);
      if (!account || account.deactivated || !account.id) {
        return { status: 404, body: { error: "Account not found." } };
      }

      const passwordCheck = await verifyPassword(email, currentPassword);
      if (passwordCheck === "unavailable") {
        return {
          status: 503,
          body: { error: "Authentication service is unavailable. Try again later." },
        };
      }
      if (passwordCheck === "invalid") {
        return {
          status: 401,
          body: { error: "Current password is incorrect." },
        };
      }

      if (newPassword === currentPassword) {
        return {
          status: 400,
          body: {
            error: "New password must be different from your current password.",
          },
        };
      }

      const { error: updateError } = await updateAuthPassword(
        account.id,
        newPassword
      );
      if (updateError) {
        return {
          status: 500,
          body: { error: `Failed to update password: ${updateError}` },
        };
      }

      await recordAuditLog({
        actorName: account.fullName,
        actorEmail: account.email,
        actorRole: "Member",
        category: "Auth",
        action: "Password Changed",
        target: account.fullName,
        details: "Member updated their account password.",
      });

      return {
        status: 200,
        body: { message: "Password updated successfully." },
      };
    }
  );
}

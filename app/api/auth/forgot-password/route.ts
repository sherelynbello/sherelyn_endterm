import { randomInt } from "crypto";
import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import { isSmtpConfigured, sendVerificationEmail } from "@/lib/mailer";
import { validateStrongPassword } from "@/lib/password";
import {
  deletePasswordReset,
  EMAIL_REGEX,
  getMemberByEmail,
  getPasswordReset,
  normalizeEmail,
  updateAuthPassword,
  upsertPasswordReset,
} from "@/lib/university-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-helpers";

interface ForgotPasswordPayload {
  email?: string;
  code?: string;
  newPassword?: string;
  verifyOnly?: boolean;
}

const RESET_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "auth:forgot-password", 5, 15_000);
  if (limited) return limited;
  const parsed = await readJsonBody<ForgotPasswordPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    "auth:forgot-password",
    parsed.rawBody,
    async () => {
      const email = normalizeEmail(parsed.data.email ?? "");
      const code = (parsed.data.code ?? "").trim();
      const newPassword = parsed.data.newPassword ?? "";
      const verifyOnly = parsed.data.verifyOnly === true;

      if (!EMAIL_REGEX.test(email)) {
        return {
          status: 400,
          body: { error: "Enter a valid email address." },
        };
      }

      // Step 2: Verify reset code (either verifyOnly or with newPassword)
      if (verifyOnly || code || newPassword) {
        if (!/^\d{6}$/.test(code)) {
          return {
            status: 400,
            body: { error: "Enter the 6-digit reset verification code." },
          };
        }

        const resetRecord = await getPasswordReset(email);
        if (!resetRecord || resetRecord.expiresAt <= Date.now()) {
          await deletePasswordReset(email);
          return {
            status: 400,
            body: {
              error:
                "Reset code has expired or was not found. Request a new code.",
            },
          };
        }

        if (resetRecord.code !== code) {
          return {
            status: 400,
            body: { error: "Invalid verification code." },
          };
        }

        if (verifyOnly) {
          return {
            status: 200,
            body: {
              codeVerified: true,
              message: "Code verified! You can now enter your new password.",
            },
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

        const { error: updateError } = await updateAuthPassword(
          account.id,
          newPassword
        );
        if (updateError) {
          return {
            status: 500,
            body: { error: `Failed to reset password: ${updateError}` },
          };
        }
        await deletePasswordReset(email);

        return {
          status: 200,
          body: {
            resetCompleted: true,
            message: "Your password has been reset successfully.",
          },
        };
      }

      // Step 1: Send reset verification code
      const account = await getMemberByEmail(email);
      if (!account || account.deactivated) {
        return {
          status: 404,
          body: {
            error: "No registered account found with that email address.",
          },
        };
      }

      if (!isSmtpConfigured()) {
        return {
          status: 503,
          body: {
            error:
              "Email delivery is not configured. Please check SMTP settings in .env.local.",
          },
        };
      }

      const generatedCode = String(randomInt(100000, 1000000));
      await upsertPasswordReset(
        email,
        generatedCode,
        Date.now() + RESET_TTL_MS
      );

      try {
        await sendVerificationEmail({
          to: email,
          purpose: "reset",
          code: generatedCode,
          recipientName: account.firstName,
        });
      } catch {
        await deletePasswordReset(email);
        return {
          status: 502,
          body: {
            error:
              "Unable to send password reset code. Please verify your SMTP configuration and try again.",
          },
        };
      }

      return {
        status: 200,
        body: {
          codeSent: true,
          message: `Verification code sent to ${email}. Check your inbox (and spam folder) and enter the 6-digit code to set a new password.`,
        },
      };
    }
  );
}

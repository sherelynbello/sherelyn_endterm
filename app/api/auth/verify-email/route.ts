import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import {
  createAuthUser,
  deletePendingSignup,
  EMAIL_REGEX,
  getMemberByEmail,
  getPendingSignup,
  normalizeEmail,
  recordAuditLog,
  saveVerifiedMember,
  serializeStudent,
} from "@/lib/university-store";
import { readJsonBody } from "@/lib/request-helpers";

interface VerifyEmailPayload {
  email?: string;
  code?: string;
}

export async function POST(request: Request) {
  const parsed = await readJsonBody<VerifyEmailPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(
    request,
    "auth:verify-email",
    parsed.rawBody,
    async () => {
      const email = normalizeEmail(parsed.data.email ?? "");
      const code = (parsed.data.code ?? "").trim();

      if (!EMAIL_REGEX.test(email)) {
        return {
          status: 400,
          body: { error: "Valid email address is required." },
        };
      }

      if (!/^\d{6}$/.test(code)) {
        return {
          status: 400,
          body: { error: "Enter the 6-digit verification code." },
        };
      }

      const pending = await getPendingSignup(email);

      if (!pending || pending.expiresAt <= Date.now()) {
        await deletePendingSignup(email);
        return {
          status: 400,
          body: {
            error:
              "Verification code has expired or was not found. Please request a new code.",
          },
        };
      }

      if (pending.code !== code) {
        return {
          status: 400,
          body: { error: "Invalid verification code. Please check and try again." },
        };
      }

      const miPart = pending.middleInitial
        ? `${pending.middleInitial.replace(/\.+$/, "")}.`
        : "";
      const extPart =
        pending.extension && pending.extension !== "None"
          ? pending.extension
          : "";
      const fullName = [pending.firstName, miPart, pending.lastName, extPart]
        .filter(Boolean)
        .join(" ");

      // Re-registration after deactivation reuses the existing auth user id.
      const existingMember = await getMemberByEmail(email);
      const auth = await createAuthUser(
        email,
        pending.password,
        existingMember?.id
      );
      if ("error" in auth) {
        return {
          status: 500,
          body: { error: `Failed to create account: ${auth.error}` },
        };
      }

      const account = await saveVerifiedMember({
        id: auth.id,
        email: pending.email,
        fullName,
        firstName: pending.firstName,
        lastName: pending.lastName,
        middleInitial: pending.middleInitial,
        extension: pending.extension,
        sex: pending.sex,
        birthdate: pending.birthdate,
        contactNumber: pending.contactNumber,
      });

      await deletePendingSignup(email);

      await recordAuditLog({
        actorName: account.fullName,
        actorEmail: email,
        actorRole: "Member",
        category: "Account",
        action: "Account Registered & Verified",
        target: account.fullName,
        details: "New member completed email verification and created an account.",
      });

      return {
        status: 201,
        body: {
          message:
            "Email verified! Please complete your profile (photo, member type, and ID) to start borrowing.",
          student: serializeStudent(account),
        },
      };
    }
  );
}

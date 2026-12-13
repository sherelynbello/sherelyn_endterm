import { randomInt } from "crypto";
import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import { isSmtpConfigured, sendVerificationEmail } from "@/lib/mailer";
import { validateStrongPassword } from "@/lib/password";
import {
  deletePendingSignup,
  EMAIL_REGEX,
  getMemberByEmail,
  normalizeEmail,
  upsertPendingSignup,
} from "@/lib/university-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-helpers";

interface SignupPayload {
  lastName?: string;
  firstName?: string;
  middleName?: string;
  extension?: string;
  sex?: string;
  birthdate?: string;
  countryCode?: string;
  contactNumber?: string;
  email?: string;
  password?: string;
}

const COUNTRY_DIAL_CODES: Record<string, string> = {
  PH: "+63",
  US: "+1",
  UK: "+44",
  JP: "+81",
  KR: "+82",
  SG: "+65",
  AU: "+61",
  AE: "+971",
  SA: "+966",
  IN: "+91",
};

const PH_DIGITS_REGEX = /^\d{9}$/;
const INTL_DIGITS_REGEX = /^\d{7,12}$/;
const VERIFICATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "auth:signup", 5, 15_000);
  if (limited) return limited;

  const parsed = await readJsonBody<SignupPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(request, "auth:signup", parsed.rawBody, async () => {
    const lastName = (parsed.data.lastName ?? "").trim();
    const firstName = (parsed.data.firstName ?? "").trim();
    const middleName = (parsed.data.middleName ?? "").trim();
    const extension = (parsed.data.extension ?? "None").trim();
    const sex = (parsed.data.sex ?? "").trim();
    const birthdate = (parsed.data.birthdate ?? "").trim();
    const countryCode = (parsed.data.countryCode ?? "PH").trim().toUpperCase();
    const dialCode = COUNTRY_DIAL_CODES[countryCode] ?? "+63";
    const rawDigits = (parsed.data.contactNumber ?? "").replace(/\D/g, "");
    const normalizedDigits =
      countryCode === "PH" ? rawDigits.replace(/^(?:639|09)/, "") : rawDigits;
    const email = normalizeEmail(parsed.data.email ?? "");
    const password = parsed.data.password ?? "";

    if (lastName.length < 2 || firstName.length < 2) {
      return {
        status: 400,
        body: { error: "First name and last name are required." },
      };
    }

    if (!sex) {
      return {
        status: 400,
        body: { error: "Please select your sex." },
      };
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) {
      return {
        status: 400,
        body: { error: "Please enter your birthdate." },
      };
    }

    if (countryCode === "PH" && !PH_DIGITS_REGEX.test(normalizedDigits)) {
      return {
        status: 400,
        body: {
          error: "Enter the 9 digits of your mobile number after +63 9.",
        },
      };
    }

    if (countryCode !== "PH" && !INTL_DIGITS_REGEX.test(normalizedDigits)) {
      return {
        status: 400,
        body: {
          error: "Enter a valid contact number (7 to 12 digits).",
        },
      };
    }

    if (!EMAIL_REGEX.test(email)) {
      return {
        status: 400,
        body: { error: "Enter a valid email address." },
      };
    }

    const passwordError = validateStrongPassword(password);
    if (passwordError) {
      return {
        status: 400,
        body: { error: passwordError },
      };
    }

    const existing = await getMemberByEmail(email);
    if (existing && !existing.deactivated) {
      return {
        status: 409,
        body: { error: `${email} is already registered.` },
      };
    }

    const middleInitial = middleName
      ? `${middleName[0].toUpperCase()}.`
      : "";
    const code = String(randomInt(100000, 1000000));

    await upsertPendingSignup({
      email,
      lastName,
      firstName,
      middleInitial,
      extension,
      sex,
      birthdate,
      contactNumber:
        countryCode === "PH"
          ? `+639${normalizedDigits}`
          : `${dialCode}${normalizedDigits}`,
      password,
      code,
      expiresAt: Date.now() + VERIFICATION_TTL_MS,
    });

    if (!isSmtpConfigured()) {
      await deletePendingSignup(email);
      return {
        status: 503,
        body: {
          error:
            "Email delivery is not configured. Please check SMTP settings in .env.local.",
        },
      };
    }

    try {
      await sendVerificationEmail({
        to: email,
        purpose: "signup",
        code,
        recipientName: firstName,
      });
    } catch {
      await deletePendingSignup(email);
      return {
        status: 502,
        body: {
          error:
            "Unable to send verification email. Please verify your SMTP configuration and try again.",
        },
      };
    }

    return {
      status: 200,
      body: {
        requiresVerification: true,
        email,
        message: `Verification code sent to ${email}. Check your inbox (and spam folder) and enter the 6-digit code.`,
      },
    };
  });
}

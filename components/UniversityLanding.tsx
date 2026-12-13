"use client";

import Image from "next/image";
import { FormEvent, useEffect, useRef, useState } from "react";
import BirthdatePicker from "@/components/BirthdatePicker";
import CustomDropdown from "@/components/CustomDropdown";
import PasswordField from "@/components/PasswordField";
import UniversityPortal, { StudentProfile } from "@/components/UniversityPortal";
import { COUNTRY_DIAL_OPTIONS } from "@/lib/country-codes";
import {
  validateBirthdate,
  validateStrongPassword,
} from "@/lib/password";
import { scrollToFieldById, scrollToFirstError } from "@/lib/scroll-to-error";
import { createIdempotencyKey, postIdempotent } from "@/lib/idempotent-fetch";

type AuthMode = "login" | "signup" | "verify-email" | "forgot";

interface StatusNotice {
  type: "error" | "success";
  message: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EXTENSION_OPTIONS = [
  { value: "None", label: "None" },
  { value: "Jr.", label: "Jr." },
  { value: "Sr.", label: "Sr." },
  { value: "II", label: "II" },
  { value: "III", label: "III" },
  { value: "IV", label: "IV" },
  { value: "V", label: "V" },
];

const SEX_OPTIONS = [
  { value: "Male", label: "Male" },
  { value: "Female", label: "Female" },
  { value: "Prefer not to say", label: "Prefer not to say" },
];

function calculateAgeFromIso(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const today = new Date();
  const dob = new Date(y, m - 1, d);
  if (
    Number.isNaN(dob.getTime()) ||
    dob.getFullYear() !== y ||
    dob.getMonth() !== m - 1 ||
    dob.getDate() !== d ||
    dob > today
  ) {
    return null;
  }
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

export default function UniversityLanding() {
  const [mode, setMode] = useState<AuthMode>("login");

  // Shared fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Sign Up specific fields
  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [extension, setExtension] = useState("None");
  const [sex, setSex] = useState("");
  const [birthdate, setBirthdate] = useState("");
  const [countryCode, setCountryCode] = useState<string>("PH");
  const [contactNumber, setContactNumber] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");

  // Forgot password 3-step state: request -> verify-code -> reset
  const [forgotStep, setForgotStep] = useState<
    "request" | "verify-code" | "reset"
  >("request");
  const [resetCode, setResetCode] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [notice, setNotice] = useState<StatusNotice | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [authenticatedStudent, setAuthenticatedStudent] =
    useState<StudentProfile | null>(null);

  // Maintains a stable Idempotency-Key for the current logical submission so
  // network retries reuse the same key, while input edits or mode switches rotate it.
  const idempotencyKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);
  const submitTimestampsRef = useRef<number[]>([]);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice && noticeRef.current) {
      noticeRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [notice]);

  function getOrCreateIdempotencyKey(): string {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = createIdempotencyKey();
    }
    return idempotencyKeyRef.current;
  }

  function rotateIdempotencyKey() {
    idempotencyKeyRef.current = null;
  }

  function checkSpamLimit(): boolean {
    const now = Date.now();
    if (cooldownUntil > now) {
      setNotice({
        type: "error",
        message: "Too many requests. Please try again later.",
      });
      return false;
    }

    const recent = submitTimestampsRef.current.filter((t) => now - t < 10_000);
    if (recent.length >= 4) {
      setCooldownUntil(now + 10_000);
      setNotice({
        type: "error",
        message: "Too many requests. Please try again later.",
      });
      return false;
    }

    recent.push(now);
    submitTimestampsRef.current = recent;
    return true;
  }

  function resetSignUpFields() {
    setLastName("");
    setFirstName("");
    setMiddleName("");
    setExtension("None");
    setSex("");
    setBirthdate("");
    setCountryCode("PH");
    setContactNumber("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setVerificationCode("");
  }

  function switchMode(nextMode: AuthMode) {
    if (nextMode !== "verify-email") {
      resetSignUpFields();
    }
    setMode(nextMode);
    setNotice(null);
    setFieldErrors({});
    if (nextMode === "forgot") {
      setForgotStep("request");
      setResetCode("");
      setResetNewPassword("");
      setResetConfirmPassword("");
    }
    rotateIdempotencyKey();
  }

  function updateField(
    setter: (value: string) => void,
    fieldName: string,
    value: string
  ) {
    setter(value);
    rotateIdempotencyKey();
    if (fieldErrors[fieldName]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[fieldName];
        return next;
      });
    }
    if (notice) {
      setNotice(null);
    }
  }

const LANDING_FIELD_IDS: Record<string, string> = {
  lastName: "last-name",
  firstName: "first-name",
  sex: "sex",
  contactNumber: "contact-number",
  birthdate: "signup-birthdate",
  email: "email",
  password: "password",
  confirmPassword: "confirm-password",
  verificationCode: "verification-code",
  resetCode: "reset-code",
  resetNewPassword: "reset-new-password",
  resetConfirmPassword: "reset-confirm-password",
};

  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = "Enter a valid email address.";
    }

    if (mode === "login") {
      if (password.length < 6) {
        errors.password = "Password must be at least 6 characters.";
      }
    } else if (mode === "signup") {
      if (lastName.trim().length < 2) {
        errors.lastName = "Enter your last name.";
      }
      if (firstName.trim().length < 2) {
        errors.firstName = "Enter your first name.";
      }
      if (!sex) {
        errors.sex = "Please select your sex.";
      }
      const birthdateError = validateBirthdate(birthdate);
      if (birthdateError) {
        errors.birthdate = birthdateError;
      }
      const digitsOnly = contactNumber.replace(/\D/g, "");
      if (countryCode === "PH") {
        if (digitsOnly.length !== 9) {
          errors.contactNumber = "Enter the 9 digits after +63 9.";
        }
      } else if (digitsOnly.length < 7 || digitsOnly.length > 12) {
        errors.contactNumber = "Enter a valid contact number (7–12 digits).";
      }
      const passwordError = validateStrongPassword(password);
      if (passwordError) {
        errors.password = passwordError;
      }
      if (password !== confirmPassword) {
        errors.confirmPassword = "Passwords do not match.";
      }
    } else if (mode === "verify-email") {
      if (!/^\d{6}$/.test(verificationCode.trim())) {
        errors.verificationCode = "Enter the 6-digit verification code.";
      }
    } else if (mode === "forgot" && forgotStep === "verify-code") {
      if (!/^\d{6}$/.test(resetCode.trim())) {
        errors.resetCode = "Enter the 6-digit verification code.";
      }
    } else if (mode === "forgot" && forgotStep === "reset") {
      const resetPasswordError = validateStrongPassword(resetNewPassword);
      if (resetPasswordError) {
        errors.resetNewPassword = resetPasswordError;
      }
      if (resetNewPassword !== resetConfirmPassword) {
        errors.resetConfirmPassword = "Passwords do not match.";
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      scrollToFirstError(errors, LANDING_FIELD_IDS);
      return false;
    }
    return true;
  }

  async function handleResendCode() {
    if (inFlightRef.current || isSubmitting) return;
    if (!checkSpamLimit()) return;

    inFlightRef.current = true;
    setIsSubmitting(true);
    setNotice(null);

    try {
      const digitsOnly = contactNumber.replace(/\D/g, "");
      const res = await postIdempotent<{
        message?: string;
        error?: string;
      }>(
        "/api/auth/signup",
        {
          lastName: lastName.trim(),
          firstName: firstName.trim(),
          middleName: middleName.trim(),
          extension,
          sex,
          birthdate,
          countryCode,
          contactNumber: digitsOnly,
          email: email.trim().toLowerCase(),
          password,
        },
        createIdempotencyKey()
      );

      if (res.status === 429) {
        setCooldownUntil(Date.now() + 10_000);
        setNotice({
          type: "error",
          message:
            res.data.error ?? "Too many requests. Please try again later.",
        });
        return;
      }

      if (!res.ok) {
        setNotice({
          type: "error",
          message: res.data.error ?? "Unable to resend verification code.",
        });
        return;
      }

      setVerificationCode("");
      rotateIdempotencyKey();
      setNotice({
        type: "success",
        message:
          res.data.message ?? "A new 6-digit verification code has been sent.",
      });
    } catch {
      setNotice({
        type: "error",
        message: "Network error while resending verification code.",
      });
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlightRef.current || isSubmitting) return;
    if (!checkSpamLimit()) return;
    if (!validateForm()) return;

    inFlightRef.current = true;
    setIsSubmitting(true);
    setNotice(null);

    const trimmedEmail = email.trim().toLowerCase();
    const idempotencyKey = getOrCreateIdempotencyKey();

    try {
      if (mode === "login") {
        const res = await postIdempotent<{
          message?: string;
          error?: string;
          student?: StudentProfile;
        }>(
          "/api/auth/login",
          { email: trimmedEmail, password },
          idempotencyKey
        );

        if (res.status === 429) {
          setCooldownUntil(Date.now() + 10_000);
          setNotice({
            type: "error",
            message:
              res.data.error ?? "Too many requests. Please try again later.",
          });
          return
        }

        if (!res.ok || !res.data.student) {
          const msg = res.data.error ?? "Unable to sign in. Please try again.";
          const lower = msg.toLowerCase();
          if (lower.includes("password") || lower.includes("credentials")) {
            setFieldErrors((prev) => ({
              ...prev,
              password: msg,
              ...(lower.includes("email") ? { email: "Invalid email address." } : {}),
            }));
            scrollToFieldById("password");
          } else if (lower.includes("email") || lower.includes("account")) {
            setFieldErrors((prev) => ({ ...prev, email: msg }));
            scrollToFieldById("email");
          } else {
            setNotice({
              type: "error",
              message: msg,
            });
          }
          return;
        }

        rotateIdempotencyKey();
        setAuthenticatedStudent(res.data.student);
      } else if (mode === "signup") {
        const digitsOnly = contactNumber.replace(/\D/g, "");

        const res = await postIdempotent<{
          message?: string;
          error?: string;
          requiresVerification?: boolean;
        }>(
          "/api/auth/signup",
          {
            lastName: lastName.trim(),
            firstName: firstName.trim(),
            middleName: middleName.trim(),
            extension,
            sex,
            birthdate,
            countryCode,
            contactNumber: digitsOnly,
            email: trimmedEmail,
            password,
          },
          idempotencyKey
        );

        if (res.status === 429) {
          setCooldownUntil(Date.now() + 10_000);
          setNotice({
            type: "error",
            message:
              res.data.error ?? "Too many requests. Please try again later.",
          });
          return;
        }

        if (!res.ok) {
          const msg = res.data.error ?? "Unable to sign up.";
          if (res.status === 409 || msg.toLowerCase().includes("email")) {
            setFieldErrors((prev) => ({ ...prev, email: msg }));
            scrollToFieldById("email");
          } else if (msg.toLowerCase().includes("password")) {
            setFieldErrors((prev) => ({ ...prev, password: msg }));
            scrollToFieldById("password");
          } else {
            setNotice({
              type: "error",
              message: msg,
            });
          }
          return;
        }

        rotateIdempotencyKey();
        setVerificationCode("");
        setMode("verify-email");
        setNotice({
          type: "success",
          message:
            res.data.message ??
            `Verification code sent to ${trimmedEmail}.`,
        });
      } else if (mode === "verify-email") {
        const res = await postIdempotent<{
          message?: string;
          error?: string;
          student?: StudentProfile;
        }>(
          "/api/auth/verify-email",
          { email: trimmedEmail, code: verificationCode.trim() },
          idempotencyKey
        );

        if (res.status === 429) {
          setCooldownUntil(Date.now() + 10_000);
          setNotice({
            type: "error",
            message:
              res.data.error ?? "Too many requests. Please try again later.",
          });
          return;
        }

        if (!res.ok || !res.data.student) {
          const msg =
            res.data.error ?? "Invalid verification code. Please try again.";
          setFieldErrors((prev) => ({ ...prev, verificationCode: msg }));
          scrollToFieldById("verification-code");
          return;
        }

        rotateIdempotencyKey();
        setVerificationCode("");
        setAuthenticatedStudent(res.data.student);
      } else if (mode === "forgot") {
        if (forgotStep === "request") {
          const res = await postIdempotent<{
            message?: string;
            error?: string;
          }>(
            "/api/auth/forgot-password",
            { email: trimmedEmail },
            idempotencyKey
          );

          if (res.status === 429) {
            setCooldownUntil(Date.now() + 10_000);
            setNotice({
              type: "error",
              message:
                res.data.error ?? "Too many requests. Please try again later.",
            });
            return;
          }

          if (!res.ok) {
            const msg =
              res.data.error ?? "Unable to process password reset.";
            if (
              res.status === 404 ||
              msg.toLowerCase().includes("email") ||
              msg.toLowerCase().includes("account")
            ) {
              setFieldErrors({ email: msg });
              scrollToFieldById("email");
            } else {
              setNotice({
                type: "error",
                message: msg,
              });
            }
            return;
          }

          rotateIdempotencyKey();
          setResetCode("");
          setForgotStep("verify-code");
          setNotice({
            type: "success",
            message:
              res.data.message ??
              "Reset instructions sent to your email address.",
          });
        } else if (forgotStep === "verify-code") {
          const res = await postIdempotent<{
            message?: string;
            error?: string;
            codeVerified?: boolean;
          }>(
            "/api/auth/forgot-password",
            {
              email: trimmedEmail,
              code: resetCode.trim(),
              verifyOnly: true,
            },
            idempotencyKey
          );

          if (res.status === 429) {
            setCooldownUntil(Date.now() + 10_000);
            setNotice({
              type: "error",
              message:
                res.data.error ?? "Too many requests. Please try again later.",
            });
            return;
          }

          if (!res.ok) {
            const msg = res.data.error ?? "Invalid verification code.";
            setFieldErrors((prev) => ({ ...prev, resetCode: msg }));
            scrollToFieldById("reset-code");
            return;
          }

          rotateIdempotencyKey();
          setForgotStep("reset");
          setNotice({
            type: "success",
            message:
              res.data.message ??
              "Code verified! You can now enter your new password.",
          });
        } else {
          const res = await postIdempotent<{
            message?: string;
            error?: string;
            resetCompleted?: boolean;
          }>(
            "/api/auth/forgot-password",
            {
              email: trimmedEmail,
              code: resetCode.trim(),
              newPassword: resetNewPassword,
            },
            idempotencyKey
          );

          if (res.status === 429) {
            setCooldownUntil(Date.now() + 10_000);
            setNotice({
              type: "error",
              message:
                res.data.error ?? "Too many requests. Please try again later.",
            });
            return;
          }

          if (!res.ok) {
            const msg = res.data.error ?? "Unable to reset password.";
            if (msg.toLowerCase().includes("code")) {
              setFieldErrors((prev) => ({ ...prev, resetCode: msg }));
              scrollToFieldById("reset-code");
            } else if (msg.toLowerCase().includes("password")) {
              setFieldErrors((prev) => ({ ...prev, resetNewPassword: msg }));
              scrollToFieldById("reset-new-password");
            } else {
              setNotice({
                type: "error",
                message: msg,
              });
            }
            return;
          }

          rotateIdempotencyKey();
          setPassword("");
          setMode("login");
          setNotice({
            type: "success",
            message:
              res.data.message ??
              "Password reset complete! You can now log in with your new password.",
          });
        }
      }
    } catch {
      setNotice({
        type: "error",
        message:
          "Network error. Clicking submit again will safely retry with the same idempotency key.",
      });
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  }

  function handleSignOut() {
    setAuthenticatedStudent(null);
    resetSignUpFields();
    setFieldErrors({});
    setMode("login");
    setNotice(null);
    rotateIdempotencyKey();
  }

  function handleDeactivated(message: string) {
    setAuthenticatedStudent(null);
    resetSignUpFields();
    setFieldErrors({});
    setMode("login");
    setNotice({ type: "success", message });
    rotateIdempotencyKey();
  }

  const headingText =
    mode === "login"
      ? "JDJS Equipment"
      : mode === "signup"
      ? "Sign Up"
      : mode === "verify-email"
      ? "Verification Code"
      : "Reset Password";

  const inputBase =
    "w-full rounded-xl border bg-[#2c3347]/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 transition focus:outline-none focus:ring-2";
  const inputNormal =
    "border-white/12 focus:border-[#dca03a] focus:ring-[#dca03a]/35";
  const inputError =
    "border-rose-500 ring-2 ring-rose-500/30 focus:border-rose-500 focus:ring-rose-500/40";

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0d111c] px-4 py-8 sm:px-6">
      {/* Full-bleed campus backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <Image
          src="/images/jdjs-campus.jpg"
          alt="JDJS University Campus Entrance"
          fill
          priority
          sizes="100vw"
          className="scale-105 object-cover object-center blur-[3px] brightness-75"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b101d]/55 via-[#0b101d]/45 to-[#0b101d]/75" />
      </div>

      <main className="relative z-10 flex w-full justify-center">
        {authenticatedStudent ? (
          <UniversityPortal
            student={authenticatedStudent}
            onSignOut={handleSignOut}
            onProfileUpdate={(updated) => setAuthenticatedStudent(updated)}
            onAccountDeactivated={handleDeactivated}
          />
        ) : (
          <section
            aria-labelledby="auth-card-title"
            className={`w-full rounded-2xl border border-white/12 bg-[#141c2c]/92 shadow-[0_24px_64px_rgba(0,0,0,0.58)] backdrop-blur-xl ${
              mode === "signup"
                ? "max-w-[960px] p-5 sm:p-6"
                : "max-w-[420px] p-6 sm:p-8"
            }`}
          >
            {/* Brand Header */}
            <div className="flex items-center justify-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0f1522] p-1 shadow-sm">
                <Image
                  src="/images/jdjs-logo.png"
                  alt="JDJS University Crest"
                  width={36}
                  height={36}
                  priority
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="text-left">
                <p className="text-sm font-bold tracking-[0.06em] text-white uppercase">
                  JDJS University
                </p>
                <p className="text-[10px] font-medium tracking-[0.18em] text-[#dca03a] uppercase">
                  Equipment Borrowing System
                </p>
              </div>
            </div>

            <h1
              id="auth-card-title"
              className="mt-6 text-center text-2xl font-bold tracking-tight text-white"
            >
              {headingText}
            </h1>

            {mode !== "login" && (
              <p className="mt-1.5 text-center text-xs text-slate-300">
                {mode === "signup"
                  ? "Complete your details below to create your JDJS Equipment account."
                  : mode === "verify-email"
                  ? `Enter the 6-digit verification code sent to ${email.trim().toLowerCase()}.`
                  : forgotStep === "request"
                  ? "Enter your email address to receive a 6-digit password reset code."
                  : forgotStep === "verify-code"
                  ? `Enter the 6-digit code sent to ${email.trim().toLowerCase()} to verify.`
                  : "Code verified. Enter your new password below."}
              </p>
            )}

            {notice && notice.type === "success" && (
              <div
                ref={noticeRef}
                role="status"
                aria-live="polite"
                className="mt-5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200"
              >
                {notice.message}
              </div>
            )}

            <form
              key={mode}
              onSubmit={handleSubmit}
              autoComplete="off"
              noValidate
              className="dark-auth-form mt-6 space-y-4"
            >
              {/* VERIFY EMAIL CODE STEP */}
              {mode === "verify-email" && (
                <div>
                  <label
                    htmlFor="verification-code"
                    className="mb-1.5 block text-xs font-medium text-slate-200"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="verification-code"
                    name="verificationCode"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="one-time-code"
                    placeholder="000000"
                    value={verificationCode}
                    onChange={(e) =>
                      updateField(
                        setVerificationCode,
                        "verificationCode",
                        e.target.value.replace(/\D/g, "")
                      )
                    }
                    aria-invalid={Boolean(fieldErrors.verificationCode)}
                    className={`${inputBase} text-center font-mono text-lg tracking-[0.35em] ${
                      fieldErrors.verificationCode ? inputError : inputNormal
                    }`}
                  />
                  {fieldErrors.verificationCode && (
                    <p className="mt-1 text-xs text-rose-300">
                      {fieldErrors.verificationCode}
                    </p>
                  )}

                  <div className="mt-2.5 flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => switchMode("signup")}
                      className="cursor-pointer text-slate-400 hover:text-white"
                    >
                      ← Back to Sign Up
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleResendCode}
                      className="cursor-pointer font-semibold text-[#f0b84c] hover:underline"
                    >
                      Resend code
                    </button>
                  </div>
                </div>
              )}

              {/* SIGN UP FIELDS */}
              {mode === "signup" && (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label
                        htmlFor="last-name"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        Last Name
                      </label>
                      <input
                        id="last-name"
                        name="lastName"
                        type="text"
                        autoComplete="family-name"
                        placeholder="e.g. Dela Cruz"
                        value={lastName}
                        onChange={(e) =>
                          updateField(
                            setLastName,
                            "lastName",
                            e.target.value.replace(/\d/g, "")
                          )
                        }
                        aria-invalid={Boolean(fieldErrors.lastName)}
                        className={`${inputBase} ${
                          fieldErrors.lastName ? inputError : inputNormal
                        }`}
                      />
                      {fieldErrors.lastName && (
                        <p className="mt-1 text-xs text-rose-300">
                          {fieldErrors.lastName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="first-name"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        First Name
                      </label>
                      <input
                        id="first-name"
                        name="firstName"
                        type="text"
                        autoComplete="given-name"
                        placeholder="e.g. Juan"
                        value={firstName}
                        onChange={(e) =>
                          updateField(
                            setFirstName,
                            "firstName",
                            e.target.value.replace(/\d/g, "")
                          )
                        }
                        aria-invalid={Boolean(fieldErrors.firstName)}
                        className={`${inputBase} ${
                          fieldErrors.firstName ? inputError : inputNormal
                        }`}
                      />
                      {fieldErrors.firstName && (
                        <p className="mt-1 text-xs text-rose-300">
                          {fieldErrors.firstName}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="middle-name"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        Middle Name
                      </label>
                      <input
                        id="middle-name"
                        name="middleName"
                        type="text"
                        autoComplete="additional-name"
                        placeholder="e.g. Mendoza"
                        value={middleName}
                        onChange={(e) =>
                          updateField(
                            setMiddleName,
                            "middleName",
                            e.target.value.replace(/\d/g, "")
                          )
                        }
                        className={`${inputBase} ${inputNormal}`}
                      />
                    </div>

                    <CustomDropdown
                      id="extension"
                      label="Extension"
                      theme="dark"
                      value={extension}
                      onChange={(val) =>
                        updateField(setExtension, "extension", val)
                      }
                      options={EXTENSION_OPTIONS}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                    <div className="lg:col-span-2">
                      <CustomDropdown
                        id="sex"
                        label="Sex"
                        theme="dark"
                        placeholder="Select sex"
                        value={sex}
                        hasError={Boolean(fieldErrors.sex)}
                        onChange={(val) => updateField(setSex, "sex", val)}
                        options={SEX_OPTIONS}
                      />
                      {fieldErrors.sex && (
                        <p className="mt-1 text-xs text-rose-300">
                          {fieldErrors.sex}
                        </p>
                      )}
                    </div>

                    {/* Single Contact Number input with country choice */}
                    <div className="lg:col-span-4">
                      <label
                        htmlFor="contact-number"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        Contact Number
                      </label>
                      {(() => {
                        const activeCountry =
                          COUNTRY_DIAL_OPTIONS.find(
                            (c) => c.code === countryCode
                          ) ?? COUNTRY_DIAL_OPTIONS[0];
                        return (
                          <div
                            className={`flex items-center rounded-xl border bg-[#2c3347]/80 transition focus-within:ring-2 ${
                              fieldErrors.contactNumber
                                ? inputError
                                : inputNormal
                            }`}
                          >
                            <CustomDropdown
                              id="signup-country-code"
                              theme="dark"
                              value={countryCode}
                              onChange={(nextCode) => {
                                setCountryCode(nextCode);
                                const nextCountry =
                                  COUNTRY_DIAL_OPTIONS.find(
                                    (c) => c.code === nextCode
                                  ) ?? COUNTRY_DIAL_OPTIONS[0];
                                setContactNumber((prev) =>
                                  prev.slice(0, nextCountry.maxDigits)
                                );
                                setFieldErrors((prev) => ({
                                  ...prev,
                                  contactNumber: "",
                                }));
                                rotateIdempotencyKey();
                              }}
                              options={COUNTRY_DIAL_OPTIONS.map((c) => ({
                                value: c.code,
                                label: `${c.code} (${c.prefix})`,
                              }))}
                              className="shrink-0"
                              buttonClassName="rounded-none rounded-l-xl border-0 border-r border-white/10 bg-[#23293a] py-2.5 pr-2.5 pl-3 text-xs font-semibold text-[#dca03a] hover:border-white/10 focus-visible:ring-0"
                              menuClassName="min-w-[170px]"
                            />
                            <input
                              id="contact-number"
                              name="contactNumber"
                              type="tel"
                              inputMode="numeric"
                              maxLength={activeCountry.maxDigits}
                              autoComplete="tel-national"
                              placeholder={
                                countryCode === "PH"
                                  ? "171234567"
                                  : "Enter mobile number"
                              }
                              value={contactNumber}
                              onChange={(e) => {
                                let digits = e.target.value.replace(/\D/g, "");
                                if (countryCode === "PH") {
                                  if (
                                    digits.startsWith("639") &&
                                    digits.length > 9
                                  ) {
                                    digits = digits.slice(3);
                                  } else if (
                                    digits.startsWith("09") &&
                                    digits.length > 9
                                  ) {
                                    digits = digits.slice(2);
                                  }
                                }
                                updateField(
                                  setContactNumber,
                                  "contactNumber",
                                  digits.slice(0, activeCountry.maxDigits)
                                );
                              }}
                              aria-invalid={Boolean(fieldErrors.contactNumber)}
                              className="w-full rounded-r-xl bg-transparent px-3 py-2.5 text-sm text-white placeholder:text-slate-400 focus:outline-none"
                            />
                          </div>
                        );
                      })()}
                      {fieldErrors.contactNumber && (
                        <p className="mt-1 text-xs text-rose-300">
                          {fieldErrors.contactNumber}
                        </p>
                      )}
                    </div>

                  {/* Birthdate & Automatic Age */}
                    <div className="lg:col-span-4">
                      <BirthdatePicker
                        id="signup-birthdate"
                        label="Birthdate"
                        theme="dark"
                        value={birthdate}
                        error={fieldErrors.birthdate}
                        onChange={(iso) =>
                          updateField(setBirthdate, "birthdate", iso)
                        }
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label
                        htmlFor="signup-age"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        Age
                      </label>
                      {(() => {
                        const computedAge = calculateAgeFromIso(birthdate);
                        return (
                          <input
                            id="signup-age"
                            type="text"
                            readOnly
                            tabIndex={-1}
                            value={
                              computedAge !== null
                                ? `${computedAge} ${computedAge === 1 ? "yr" : "yrs"}`
                                : "—"
                            }
                            aria-label="Calculated age"
                            className="w-full cursor-default rounded-xl border border-white/12 bg-[#2c3347]/60 px-3.5 py-2.5 text-sm font-medium text-slate-200 focus:outline-none"
                          />
                        );
                      })()}
                    </div>
                  </div>
                </>
              )}

              {/* Email Address (Login & Forgot Request) */}
              {(mode === "login" ||
                (mode === "forgot" && forgotStep === "request")) && (
                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block text-xs font-medium text-slate-200"
                  >
                    Email Address
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="off"
                    placeholder="e.g. sherepotpot@gmail.com"
                    value={email}
                    onChange={(e) =>
                      updateField(setEmail, "email", e.target.value)
                    }
                    aria-invalid={Boolean(fieldErrors.email)}
                    className={`${inputBase} ${
                      fieldErrors.email ? inputError : inputNormal
                    }`}
                  />
                  {fieldErrors.email && (
                    <p className="mt-1 text-xs text-rose-300">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
              )}

              {/* Forgot Password Step 2: Verify 6-Digit Code */}
              {mode === "forgot" && forgotStep === "verify-code" && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="reset-code"
                      className="block text-xs font-medium text-slate-200"
                    >
                      6-Digit Verification Code
                    </label>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={async () => {
                        if (inFlightRef.current || isSubmitting) return;
                        if (!checkSpamLimit()) return;
                        inFlightRef.current = true;
                        setIsSubmitting(true);
                        setNotice(null);
                        try {
                          const res = await postIdempotent<{
                            message?: string;
                            error?: string;
                          }>(
                            "/api/auth/forgot-password",
                            { email: email.trim().toLowerCase() },
                            getOrCreateIdempotencyKey()
                          );
                          if (!res.ok) {
                            setNotice({
                              type: "error",
                              message:
                                res.data.error ?? "Unable to resend code.",
                            });
                            return;
                          }
                          rotateIdempotencyKey();
                          setNotice({
                            type: "success",
                            message:
                              res.data.message ??
                              "A new reset code has been sent to your email.",
                          });
                        } finally {
                          inFlightRef.current = false;
                          setIsSubmitting(false);
                        }
                      }}
                      className="cursor-pointer text-xs font-semibold text-[#f0b84c] hover:underline disabled:opacity-50"
                    >
                      Resend code
                    </button>
                  </div>
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    value={resetCode}
                    onChange={(e) =>
                      updateField(
                        setResetCode,
                        "resetCode",
                        e.target.value.replace(/\D/g, "")
                      )
                    }
                    className={`${inputBase} text-center font-mono text-lg tracking-[0.35em] ${
                      fieldErrors.resetCode ? inputError : inputNormal
                    }`}
                  />
                  {fieldErrors.resetCode && (
                    <p className="mt-1 text-xs text-rose-300">
                      {fieldErrors.resetCode}
                    </p>
                  )}
                </div>
              )}

              {/* Forgot Password Step 3: New Password (unlocked after code matches) */}
              {mode === "forgot" && forgotStep === "reset" && (
                <>
                  <PasswordField
                    id="reset-new-password"
                    label="New Password"
                    theme="dark"
                    placeholder="At least 8 characters"
                    value={resetNewPassword}
                    showStrength
                    hint="8+ chars with uppercase, lowercase, number, and symbol."
                    error={fieldErrors.resetNewPassword}
                    onChange={(val) =>
                      updateField(setResetNewPassword, "resetNewPassword", val)
                    }
                  />

                  <PasswordField
                    id="reset-confirm-password"
                    label="Confirm New Password"
                    theme="dark"
                    placeholder="Re-enter new password"
                    value={resetConfirmPassword}
                    error={
                      fieldErrors.resetConfirmPassword ||
                      (resetConfirmPassword.length > 0 &&
                      resetConfirmPassword !== resetNewPassword
                        ? "Passwords do not match."
                        : undefined)
                    }
                    onChange={(val) =>
                      updateField(
                        setResetConfirmPassword,
                        "resetConfirmPassword",
                        val
                      )
                    }
                  />
                </>
              )}

              {/* Email + Password (Login & Sign Up) */}
              {(mode === "login" || mode === "signup") && (
                <div
                  className={
                    mode === "signup"
                      ? "grid grid-cols-1 gap-3 lg:grid-cols-3"
                      : ""
                  }
                >
                  {mode === "signup" && (
                    <div>
                      <label
                        htmlFor="email"
                        className="mb-1.5 block text-xs font-medium text-slate-200"
                      >
                        Email Address
                      </label>
                      <input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="off"
                        placeholder="e.g. sherepotpot@gmail.com"
                        value={email}
                        onChange={(e) =>
                          updateField(setEmail, "email", e.target.value)
                        }
                        aria-invalid={Boolean(fieldErrors.email)}
                        className={`${inputBase} ${
                          fieldErrors.email ? inputError : inputNormal
                        }`}
                      />
                      {fieldErrors.email && (
                        <p className="mt-1 text-xs text-rose-300">
                          {fieldErrors.email}
                        </p>
                      )}
                    </div>
                  )}
                  <div>
                    <PasswordField
                      id="password"
                      name="password"
                      label={mode === "signup" ? "Set a Password" : "Password"}
                      theme="dark"
                      autoComplete="new-password"
                      value={password}
                      showStrength={mode === "signup"}
                      hint={
                        mode === "signup"
                          ? "8+ chars with uppercase, lowercase, number, and symbol."
                          : undefined
                      }
                      error={fieldErrors.password}
                      onChange={(val) =>
                        updateField(setPassword, "password", val)
                      }
                    />

                    {mode === "login" && (
                      <div className="mt-2 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => switchMode("forgot")}
                          className="cursor-pointer text-xs font-medium text-[#f0b84c] transition hover:text-[#f8cd75] focus-visible:outline-none focus-visible:underline"
                        >
                          Forgot Password?
                        </button>
                      </div>
                    )}
                  </div>

                  {mode === "signup" && (
                    <PasswordField
                      id="confirm-password"
                      name="confirmPassword"
                      label="Confirm Password"
                      theme="dark"
                      autoComplete="new-password"
                      value={confirmPassword}
                      error={
                        fieldErrors.confirmPassword ||
                        (confirmPassword.length > 0 &&
                        confirmPassword !== password
                          ? "Passwords do not match."
                          : undefined)
                      }
                      onChange={(val) =>
                        updateField(setConfirmPassword, "confirmPassword", val)
                      }
                    />
                  )}
                </div>
              )}

              {/* Primary & Secondary Actions */}
              <div className="space-y-3 pt-2">
                {(notice?.type === "error" ||
                  Object.keys(fieldErrors).length > 0) && (
                  <p
                    role="alert"
                    className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
                  >
                    {notice?.type === "error"
                      ? notice.message
                      : Object.values(fieldErrors)[0]}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#dca03a] px-4 py-2.5 text-sm font-bold text-[#141926] shadow-md shadow-[#dca03a]/20 transition hover:bg-[#c78d28] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dca03a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#141c2c] disabled:cursor-not-allowed disabled:opacity-65"
                >
                  {isSubmitting && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-[#141926]/30 border-t-[#141926]"
                    />
                  )}
                  {isSubmitting
                    ? "Please wait..."
                    : mode === "login"
                    ? "Login"
                    : mode === "signup" || mode === "verify-email"
                    ? "Sign Up"
                    : forgotStep === "request"
                    ? "Send Reset Code"
                    : forgotStep === "verify-code"
                    ? "Verify Code"
                    : "Reset Password"}
                </button>

                {mode === "login" ? (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => switchMode("signup")}
                    className="w-full cursor-pointer rounded-xl border border-white/15 bg-[#282f42]/90 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#323b52] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Sign Up
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => switchMode("login")}
                    className="w-full cursor-pointer rounded-xl border border-white/15 bg-[#282f42]/90 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#323b52] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Back to Login
                  </button>
                )}
              </div>
            </form>

            <p className="mt-6 text-center text-xs italic text-slate-400">
              &ldquo;Learn Grow Achieve Together&rdquo;
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

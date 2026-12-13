"use client";

import Image from "next/image";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import AdminPortal, { AdminProfile } from "@/components/AdminPortal";

interface StatusNotice {
  type: "error" | "success";
  message: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AdminLanding() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<StatusNotice | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [authenticatedAdmin, setAuthenticatedAdmin] =
    useState<AdminProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    async function restoreSession() {
      try {
        const response = await fetch("/api/admin/session", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.ok) {
          const { admin } = (await response.json()) as { admin: AdminProfile };
          if (!controller.signal.aborted) setAuthenticatedAdmin(admin);
        }
      } catch {
        // The sign-in form remains available when session restoration fails.
      } finally {
        if (!controller.signal.aborted) setCheckingSession(false);
      }
    }
    void restoreSession();
    return () => controller.abort();
  }, []);

  function clearFieldError(fieldName: string) {
    if (fieldErrors[fieldName]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[fieldName];
        return next;
      });
    }
    if (notice) setNotice(null);
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (!EMAIL_PATTERN.test(email.trim())) {
      errors.email = "Enter a valid administrator email address.";
    }
    if (!password || new TextEncoder().encode(password).length > 72) {
      errors.password = "Enter your JDJS Equipment Borrowing password (up to 72 bytes).";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (checkingSession || inFlightRef.current || !validateForm()) return;

    inFlightRef.current = true;
    setIsSubmitting(true);
    setNotice(null);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = (await response.json()) as { error?: string; admin?: AdminProfile };
      if (!response.ok || !result.admin) {
        setNotice({
          type: "error",
          message: result.error ?? "Unable to sign in.",
        });
        return;
      }

      setPassword("");
      setAuthenticatedAdmin(result.admin);
    } catch {
      setNotice({
        type: "error",
        message: "Network error. Please try again.",
      });
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleSignOut(): Promise<boolean> {
    try {
      const response = await fetch("/api/admin/session", { method: "DELETE" });
      if (!response.ok) return false;
      setAuthenticatedAdmin(null);
      setNotice({ type: "success", message: "Signed out of the Admin Console." });
      return true;
    } catch {
      return false;
    }
  }

  const handleSessionExpired = useCallback((message: string) => {
    setAuthenticatedAdmin(null);
    setNotice({ type: "error", message });
  }, []);

  const inputBase =
    "w-full rounded-xl border bg-[#2c3347]/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-400 transition focus:outline-none focus:ring-2";
  const inputNormal =
    "border-white/12 focus:border-[#dca03a] focus:ring-[#dca03a]/35";
  const inputError =
    "border-rose-400/80 focus:border-rose-400 focus:ring-rose-400/30";

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0d111c] px-4 py-8 sm:px-6">
      {/* Full-bleed campus backdrop matching User UI */}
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
        {checkingSession ? (
          <p role="status" className="self-center text-sm text-white">Checking admin session…</p>
        ) : authenticatedAdmin ? (
          <AdminPortal
            admin={authenticatedAdmin}
            onSignOut={handleSignOut}
            onSessionExpired={handleSessionExpired}
          />
        ) : (
          <section
            aria-labelledby="admin-auth-title"
            className="w-full max-w-[420px] rounded-2xl border border-white/12 bg-[#141c2c]/92 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.58)] backdrop-blur-xl sm:p-8"
          >
            {/* Brand Header matching User UI */}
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
                  Admin Control Console
                </p>
              </div>
            </div>

            <h1
              id="admin-auth-title"
              className="mt-6 text-center text-2xl font-bold tracking-tight text-white"
            >
              Admin Sign In
            </h1>

            <p className="mt-1.5 text-center text-xs text-slate-300">
              Sign in to manage equipment inventory, borrow requests, and member
              accounts.
            </p>

            {notice && notice.type === "success" && (
              <div
                role="status"
                aria-live="polite"
                className="mt-5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-200"
              >
                {notice.message}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              autoComplete="off"
              noValidate
              className="mt-5 space-y-4"
            >
              <div>
                <label
                  htmlFor="admin-email"
                  className="mb-1.5 block text-xs font-medium text-slate-200"
                >
                  Administrator Email
                </label>
                <input
                  id="admin-email"
                  name="admin_email_input"
                  type="email"
                  autoComplete="off"
                  readOnly
                  onFocus={(e) => e.currentTarget.removeAttribute("readonly")}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError("email");
                  }}
                  placeholder="admin@jdjs.edu"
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

              <div>
                <label
                  htmlFor="admin-password"
                  className="mb-1.5 block text-xs font-medium text-slate-200"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    name="admin_password_input"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    readOnly
                    onFocus={(e) => e.currentTarget.removeAttribute("readonly")}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearFieldError("password");
                    }}
                    placeholder="••••••••"
                    className={`w-full rounded-xl border bg-[#2c3347]/80 py-2.5 pr-11 pl-3.5 text-sm text-white placeholder:text-slate-400 transition focus:outline-none focus:ring-2 ${
                      fieldErrors.password ? inputError : inputNormal
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex cursor-pointer items-center px-3.5 text-slate-400 transition hover:text-slate-200 focus-visible:text-white focus-visible:outline-none"
                  >
                    {showPassword ? (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        className="h-4 w-4"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M3 3l18 18M10.58 10.58a2 2 0 002.83 2.83M9.88 4.24A9.77 9.77 0 0112 4c5 0 9.27 3.11 11 7.5a11.83 11.83 0 01-4.3 5.36M6.61 6.61A11.84 11.84 0 001 11.5C2.73 15.89 7 19 12 19a9.7 9.7 0 004.39-1.04"
                        />
                      </svg>
                    ) : (
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        className="h-4 w-4"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M2.062 12.348a1 1 0 010-.696 10.75 10.75 0 0119.876 0 1 1 0 010 .696 10.75 10.75 0 01-19.876 0z"
                        />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p className="mt-1 text-xs text-rose-300">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div className="space-y-2.5 pt-2">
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
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#dca03a] px-4 py-2.5 text-sm font-semibold text-[#141926] shadow-md shadow-[#dca03a]/20 transition hover:bg-[#c78d28] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#dca03a] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin rounded-full border-2 border-[#141926]/30 border-t-[#141926]"
                    />
                  )}
                  {isSubmitting ? "Please wait..." : "Login"}
                </button>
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

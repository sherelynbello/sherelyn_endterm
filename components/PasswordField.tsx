"use client";

import { type KeyboardEvent, useState } from "react";
import { getPasswordStrength } from "@/lib/password";

interface PasswordFieldProps {
  id: string;
  name?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  minLength?: number;
  theme?: "dark" | "light";
  error?: string;
  hint?: string;
  showStrength?: boolean;
}

export default function PasswordField({
  id,
  name,
  label,
  value,
  onChange,
  placeholder = "••••••••",
  autoComplete = "new-password",
  required,
  minLength,
  theme = "light",
  error,
  hint,
  showStrength = false,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const isDark = theme === "dark";

  function syncCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLockOn(event.getModifierState("CapsLock"));
  }
  const strength = showStrength && value.length > 0 ? getPasswordStrength(value) : null;

  const strengthColor =
    strength?.level === "strong"
      ? "bg-emerald-500"
      : strength?.level === "good"
      ? "bg-sky-500"
      : strength?.level === "fair"
      ? "bg-amber-500"
      : "bg-rose-500";

  const strengthTextColor =
    strength?.level === "strong"
      ? isDark
        ? "text-emerald-300"
        : "text-emerald-700"
      : strength?.level === "good"
      ? isDark
        ? "text-sky-300"
        : "text-sky-700"
      : strength?.level === "fair"
      ? isDark
        ? "text-amber-300"
        : "text-amber-700"
      : isDark
      ? "text-rose-300"
      : "text-rose-600";

  return (
    <div>
      {label && (
        <label
          htmlFor={id}
          className={`mb-1.5 block text-xs font-medium ${
            isDark ? "text-slate-200" : "font-semibold text-slate-700"
          }`}
        >
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required={required}
          minLength={minLength}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={syncCapsLock}
          onKeyUp={syncCapsLock}
          onBlur={() => setCapsLockOn(false)}
          aria-invalid={Boolean(error)}
          className={`w-full rounded-xl border py-2.5 pr-11 pl-3.5 text-sm transition focus:outline-none ${
            isDark
              ? `bg-[#2c3347]/80 text-white placeholder:text-slate-400 focus:ring-2 ${
                  error
                    ? "border-rose-500 ring-2 ring-rose-500/30 focus:border-rose-500 focus:ring-rose-500/40"
                    : "border-white/12 focus:border-[#dca03a] focus:ring-[#dca03a]/35"
                }`
              : `bg-white text-slate-800 placeholder:text-slate-400 ${
                  error
                    ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                    : "border-slate-200 focus:border-[#dca03a]"
                }`
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className={`absolute inset-y-0 right-0 flex cursor-pointer items-center px-3.5 transition focus-visible:outline-none ${
            isDark
              ? "text-slate-400 hover:text-slate-200 focus-visible:text-white"
              : "text-slate-400 hover:text-slate-700 focus-visible:text-slate-900"
          }`}
        >
          {visible ? (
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

      {capsLockOn && (
        <p
          role="status"
          aria-live="polite"
          className={`mt-1.5 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
            isDark
              ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <span aria-hidden="true">⇪</span>
          <span>Caps Lock is on</span>
        </p>
      )}

      {strength && (
        <div className="mt-1.5 space-y-1">
          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-4 gap-1">
              {[1, 2, 3, 4].map((step) => (
                <div
                  key={step}
                  className={`h-1 rounded-full transition-colors ${
                    step <= strength.score
                      ? strengthColor
                      : isDark
                      ? "bg-white/10"
                      : "bg-slate-200"
                  }`}
                />
              ))}
            </div>
            <span className={`text-[11px] font-bold ${strengthTextColor}`}>
              {strength.label}
            </span>
          </div>
          {strength.level !== "strong" && (
            <p
              className={`text-[11px] ${
                isDark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              Need: {!strength.checks.length ? "8+ chars" : ""}
              {!strength.checks.length &&
              (!strength.checks.upper ||
                !strength.checks.lower ||
                !strength.checks.digit ||
                !strength.checks.symbol)
                ? ", "
                : ""}
              {[
                !strength.checks.upper ? "uppercase" : "",
                !strength.checks.lower ? "lowercase" : "",
                !strength.checks.digit ? "number" : "",
                !strength.checks.symbol ? "symbol" : "",
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          )}
        </div>
      )}

      {error ? (
        <p
          className={`mt-1 text-xs ${
            isDark ? "text-rose-300" : "font-medium text-rose-600"
          }`}
        >
          {error}
        </p>
      ) : hint && !strength ? (
        <p
          className={`mt-1 text-[11px] ${
            isDark ? "text-slate-400" : "text-slate-400"
          }`}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

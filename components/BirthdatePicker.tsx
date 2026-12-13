"use client";

interface BirthdatePickerProps {
  id: string;
  label?: string;
  value: string;
  onChange: (isoDate: string) => void;
  onInvalidChange?: (invalidReason: string | null) => void;
  theme?: "dark" | "light";
  error?: string;
}

function getTodayIsoLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

export function calculateAgeFromIso(isoDate: string): number | null {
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

export default function BirthdatePicker({
  id,
  label = "Birthdate",
  value,
  onChange,
  onInvalidChange,
  theme = "light",
  error,
}: BirthdatePickerProps) {
  const isDark = theme === "dark";
  const todayIso = getTodayIsoLocal();

  function handleDateChange(nextValue: string) {
    const trimmed = nextValue.trim();
    if (!trimmed) {
      onInvalidChange?.(null);
      onChange("");
      return;
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && trimmed > todayIso) {
      const msg = "Birthdate cannot be in the future.";
      onInvalidChange?.(msg);
      onChange(trimmed);
      return;
    }

    onInvalidChange?.(null);
    onChange(trimmed);
  }

  return (
    <div>
      {label && (
        <label
          htmlFor={id}
          className={`mb-1.5 block text-xs ${
            isDark
              ? "font-medium text-slate-200"
              : "font-semibold text-slate-700"
          }`}
        >
          {label}
        </label>
      )}
      <input
        id={id}
        type="date"
        min="1900-01-01"
        max={todayIso}
        value={value}
        onChange={(e) => handleDateChange(e.target.value)}
        aria-invalid={Boolean(error)}
        style={{ colorScheme: isDark ? "dark" : "light" }}
        className={`w-full rounded-xl border px-3.5 py-2.5 text-sm transition focus:outline-none focus:ring-2 ${
          isDark
            ? `bg-[#2c3347]/80 text-white ${
                error
                  ? "border-rose-400/80 focus:border-rose-400 focus:ring-rose-400/30"
                  : "border-white/12 focus:border-[#dca03a] focus:ring-[#dca03a]/35"
              }`
            : `bg-white text-slate-800 ${
                error
                  ? "border-rose-500 focus:border-rose-500 focus:ring-rose-500/25"
                  : "border-slate-200 focus:border-[#dca03a] focus:ring-[#dca03a]/25"
              }`
        }`}
      />
      {error && (
        <p
          className={`mt-1 text-xs ${
            isDark ? "text-rose-300" : "font-medium text-rose-600"
          }`}
        >
          {error}
        </p>
      )}
    </div>
  );
}

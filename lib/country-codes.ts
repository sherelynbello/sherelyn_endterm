export interface CountryDialOption {
  code: string;
  label: string;
  prefix: string;
  dialCode: string;
  maxDigits: number;
}

export const COUNTRY_DIAL_OPTIONS: readonly CountryDialOption[] = [
  { code: "PH", label: "Philippines (+63)", prefix: "+63 9", dialCode: "+63", maxDigits: 9 },
  { code: "US", label: "United States (+1)", prefix: "+1", dialCode: "+1", maxDigits: 10 },
  { code: "UK", label: "United Kingdom (+44)", prefix: "+44", dialCode: "+44", maxDigits: 10 },
  { code: "JP", label: "Japan (+81)", prefix: "+81", dialCode: "+81", maxDigits: 10 },
  { code: "KR", label: "South Korea (+82)", prefix: "+82", dialCode: "+82", maxDigits: 10 },
  { code: "SG", label: "Singapore (+65)", prefix: "+65", dialCode: "+65", maxDigits: 8 },
  { code: "AU", label: "Australia (+61)", prefix: "+61", dialCode: "+61", maxDigits: 9 },
  { code: "AE", label: "UAE (+971)", prefix: "+971", dialCode: "+971", maxDigits: 9 },
  { code: "SA", label: "Saudi Arabia (+966)", prefix: "+966", dialCode: "+966", maxDigits: 9 },
  { code: "IN", label: "India (+91)", prefix: "+91", dialCode: "+91", maxDigits: 10 },
] as const;

export function parseContactNumber(raw: string): {
  countryCode: string;
  localDigits: string;
} {
  const trimmed = raw.trim();
  const digitsOnly = trimmed.replace(/\D/g, "");

  if (!digitsOnly) {
    return { countryCode: "PH", localDigits: "" };
  }

  if (trimmed.startsWith("+639") || digitsOnly.startsWith("639")) {
    return { countryCode: "PH", localDigits: digitsOnly.slice(3, 12) };
  }
  if (digitsOnly.startsWith("09") && digitsOnly.length >= 10) {
    return { countryCode: "PH", localDigits: digitsOnly.slice(2, 11) };
  }

  // Match longer dial codes first (e.g. +971, +966 before +1)
  const sorted = [...COUNTRY_DIAL_OPTIONS].sort(
    (a, b) => b.dialCode.length - a.dialCode.length
  );
  for (const c of sorted) {
    if (trimmed.startsWith(c.dialCode)) {
      const codeDigits = c.dialCode.replace(/\D/g, "");
      return {
        countryCode: c.code,
        localDigits: digitsOnly.slice(codeDigits.length, codeDigits.length + c.maxDigits),
      };
    }
  }

  return { countryCode: "PH", localDigits: digitsOnly.slice(0, 9) };
}

export function formatContactNumber(
  countryCode: string,
  localDigits: string
): string {
  const clean = localDigits.replace(/\D/g, "");
  if (!clean) return "";
  if (countryCode === "PH") {
    return `+639${clean}`;
  }
  const opt =
    COUNTRY_DIAL_OPTIONS.find((c) => c.code === countryCode) ??
    COUNTRY_DIAL_OPTIONS[0];
  return `${opt.dialCode}${clean}`;
}

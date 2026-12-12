export function validateStrongPassword(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters.";
  }

  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  if (!hasUpper || !hasLower || !hasDigit || !hasSymbol) {
    return "Use a strong password (8+ chars with uppercase, lowercase, number, and symbol).";
  }

  return null;
}

export interface PasswordStrengthInfo {
  level: "weak" | "fair" | "good" | "strong";
  label: "Weak" | "Fair" | "Good" | "Strong";
  score: 1 | 2 | 3 | 4;
  checks: {
    length: boolean;
    upper: boolean;
    lower: boolean;
    digit: boolean;
    symbol: boolean;
  };
}

export function getPasswordStrength(password: string): PasswordStrengthInfo {
  const checks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^A-Za-z0-9]/.test(password),
  };

  const varietyCount = [
    checks.upper,
    checks.lower,
    checks.digit,
    checks.symbol,
  ].filter(Boolean).length;

  if (!checks.length || varietyCount <= 1) {
    return { level: "weak", label: "Weak", score: 1, checks };
  }
  if (varietyCount === 2) {
    return { level: "fair", label: "Fair", score: 2, checks };
  }
  if (varietyCount === 3) {
    return { level: "good", label: "Good", score: 3, checks };
  }
  return { level: "strong", label: "Strong", score: 4, checks };
}

export function getTodayIsoLocal(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function validateBirthdate(iso: string): string | null {
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return "Enter a valid birthdate.";
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const currentYear = new Date().getFullYear();

  if (year < 1900 || year > currentYear) {
    return `Birth year must be between 1900 and ${currentYear}.`;
  }
  if (month < 1 || month > 12) {
    return "Enter a valid birth month.";
  }

  const maxDayInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > maxDayInMonth) {
    return `Selected month only has ${maxDayInMonth} days.`;
  }

  const todayIso = getTodayIsoLocal();
  if (trimmed > todayIso) {
    return "Birthdate cannot be in the future.";
  }

  return null;
}

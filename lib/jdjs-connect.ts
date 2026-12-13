export interface JdjsCourse {
  id: string;
  name: string;
  college: string | null;
}

export interface JdjsCatalog {
  colleges: string[];
  courses: JdjsCourse[];
  source: "jdjs" | "fallback";
}

export interface ConnectedSiteAdmin {
  id: string;
  displayName: string;
  role: string;
  site: string;
}

const FALLBACK_CATALOG: JdjsCatalog = {
  colleges: [
    "College of Computer Studies",
    "College of Engineering & Technology",
    "College of Arts & Sciences",
    "College of Education",
    "College of Business & Accountancy",
    "College of Nursing & Health Sciences",
    "College of Music & Performing Arts",
    "Physical Education & Athletics Department",
  ],
  courses: [
    {
      id: "CRS-BSIS",
      name: "BS Information Systems",
      college: "College of Computer Studies",
    },
    {
      id: "CRS-BSIT",
      name: "BS Information Technology",
      college: "College of Computer Studies",
    },
    {
      id: "CRS-BSCS",
      name: "BS Computer Science",
      college: "College of Computer Studies",
    },
    {
      id: "CRS-BSCE",
      name: "BS Civil Engineering",
      college: "College of Engineering & Technology",
    },
    {
      id: "CRS-BSECE",
      name: "BS Electronics Engineering",
      college: "College of Engineering & Technology",
    },
    {
      id: "CRS-BSA",
      name: "BS Accountancy",
      college: "College of Business & Accountancy",
    },
    {
      id: "CRS-BSBA",
      name: "BS Business Administration",
      college: "College of Business & Accountancy",
    },
    {
      id: "CRS-BSN",
      name: "BS Nursing",
      college: "College of Nursing & Health Sciences",
    },
    {
      id: "CRS-BSED",
      name: "BSEd",
      college: "College of Education",
    },
    {
      id: "CRS-BEED",
      name: "BEEd",
      college: "College of Education",
    },
  ],
  source: "fallback",
};

export function getJdjsBaseUrl(): string | null {
  const url = (
    process.env.JDJS_BASE_URL ??
    process.env.NEXT_PUBLIC_JDJS_BASE_URL ??
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  return url || null;
}

export function isSupabaseAdminSyncConfigured(): boolean {
  return Boolean(
    getJdjsBaseUrl() &&
      (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim() &&
      (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim()
  );
}

const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedCatalog: { data: JdjsCatalog; expiresAt: number } | null = null;

/**
 * Fetches published colleges and courses from JDJS `GET /api/public/catalog`,
 * falling back to the built-in catalog when `JDJS_BASE_URL` is not configured
 * or unavailable.
 */
export async function fetchJdjsCatalog(): Promise<JdjsCatalog> {
  if (cachedCatalog && cachedCatalog.expiresAt > Date.now()) {
    return cachedCatalog.data;
  }

  const baseUrl = getJdjsBaseUrl();
  if (!baseUrl) {
    return FALLBACK_CATALOG;
  }

  try {
    const response = await fetch(new URL("/api/public/catalog", baseUrl), {
      headers: { Accept: "application/json" },
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(1800),
    });

    if (!response.ok) {
      cachedCatalog = {
        data: FALLBACK_CATALOG,
        expiresAt: Date.now() + 60_000,
      };
      return FALLBACK_CATALOG;
    }

    const data = (await response.json()) as {
      colleges?: unknown;
      courses?: unknown;
    };

    const courses = Array.isArray(data.courses)
      ? data.courses.filter(
          (c): c is JdjsCourse =>
            Boolean(c) &&
            typeof c === "object" &&
            typeof (c as JdjsCourse).id === "string" &&
            typeof (c as JdjsCourse).name === "string"
        )
      : [];

    const rawColleges = Array.isArray(data.colleges)
      ? data.colleges.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
      : [];
    const derivedColleges = Array.from(
      new Set(
        courses
          .map((c) => c.college)
          .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
      )
    );
    const colleges = rawColleges.length > 0 ? rawColleges : derivedColleges;

    if (colleges.length === 0 && courses.length === 0) {
      return FALLBACK_CATALOG;
    }

    const resolved: JdjsCatalog = {
      colleges: colleges.length > 0 ? colleges : FALLBACK_CATALOG.colleges,
      courses: courses.length > 0 ? courses : FALLBACK_CATALOG.courses,
      source: "jdjs",
    };
    cachedCatalog = {
      data: resolved,
      expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
    };
    return resolved;
  } catch {
    cachedCatalog = {
      data: FALLBACK_CATALOG,
      expiresAt: Date.now() + 60_000,
    };
    return FALLBACK_CATALOG;
  }
}

export interface JdjsConnectedAdminSession {
  admin: ConnectedSiteAdmin;
  accessToken: string;
  expiresIn: number;
}

export type JdjsAuthError = {
  ok: false;
  status: number;
  code: string;
  error: string;
};

const ADMIN_ENDPOINT = "/api/connected-sites/equipment/auth";
const ADMIN_AUTH_MESSAGES: Record<string, string> = {
  INVALID_SIGN_IN_REQUEST: "Enter a valid email and password.",
  SIGN_IN_FAILED: "JDJS did not approve sign-in. Check your Equipment Borrowing account and password in JDJS.",
  SIGN_IN_RATE_LIMITED: "Too many sign-in attempts. Wait before trying again.",
  UNKNOWN_SITE: "JDJS does not recognize the Equipment Borrowing site.",
  TOKEN_REQUIRED: "Sign in to the Admin Console.",
  INVALID_TOKEN: "Your admin session has expired. Sign in again.",
  SITE_ACCESS_DENIED: "This account has no active Equipment Borrowing admin access in JDJS.",
  AUTH_UNAVAILABLE: "JDJS sign-in is temporarily unavailable. Try again shortly.",
  SITE_ACCESS_UNAVAILABLE: "JDJS could not check Equipment Borrowing access. Try again shortly.",
};

function getEquipmentAdminUrl(): URL | null {
  try {
    const base = new URL(process.env.JDJS_BASE_URL?.trim() ?? "");
    if (base.protocol === "https:" && !base.username && !base.password) {
      return new URL(ADMIN_ENDPOINT, base.origin);
    }
  } catch {
    // A missing or invalid origin must never receive administrator credentials.
  }
  return null;
}

function isEquipmentAdmin(admin: unknown): admin is ConnectedSiteAdmin {
  if (!admin || typeof admin !== "object") return false;
  const fields = admin as Partial<ConnectedSiteAdmin>;
  return (
    fields.site === "equipment" &&
    fields.role === "admin" &&
    typeof fields.id === "string" && fields.id.trim().length > 0 &&
    typeof fields.displayName === "string" && fields.displayName.trim().length > 0
  );
}

function jdjsAuthFailure(status: number, code: string): JdjsAuthError {
  return {
    ok: false,
    status,
    code,
    error: Object.hasOwn(ADMIN_AUTH_MESSAGES, code)
      ? ADMIN_AUTH_MESSAGES[code]
      : "JDJS returned an unexpected response. Try again shortly.",
  };
}

async function requestEquipmentAdmin(
  options: RequestInit,
  failureCode: "AUTH_UNAVAILABLE" | "SITE_ACCESS_UNAVAILABLE"
) {
  const url = getEquipmentAdminUrl();
  if (!url) {
    return jdjsAuthFailure(503, failureCode);
  }

  try {
    const response = await fetch(url, {
      ...options,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    const payload = (await response.json().catch(() => null)) as {
      admin?: unknown;
      accessToken?: unknown;
      expiresIn?: unknown;
      code?: unknown;
    } | null;

    if (response.status !== 200) {
      const receivedCode = payload?.code;
      const code = typeof receivedCode === "string" && Object.hasOwn(ADMIN_AUTH_MESSAGES, receivedCode)
        ? receivedCode
        : "UNEXPECTED_RESPONSE";
      console.warn("JDJS Equipment admin request rejected", {
        endpoint: url.origin + url.pathname,
        status: response.status,
        code,
      });
      const status = [400, 401, 403, 404, 413, 429, 503].includes(response.status)
        ? response.status : 502;
      return jdjsAuthFailure(status, code);
    }

    if (!isEquipmentAdmin(payload?.admin)) {
      return jdjsAuthFailure(502, "UNEXPECTED_RESPONSE");
    }

    return {
      ok: true as const,
      admin: payload.admin,
      accessToken: payload.accessToken,
      expiresIn: payload.expiresIn,
    };
  } catch {
    console.warn("JDJS Equipment admin request unavailable", {
      endpoint: url.origin + url.pathname,
      code: failureCode,
    });
    return jdjsAuthFailure(503, failureCode);
  }
}

export async function signInJdjsConnectedAdmin(
  email: string,
  password: string
): Promise<{ ok: true; session: JdjsConnectedAdminSession } | JdjsAuthError> {
  const result = await requestEquipmentAdmin(
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, password }),
    },
    "AUTH_UNAVAILABLE"
  );
  if (!result.ok) return result;

  const { admin, accessToken, expiresIn } = result;
  if (
    typeof accessToken !== "string" || !accessToken.trim() ||
    typeof expiresIn !== "number" || !Number.isSafeInteger(expiresIn) || expiresIn <= 0
  ) {
    return jdjsAuthFailure(502, "UNEXPECTED_RESPONSE");
  }
  return { ok: true, session: { admin, accessToken, expiresIn } };
}

export async function verifyJdjsConnectedAdminToken(
  accessToken: string
): Promise<{ ok: true; admin: ConnectedSiteAdmin } | JdjsAuthError> {
  const result = await requestEquipmentAdmin(
    { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" } },
    "SITE_ACCESS_UNAVAILABLE"
  );
  return result.ok ? { ok: true, admin: result.admin } : result;
}

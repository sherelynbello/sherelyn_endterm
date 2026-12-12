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

export function getJdjsSiteKey(): string {
  return (process.env.JDJS_SITE_KEY ?? "equipment").trim() || "equipment";
}

export function isSupabaseAdminSyncConfigured(): boolean {
  return Boolean(
    getJdjsBaseUrl() &&
      (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim() &&
      (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim()
  );
}

/**
 * Fetches published colleges and courses from JDJS `GET /api/public/catalog`,
 * falling back to the built-in catalog when `JDJS_BASE_URL` is not configured
 * or unavailable.
 */
export async function fetchJdjsCatalog(): Promise<JdjsCatalog> {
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
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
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

    return {
      colleges: colleges.length > 0 ? colleges : FALLBACK_CATALOG.colleges,
      courses: courses.length > 0 ? courses : FALLBACK_CATALOG.courses,
      source: "jdjs",
    };
  } catch {
    return FALLBACK_CATALOG;
  }
}

export interface JdjsConnectedAdminSession {
  admin: ConnectedSiteAdmin;
  accessToken: string;
  expiresIn: number;
}

/**
 * Signs an administrator in through the JDJS connected-site API:
 * `POST /api/connected-sites/<siteKey>/auth` with `{email, password}`.
 * `siteKey` is "equipment" for this Equipment Borrowing site.
 * Only `JDJS_BASE_URL` is required — JDJS holds its own Supabase keys.
 */
export async function signInJdjsConnectedAdmin(
  email: string,
  password: string
): Promise<
  | { ok: true; session: JdjsConnectedAdminSession }
  | { ok: false; status: number; code: string; error: string }
> {
  const baseUrl = getJdjsBaseUrl();
  const siteKey = getJdjsSiteKey();

  if (!baseUrl) {
    return {
      ok: false,
      status: 503,
      code: "AUTH_UNAVAILABLE",
      error: "JDJS portal URL is not configured (JDJS_BASE_URL).",
    };
  }

  try {
    const res = await fetch(
      new URL(`/api/connected-sites/${siteKey}/auth`, baseUrl),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      }
    );

    const payload = (await res.json().catch(() => ({}))) as {
      admin?: ConnectedSiteAdmin;
      accessToken?: string;
      expiresIn?: number;
      error?: string;
      code?: string;
    };

    if (res.status !== 200) {
      return {
        ok: false,
        status: res.status,
        code: payload.code ?? "SIGN_IN_FAILED",
        error:
          payload.error ??
          "JDJS sign-in failed. Check the admin account email and password.",
      };
    }

    const admin = payload.admin;
    if (
      !admin ||
      admin.site !== siteKey ||
      admin.role !== "admin" ||
      typeof admin.id !== "string"
    ) {
      return {
        ok: false,
        status: 403,
        code: "SITE_ACCESS_DENIED",
        error: "This account has no active admin access for this site.",
      };
    }

    return {
      ok: true,
      session: {
        admin,
        accessToken: payload.accessToken ?? "",
        expiresIn: payload.expiresIn ?? 3600,
      },
    };
  } catch {
    return {
      ok: false,
      status: 503,
      code: "AUTH_UNAVAILABLE",
      error: "Unable to reach the JDJS sign-in service.",
    };
  }
}

/**
 * Verifies a JDJS user access token against
 * `GET /api/connected-sites/<siteKey>/auth` on the JDJS portal.
 */
export async function verifyJdjsConnectedAdminToken(
  accessToken: string
): Promise<
  | { ok: true; admin: ConnectedSiteAdmin }
  | { ok: false; status: number; code: string; error: string }
> {
  const baseUrl = getJdjsBaseUrl();
  const siteKey = getJdjsSiteKey();

  if (!baseUrl) {
    return {
      ok: false,
      status: 503,
      code: "AUTH_UNAVAILABLE",
      error: "JDJS portal URL is not configured (JDJS_BASE_URL).",
    };
  }

  try {
    const verifyRes = await fetch(
      new URL(`/api/connected-sites/${siteKey}/auth`, baseUrl),
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
        },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      }
    );

    const payload = (await verifyRes.json().catch(() => ({}))) as {
      admin?: ConnectedSiteAdmin;
      error?: string;
      code?: string;
    };

    if (verifyRes.status !== 200) {
      return {
        ok: false,
        status: verifyRes.status,
        code: payload.code ?? "SITE_ACCESS_DENIED",
        error:
          payload.error ??
          "This account has no active admin access for this site.",
      };
    }

    const admin = payload.admin;
    if (
      !admin ||
      admin.site !== siteKey ||
      admin.role !== "admin" ||
      typeof admin.id !== "string"
    ) {
      return {
        ok: false,
        status: 403,
        code: "SITE_ACCESS_DENIED",
        error: "This account has no active admin access for this site.",
      };
    }

    return { ok: true, admin };
  } catch {
    return {
      ok: false,
      status: 503,
      code: "SITE_ACCESS_UNAVAILABLE",
      error: "Unable to verify connected-site administrator access.",
    };
  }
}

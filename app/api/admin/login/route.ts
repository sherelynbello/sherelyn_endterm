import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import { signInJdjsConnectedAdmin } from "@/lib/jdjs-connect";
import {
  EMAIL_REGEX,
  getAdminByEmail,
  normalizeEmail,
  serializeAdmin,
  verifyPassword,
} from "@/lib/university-store";
import { readJsonBody } from "@/lib/request-helpers";

interface AdminLoginPayload {
  email?: string;
  password?: string;
}

function connectedAdminPayload(
  admin: { id: string; displayName: string; site: string },
  email: string
) {
  return {
    id: admin.id,
    fullName: admin.displayName,
    email,
    department: "Equipment Control Office",
    adminId: admin.id.slice(0, 8).toUpperCase(),
    contactNumber: "—",
    roleTitle: `Connected Site Admin (${admin.site})`,
    createdAt: new Date().toISOString(),
  };
}

export async function POST(request: Request) {
  const parsed = await readJsonBody<AdminLoginPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(request, "admin:login", parsed.rawBody, async () => {
    const email = normalizeEmail(parsed.data.email ?? "");
    const password = parsed.data.password ?? "";

    if (!EMAIL_REGEX.test(email)) {
      return {
        status: 400,
        body: { error: "Enter a valid administrator email address." },
      };
    }

    if (password.length < 6) {
      return {
        status: 400,
        body: { error: "Password must be at least 6 characters." },
      };
    }

    // Primary path: JDJS connected-site admin sign-in.
    // POST {JDJS_BASE_URL}/api/connected-sites/equipment/auth with the
    // admin's email + password. No Supabase keys needed on this backend.
    const connected = await signInJdjsConnectedAdmin(email, password);
    if (connected.ok) {
      return {
        status: 200,
        body: {
          message: "Signed in to JDJS Admin Console.",
          admin: connectedAdminPayload(connected.session.admin, email),
          accessToken: connected.session.accessToken,
          expiresIn: connected.session.expiresIn,
        },
      };
    }

    // Fallback: locally registered admin accounts (admins table), for
    // admins provisioned directly in this app's own Supabase project.
    const localAdmin = await getAdminByEmail(email);
    if (localAdmin) {
      const passwordCheck = await verifyPassword(email, password);
      if (passwordCheck === "ok") {
        return {
          status: 200,
          body: {
            message: "Signed in to JDJS Admin Console.",
            admin: serializeAdmin(localAdmin),
          },
        };
      }
      if (passwordCheck === "unavailable") {
        return {
          status: 503,
          body: { error: "Authentication service is unavailable. Try again later." },
        };
      }
    }

    // Report meaningful JDJS failures (no site assignment, service down);
    // collapse plain credential failures into a generic 401.
    if (
      connected.code === "SITE_ACCESS_DENIED" ||
      connected.code === "AUTH_UNAVAILABLE" ||
      connected.code === "SITE_ACCESS_UNAVAILABLE"
    ) {
      return {
        status: connected.status >= 400 ? connected.status : 401,
        body: { error: connected.error, code: connected.code },
      };
    }

    return {
      status: 401,
      body: { error: "Invalid administrator email or password." },
    };
  });
}

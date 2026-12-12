import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import {
  ADMIN_DEPARTMENTS,
  ADMIN_INVITE_CODE,
  adminEmailExists,
  createAdmin,
  createAuthUser,
  EMAIL_REGEX,
  normalizeEmail,
  serializeAdmin,
} from "@/lib/university-store";
import { readJsonBody } from "@/lib/request-helpers";

interface AdminRegisterPayload {
  fullName?: string;
  email?: string;
  password?: string;
  department?: string;
  adminId?: string;
  contactNumber?: string;
  roleTitle?: string;
  inviteCode?: string;
}

export async function POST(request: Request) {
  const parsed = await readJsonBody<AdminRegisterPayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(request, "admin:register", parsed.rawBody, async () => {
    const fullName = (parsed.data.fullName ?? "").trim();
    const email = normalizeEmail(parsed.data.email ?? "");
    const password = parsed.data.password ?? "";
    const department = (parsed.data.department ?? "").trim();
    const adminId = (parsed.data.adminId ?? "").trim();
    const contactNumber = (parsed.data.contactNumber ?? "").trim();
    const roleTitle = (parsed.data.roleTitle ?? "").trim() || "Lab Administrator";
    const inviteCode = (parsed.data.inviteCode ?? "").trim();

    if (fullName.length < 3) {
      return {
        status: 400,
        body: { error: "Full name is required (at least 3 characters)." },
      };
    }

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

    if (!ADMIN_DEPARTMENTS.includes(department as (typeof ADMIN_DEPARTMENTS)[number])) {
      return {
        status: 400,
        body: { error: "Select a valid assigned department or laboratory." },
      };
    }

    if (adminId.length < 3) {
      return {
        status: 400,
        body: { error: "Employee / Admin ID is required." },
      };
    }

    if (contactNumber.length < 7) {
      return {
        status: 400,
        body: { error: "Enter a valid contact number." },
      };
    }

    if (inviteCode !== ADMIN_INVITE_CODE) {
      return {
        status: 403,
        body: {
          error:
            "Invalid Admin Authorization Code. Contact the Equipment Control Office.",
        },
      };
    }

    if (await adminEmailExists(email)) {
      return {
        status: 409,
        body: { error: "An administrator account with this email already exists." },
      };
    }

    const auth = await createAuthUser(email, password);
    if ("error" in auth) {
      return {
        status: 500,
        body: { error: `Failed to create administrator account: ${auth.error}` },
      };
    }

    const newAdmin = await createAdmin({
      authUserId: auth.id,
      email,
      fullName,
      department,
      adminId,
      contactNumber,
      roleTitle,
    });

    return {
      status: 201,
      body: {
        message: "Administrator account registered and signed in.",
        admin: serializeAdmin(newAdmin),
      },
    };
  });
}

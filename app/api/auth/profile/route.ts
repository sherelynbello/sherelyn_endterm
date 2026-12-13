import { NextResponse } from "next/server";
import { withIdempotency } from "@/lib/idempotency";
import {
  EMAIL_REGEX,
  formatDisplayName,
  getMemberByEmail,
  hasPendingAccountRequest,
  listMembers,
  MEMBER_ROLES,
  MemberRole,
  normalizeEmail,
  reassignAccountRequestsEmail,
  reassignRequestsEmail,
  recordAuditLog,
  serializeStudent,
  updateAuthEmail,
  updateMemberProfile,
} from "@/lib/university-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { readJsonBody } from "@/lib/request-helpers";

interface ProfileUpdatePayload {
  currentEmail?: string;
  firstName?: string;
  lastName?: string;
  middleName?: string;
  middleInitial?: string;
  extension?: string;
  sex?: string;
  birthdate?: string;
  contactNumber?: string;
  memberRole?: MemberRole;
  memberId?: string;
  course?: string;
  email?: string;
  avatarUrl?: string | null;
  idCardUrl?: string | null;
}

const CONTACT_REGEX = /^[+\d][\d\s-]{8,18}$/;

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "auth:profile", 8, 15_000);
  if (limited) return limited;
  const parsed = await readJsonBody<ProfileUpdatePayload>(request);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  return withIdempotency(request, "auth:profile", parsed.rawBody, async () => {
    const currentEmail = normalizeEmail(parsed.data.currentEmail ?? "");
    const email = normalizeEmail(parsed.data.email ?? currentEmail);
    const firstName = (parsed.data.firstName ?? "").trim();
    const lastName = (parsed.data.lastName ?? "").trim();
    const middleName = (
      parsed.data.middleName ??
      parsed.data.middleInitial ??
      ""
    ).trim();
    const extension = (parsed.data.extension ?? "None").trim();
    const sex = (parsed.data.sex ?? "").trim();
    const birthdate = (parsed.data.birthdate ?? "").trim();
    const contactNumber = (parsed.data.contactNumber ?? "").trim();
    const memberRole = parsed.data.memberRole;
    const memberId = (parsed.data.memberId ?? "").trim();
    const course = (parsed.data.course ?? "").trim();

    if (!EMAIL_REGEX.test(currentEmail) || !EMAIL_REGEX.test(email)) {
      return { status: 400, body: { error: "Enter a valid email address." } };
    }

    if (firstName.length < 2 || lastName.length < 2) {
      return {
        status: 400,
        body: { error: "First name and last name are required." },
      };
    }

    if (!CONTACT_REGEX.test(contactNumber)) {
      return {
        status: 400,
        body: { error: "Enter a valid contact number." },
      };
    }

    if (!memberRole || !MEMBER_ROLES.includes(memberRole)) {
      return {
        status: 400,
        body: {
          error:
            "Please select your Member Type (Student, Faculty, or Staff).",
        },
      };
    }

    if (!/^\d{4,}$/.test(memberId)) {
      const idLabel =
        memberRole === "Student"
          ? "Student ID"
          : memberRole === "Faculty"
          ? "Faculty ID"
          : "Staff ID";
      return {
        status: 400,
        body: {
          error: `Please enter a valid ${idLabel} using numbers only (at least 4 digits).`,
        },
      };
    }

    if (course.length < 2) {
      const courseLabel =
        memberRole === "Faculty"
          ? "Faculty Department / College"
          : memberRole === "Staff"
          ? "Office / Department"
          : "Course / Program";
      return {
        status: 400,
        body: { error: `Please enter your ${courseLabel}.` },
      };
    }

    const existing = await getMemberByEmail(currentEmail);
    if (!existing || existing.deactivated) {
      return { status: 404, body: { error: "Account not found." } };
    }

    if (await hasPendingAccountRequest(currentEmail)) {
      return {
        status: 403,
        body: {
          error:
            "Profile editing is locked while your account deactivation or deletion request is pending admin review.",
        },
      };
    }

    const resolvedAvatar =
      parsed.data.avatarUrl === null
        ? undefined
        : parsed.data.avatarUrl ?? existing.avatarUrl;

    const resolvedIdCard =
      parsed.data.idCardUrl === null
        ? undefined
        : parsed.data.idCardUrl ?? existing.idCardUrl;

    if (!resolvedAvatar) {
      return {
        status: 400,
        body: {
          error: "Please upload a profile picture to complete your profile.",
        },
      };
    }

    if (email !== currentEmail) {
      const emailOwner = await getMemberByEmail(email);
      if (emailOwner && emailOwner.email !== currentEmail) {
        return {
          status: 409,
          body: { error: `${email} is already in use by another account.` },
        };
      }
    }

    const idLabel =
      memberRole === "Student"
        ? "Student ID"
        : memberRole === "Faculty"
        ? "Faculty ID"
        : "Staff ID";
    const normalizedMemberId = memberId.replace(/\D/g, "");
    const allMembers = await listMembers();
    const duplicateIdOwner = allMembers.find((m) => {
      if (m.email === currentEmail) return false;
      const otherDigits = (m.memberId ?? "").replace(/\D/g, "");
      return otherDigits.length > 0 && otherDigits === normalizedMemberId;
    });
    if (duplicateIdOwner) {
      return {
        status: 409,
        body: {
          error: `This ${idLabel} (${normalizedMemberId}) is already registered to another account.`,
        },
      };
    }

    const middleInitial = middleName
      ? `${middleName[0].toUpperCase()}.`
      : "";
    const fullName = formatDisplayName(
      firstName,
      middleName,
      lastName,
      extension
    );

    // Members row first: equipment_requests.email / account_requests.email
    // have FKs to members.email, so the new email must exist before reassigning.
    await updateMemberProfile(existing.id!, {
      email,
      full_name: fullName,
      first_name: firstName,
      last_name: lastName,
      middle_name: middleName || null,
      middle_initial: middleInitial,
      extension,
      sex: sex || existing.sex,
      birthdate: birthdate || existing.birthdate || null,
      contact_number: contactNumber,
      member_role: memberRole,
      member_id: memberId,
      course: course || null,
      profile_completed: true,
      avatar_url: resolvedAvatar ?? null,
      id_card_url: resolvedIdCard ?? null,
      id_verified: Boolean(resolvedIdCard && memberRole && memberId),
    });

    if (email !== currentEmail && existing.id) {
      const { error: authError } = await updateAuthEmail(existing.id, email);
      if (authError) {
        return {
          status: 500,
          body: { error: `Failed to update account email: ${authError}` },
        };
      }
      await reassignRequestsEmail(currentEmail, email, fullName);
      await reassignAccountRequestsEmail(currentEmail, email);
    }

    const updated = await getMemberByEmail(email);

    if (updated) {
      await recordAuditLog({
        actorName: updated.fullName,
        actorEmail: updated.email,
        actorRole: "Member",
        category: "Account",
        action: "Profile Updated",
        target: `${updated.fullName} (${updated.memberRole ?? "Member"})`,
        details: `Updated member profile${
          updated.memberId ? ` (ID: ${updated.memberId})` : ""
        }${updated.course ? ` · ${updated.course}` : ""}.`,
      });
    }

    return {
      status: 200,
      body: {
        message: "Profile saved! Your account is verified and ready for borrowing.",
        student: serializeStudent(updated ?? { ...existing, email }),
      },
    };
  });
}

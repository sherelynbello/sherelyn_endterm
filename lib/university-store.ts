import {
  getSupabaseAdmin,
  getSupabaseAnon,
  isSupabaseAdminConfigured,
} from "@/lib/supabase";

export type MemberRole = "Student" | "Faculty" | "Staff";

export const MEMBER_ROLES: MemberRole[] = ["Student", "Faculty", "Staff"];

export interface StudentAccount {
  /** Supabase Auth user id (matches members.id). */
  id?: string;
  fullName: string;
  lastName: string;
  firstName: string;
  middleName?: string;
  middleInitial: string;
  extension: string;
  sex: string;
  birthdate?: string;
  contactNumber: string;
  memberRole?: MemberRole;
  memberId?: string;
  course?: string;
  profileCompleted: boolean;
  email: string;
  avatarUrl?: string;
  idCardUrl?: string;
  idVerified?: boolean;
  deactivated?: boolean;
  deactivationReasons?: string[];
  deactivationNote?: string;
  createdAt: string;
}

export interface PendingSignupRecord {
  email: string;
  lastName: string;
  firstName: string;
  middleInitial: string;
  extension: string;
  sex: string;
  birthdate?: string;
  contactNumber: string;
  password: string;
  code: string;
  expiresAt: number;
}

export interface PasswordResetRecord {
  email: string;
  code: string;
  expiresAt: number;
}

export const EQUIPMENT_CATEGORIES = [
  "Science Lab",
  "Sports Room",
  "Gymnasium",
  "Media Studio",
  "DRRM",
  "Maintenance Room",
  "Campus Facilities",
] as const;

export type EquipmentCondition =
  | "Good"
  | "Under Maintenance"
  | "Needs Repair";

export interface EquipmentItem {
  id: string;
  numericId: number;
  name: string;
  brandModel: string;
  serialCode: string;
  category: string;
  storageLocation: string;
  condition: EquipmentCondition;
  totalUnits: number;
  availableUnits: number;
  imageUrl?: string;
}

export type RequestType = "Borrow" | "Reserve" | "Request";
export type RequestStatus = "Pending" | "Approved" | "Declined" | "Returned";

export interface EquipmentRequestItem {
  id: string;
  requestCode: string;
  borrowerName: string;
  email: string;
  equipmentId: string;
  equipmentName: string;
  category: string;
  storageLocation: string;
  type: RequestType;
  status: RequestStatus;
  reason?: string;
  letterFileName?: string;
  letterFileUrl?: string;
  signedLetterFileName?: string;
  signedLetterFileUrl?: string;
  adminSignatureUrl?: string;
  approvedBy?: string;
  approvedAt?: string;
  declineReason?: string;
  startDate: string;
  dueDate: string;
  pickupTime?: string;
  dueTime?: string;
  createdAt: string;
}

export interface AdminAccount {
  id: string;
  fullName: string;
  email: string;
  department: string;
  adminId: string;
  contactNumber: string;
  roleTitle: string;
  createdAt: string;
}

export const ADMIN_DEPARTMENTS = [
  "Equipment Control Office",
  "Science Lab",
  "Sports Room",
  "Gymnasium",
  "Media Studio",
  "DRRM",
  "Maintenance Room",
  "Campus Facilities",
] as const;

export const ADMIN_INVITE_CODE = "JDJS-ADMIN-2026";

export type AccountRequestAction = "deactivate" | "delete";
export type AccountRequestStatus = "Pending" | "Approved" | "Declined";

export interface AccountActionRequest {
  id: string;
  requestCode: string;
  email: string;
  fullName: string;
  memberRole?: MemberRole;
  memberId?: string;
  action: AccountRequestAction;
  reasons: string[];
  reasonNote?: string;
  status: AccountRequestStatus;
  createdAt: string;
}

export type AuditLogCategory = "Borrow" | "Inventory" | "Account" | "Auth";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorEmail: string;
  actorRole: "Admin" | "Member" | "System";
  category: AuditLogCategory;
  action: string;
  target: string;
  details?: string;
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function formatDisplayName(
  firstName: string,
  middleNameOrInitial: string,
  lastName: string,
  extension?: string
): string {
  const cleanFirst = firstName.trim();
  const cleanMiddle = middleNameOrInitial.trim();
  const cleanLast = lastName.trim();
  const cleanExt = extension?.trim() ?? "";

  const middleInitialPart = cleanMiddle
    ? `${cleanMiddle[0].toUpperCase()}.`
    : "";
  const extPart = cleanExt && cleanExt !== "None" ? cleanExt : "";

  return [cleanFirst, middleInitialPart, cleanLast, extPart]
    .filter(Boolean)
    .join(" ");
}

export function serializeStudent(account: StudentAccount) {
  return {
    fullName: account.fullName,
    firstName: account.firstName,
    lastName: account.lastName,
    middleName: account.middleName ?? account.middleInitial,
    middleInitial: account.middleInitial,
    extension: account.extension,
    sex: account.sex,
    birthdate: account.birthdate,
    contactNumber: account.contactNumber,
    memberRole: account.memberRole,
    memberId: account.memberId,
    course: account.course,
    profileCompleted: account.profileCompleted,
    email: account.email,
    avatarUrl: account.avatarUrl,
    idCardUrl: account.idCardUrl,
    idVerified: Boolean(
      account.idVerified ??
        (account.idCardUrl && account.memberRole && account.memberId)
    ),
  };
}

export function serializeAdmin(admin: AdminAccount) {
  return {
    id: admin.id,
    fullName: admin.fullName,
    email: admin.email,
    department: admin.department,
    adminId: admin.adminId,
    contactNumber: admin.contactNumber,
    roleTitle: admin.roleTitle,
    createdAt: admin.createdAt,
  };
}

// ============================================================
// Row mappers
// ============================================================

interface MemberRow {
  id: string;
  email: string;
  full_name: string;
  last_name: string;
  first_name: string;
  middle_name: string | null;
  middle_initial: string | null;
  extension: string | null;
  sex: string | null;
  birthdate: string | null;
  contact_number: string | null;
  member_role: MemberRole | null;
  member_id: string | null;
  course: string | null;
  profile_completed: boolean;
  avatar_url: string | null;
  id_card_url: string | null;
  id_verified: boolean;
  deactivated: boolean;
  deactivation_reasons: string[] | null;
  deactivation_note: string | null;
  created_at: string;
}

function memberRowToStudent(row: MemberRow): StudentAccount {
  return {
    id: row.id,
    fullName: row.full_name,
    lastName: row.last_name,
    firstName: row.first_name,
    middleName: row.middle_name ?? undefined,
    middleInitial: row.middle_initial ?? "",
    extension: row.extension ?? "None",
    sex: row.sex ?? "",
    birthdate: row.birthdate ?? undefined,
    contactNumber: row.contact_number ?? "",
    memberRole: row.member_role ?? undefined,
    memberId: row.member_id ?? undefined,
    course: row.course ?? undefined,
    profileCompleted: row.profile_completed,
    email: row.email,
    avatarUrl: row.avatar_url ?? undefined,
    idCardUrl: row.id_card_url ?? undefined,
    idVerified: row.id_verified,
    deactivated: row.deactivated,
    deactivationReasons: row.deactivation_reasons ?? undefined,
    deactivationNote: row.deactivation_note ?? undefined,
    createdAt: row.created_at,
  };
}

interface AdminRow {
  id: string;
  email: string;
  full_name: string;
  department: string;
  admin_id: string | null;
  contact_number: string | null;
  role_title: string | null;
  created_at: string;
}

function adminRowToAdmin(row: AdminRow): AdminAccount {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    department: row.department,
    adminId: row.admin_id ?? "",
    contactNumber: row.contact_number ?? "",
    roleTitle: row.role_title ?? "",
    createdAt: row.created_at,
  };
}

interface EquipmentRow {
  id: string;
  numeric_id: number;
  name: string;
  brand_model: string | null;
  serial_code: string | null;
  category: string;
  storage_location: string | null;
  condition: EquipmentCondition;
  total_units: number;
  available_units: number;
  image_url: string | null;
}

function equipmentRowToItem(row: EquipmentRow): EquipmentItem {
  return {
    id: row.id,
    numericId: row.numeric_id,
    name: row.name,
    brandModel: row.brand_model ?? "",
    serialCode: row.serial_code ?? "",
    category: row.category,
    storageLocation: row.storage_location ?? "",
    condition: row.condition,
    totalUnits: row.total_units,
    availableUnits: row.available_units,
    imageUrl: row.image_url ?? undefined,
  };
}

interface RequestRow {
  id: string;
  request_code: string;
  borrower_name: string;
  email: string;
  equipment_id: string;
  equipment_name: string;
  category: string;
  storage_location: string | null;
  request_type: RequestType;
  status: RequestStatus;
  reason: string | null;
  letter_file_name: string | null;
  letter_file_url: string | null;
  signed_letter_file_name: string | null;
  signed_letter_file_url: string | null;
  admin_signature_url: string | null;
  approved_by: string | null;
  approved_at: string | null;
  decline_reason?: string | null;
  start_date: string;
  due_date: string;
  pickup_time: string | null;
  due_time: string | null;
  created_at: string;
}

function requestRowToItem(row: RequestRow): EquipmentRequestItem {
  return {
    id: row.id,
    requestCode: row.request_code,
    borrowerName: row.borrower_name,
    email: row.email,
    equipmentId: row.equipment_id,
    equipmentName: row.equipment_name,
    category: row.category,
    storageLocation: row.storage_location ?? "",
    type: row.request_type,
    status: row.status,
    reason: row.reason ?? undefined,
    letterFileName: row.letter_file_name ?? undefined,
    letterFileUrl: row.letter_file_url ?? undefined,
    signedLetterFileName: row.signed_letter_file_name ?? undefined,
    signedLetterFileUrl: row.signed_letter_file_url ?? undefined,
    adminSignatureUrl: row.admin_signature_url ?? undefined,
    approvedBy: row.approved_by ?? undefined,
    approvedAt: row.approved_at ?? undefined,
    declineReason: row.decline_reason ?? undefined,
    startDate: row.start_date,
    dueDate: row.due_date,
    pickupTime: row.pickup_time ?? undefined,
    dueTime: row.due_time ?? undefined,
    createdAt: row.created_at,
  };
}

interface AccountRequestRow {
  id: string;
  request_code: string;
  email: string;
  full_name: string;
  member_role: MemberRole | null;
  member_id: string | null;
  action: AccountRequestAction;
  reasons: string[] | null;
  reason_note: string | null;
  status: AccountRequestStatus;
  created_at: string;
}

function accountRequestRowToItem(row: AccountRequestRow): AccountActionRequest {
  return {
    id: row.id,
    requestCode: row.request_code,
    email: row.email,
    fullName: row.full_name,
    memberRole: row.member_role ?? undefined,
    memberId: row.member_id ?? undefined,
    action: row.action,
    reasons: row.reasons ?? [],
    reasonNote: row.reason_note ?? undefined,
    status: row.status,
    createdAt: row.created_at,
  };
}

function dbError(context: string, error: { message: string } | null): Error {
  return new Error(`${context}: ${error?.message ?? "unknown database error"}`);
}

// ============================================================
// Members
// ============================================================

async function findAuthMemberFallback(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  normalizedEmail: string
): Promise<StudentAccount | null> {
  try {
    const { data } = await supabase.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    const authUser = data?.users?.find(
      (u) => u.email?.toLowerCase() === normalizedEmail
    );
    if (!authUser) return null;
    const localName = normalizedEmail.split("@")[0] || "Member";
    const account: StudentAccount = {
      id: authUser.id,
      email: normalizedEmail,
      fullName: localName,
      firstName: localName,
      lastName: "",
      middleInitial: "",
      extension: "None",
      sex: "",
      contactNumber: "",
      profileCompleted: false,
      deactivated: false,
      idVerified: false,
      createdAt: authUser.created_at ?? new Date().toISOString(),
    };
    getFallbackMembersMap().set(normalizedEmail, account);
    return account;
  } catch {
    return null;
  }
}

export async function getMemberByEmail(
  email: string
): Promise<StudentAccount | null> {
  const normalized = normalizeEmail(email);
  const supabase = getSupabaseAdmin();
  if (!supabase) return getFallbackMembersMap().get(normalized) ?? null;
  const { data, error } = await supabase
    .from("members")
    .select("*")
    .eq("email", normalized)
    .maybeSingle();
  if (error) {
    if (isPermissionDenied(error)) {
      return (
        getFallbackMembersMap().get(normalized) ??
        (await findAuthMemberFallback(supabase, normalized))
      );
    }
    throw dbError("Failed to load member", error);
  }
  if (data) {
    return memberRowToStudent(data as MemberRow);
  }
  return (
    getFallbackMembersMap().get(normalized) ??
    (await findAuthMemberFallback(supabase, normalized))
  );
}

export async function getMemberById(
  id: string
): Promise<StudentAccount | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("members")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError("Failed to load member", error);
  return data ? memberRowToStudent(data as MemberRow) : null;
}

export async function listMembers(): Promise<StudentAccount[]> {
  const merged = new Map<string, StudentAccount>();
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("members")
      .select("*")
      .order("created_at", { ascending: false });
    if (error && !isPermissionDenied(error)) {
      throw dbError("Failed to list members", error);
    }
    if (Array.isArray(data)) {
      for (const row of data as MemberRow[]) {
        const student = memberRowToStudent(row);
        merged.set(normalizeEmail(student.email), student);
      }
    }
  }
  for (const fallback of getFallbackMembersMap().values()) {
    merged.set(normalizeEmail(fallback.email), fallback);
  }
  return Array.from(merged.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function updateMemberProfile(
  id: string,
  fields: Partial<{
    email: string;
    full_name: string;
    last_name: string;
    first_name: string;
    middle_name: string | null;
    middle_initial: string;
    extension: string;
    sex: string;
    birthdate: string | null;
    contact_number: string;
    member_role: MemberRole;
    member_id: string;
    course: string | null;
    profile_completed: boolean;
    avatar_url: string | null;
    id_card_url: string | null;
    id_verified: boolean;
  }>
): Promise<void> {
  // Always keep fallback store in sync for environments without members write grants
  const fallbackMap = getFallbackMembersMap();
  for (const [keyEmail, member] of fallbackMap.entries()) {
    if (member.id === id) {
      const nextEmail = fields.email ? normalizeEmail(fields.email) : member.email;
      const updatedMember: StudentAccount = {
        ...member,
        email: nextEmail,
        fullName: fields.full_name ?? member.fullName,
        lastName: fields.last_name ?? member.lastName,
        firstName: fields.first_name ?? member.firstName,
        middleName:
          fields.middle_name !== undefined
            ? fields.middle_name ?? undefined
            : member.middleName,
        middleInitial: fields.middle_initial ?? member.middleInitial,
        extension: fields.extension ?? member.extension,
        sex: fields.sex ?? member.sex,
        birthdate:
          fields.birthdate !== undefined
            ? fields.birthdate ?? undefined
            : member.birthdate,
        contactNumber: fields.contact_number ?? member.contactNumber,
        memberRole: fields.member_role ?? member.memberRole,
        memberId: fields.member_id ?? member.memberId,
        course:
          fields.course !== undefined
            ? fields.course ?? undefined
            : member.course,
        profileCompleted:
          fields.profile_completed !== undefined
            ? fields.profile_completed
            : member.profileCompleted,
        avatarUrl:
          fields.avatar_url !== undefined
            ? fields.avatar_url ?? undefined
            : member.avatarUrl,
        idCardUrl:
          fields.id_card_url !== undefined
            ? fields.id_card_url ?? undefined
            : member.idCardUrl,
        idVerified:
          fields.id_verified !== undefined
            ? fields.id_verified
            : member.idVerified,
      };
      if (nextEmail !== keyEmail) {
        fallbackMap.delete(keyEmail);
      }
      fallbackMap.set(nextEmail, updatedMember);
      break;
    }
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from("members").update(fields).eq("id", id);
  if (error && !isPermissionDenied(error)) {
    throw dbError("Failed to update member profile", error);
  }
}

/**
 * Inserts or replaces a member profile row after email verification.
 * `id` is the Supabase Auth user id.
 */
export async function saveVerifiedMember(fields: {
  id: string;
  email: string;
  fullName: string;
  firstName: string;
  lastName: string;
  middleInitial: string;
  extension: string;
  sex: string;
  birthdate?: string;
  contactNumber: string;
}): Promise<StudentAccount> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("members")
    .upsert(
      {
        id: fields.id,
        email: normalizeEmail(fields.email),
        full_name: fields.fullName,
        first_name: fields.firstName,
        last_name: fields.lastName,
        middle_initial: fields.middleInitial,
        extension: fields.extension,
        sex: fields.sex,
        birthdate: fields.birthdate ?? null,
        contact_number: fields.contactNumber,
        profile_completed: false,
        deactivated: false,
        deactivation_reasons: null,
        deactivation_note: null,
        id_verified: false,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();
  if (error) {
    if (isPermissionDenied(error)) {
      const student: StudentAccount = {
        id: fields.id,
        email: normalizeEmail(fields.email),
        fullName: fields.fullName,
        firstName: fields.firstName,
        lastName: fields.lastName,
        middleName: fields.middleInitial,
        middleInitial: fields.middleInitial,
        extension: fields.extension,
        sex: fields.sex,
        birthdate: fields.birthdate,
        contactNumber: fields.contactNumber,
        profileCompleted: false,
        deactivated: false,
        idVerified: false,
        createdAt: new Date().toISOString(),
      };
      getFallbackMembersMap().set(student.email, student);
      return student;
    }
    throw dbError("Failed to save member", error);
  }
  const saved = memberRowToStudent(data as MemberRow);
  getFallbackMembersMap().set(saved.email, saved);
  return saved;
}

export async function setMemberDeactivation(
  email: string,
  deactivated: boolean,
  reasons?: string[],
  note?: string
): Promise<void> {
  const normalized = normalizeEmail(email);
  const fallback = getFallbackMembersMap().get(normalized);
  if (fallback) {
    getFallbackMembersMap().set(normalized, {
      ...fallback,
      deactivated,
      deactivationReasons: deactivated ? reasons : undefined,
      deactivationNote: deactivated ? note : undefined,
    });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("members")
    .update({
      deactivated,
      deactivation_reasons: deactivated ? reasons ?? null : null,
      deactivation_note: deactivated ? note ?? null : null,
    })
    .eq("email", normalized);
  if (error && !isPermissionDenied(error)) {
    throw dbError("Failed to update member status", error);
  }
}

export async function updateMemberRole(
  email: string,
  memberRole: MemberRole
): Promise<void> {
  const normalized = normalizeEmail(email);
  const fallback = getFallbackMembersMap().get(normalized);
  if (fallback) {
    getFallbackMembersMap().set(normalized, { ...fallback, memberRole });
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase
    .from("members")
    .update({ member_role: memberRole })
    .eq("email", normalized);
  if (error) throw dbError("Failed to update member role", error);
}

/**
 * Deletes a member and all dependent rows (requests, account requests),
 * then removes the Supabase Auth user.
 */
export async function deleteMemberCascade(email: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const normalized = normalizeEmail(email);

  const member = await getMemberByEmail(normalized);
  getFallbackMembersMap().delete(normalized);
  for (const [reqId, r] of getFallbackRequestsMap().entries()) {
    if (normalizeEmail(r.email) === normalized) {
      getFallbackRequestsMap().delete(reqId);
    }
  }

  const { error: reqError } = await supabase
    .from("equipment_requests")
    .delete()
    .eq("email", normalized);
  if (reqError) throw dbError("Failed to delete member requests", reqError);

  const { error: accError } = await supabase
    .from("account_requests")
    .delete()
    .eq("email", normalized);
  if (accError) throw dbError("Failed to delete member account requests", accError);

  const { error: delError } = await supabase
    .from("members")
    .delete()
    .eq("email", normalized);
  if (delError) throw dbError("Failed to delete member", delError);

  if (member?.id) {
    const { error: authError } = await supabase.auth.admin.deleteUser(member.id);
    if (authError) {
      console.error("Failed to delete auth user:", authError.message);
    }
  }
}

// ============================================================
// Supabase Auth helpers
// ============================================================

export type PasswordCheck = "ok" | "invalid" | "unavailable";

/** Verifies an email/password pair against Supabase Auth. */
export async function verifyPassword(
  email: string,
  password: string
): Promise<PasswordCheck> {
  const anon = getSupabaseAnon();
  if (!anon) return "unavailable";
  const { error } = await anon.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });
  if (!error) return "ok";
  if (error.status === 400 || error.code === "invalid_credentials") {
    return "invalid";
  }
  return "unavailable";
}

/**
 * Creates a Supabase Auth user for a verified signup. If an auth user
 * already exists for a previously deactivated member, resets its password
 * and confirms the email instead.
 */
export async function createAuthUser(
  email: string,
  password: string,
  existingAuthId?: string
): Promise<{ id: string } | { error: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { error: "Supabase is not configured." };

  if (existingAuthId) {
    const { error } = await supabase.auth.admin.updateUserById(existingAuthId, {
      password,
      email_confirm: true,
    });
    if (error) return { error: error.message };
    return { id: existingAuthId };
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: normalizeEmail(email),
    password,
    email_confirm: true,
  });
  if (error || !data.user) {
    if (error?.message?.toLowerCase().includes("already")) {
      const { data: listData } = await supabase.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      const existing = listData?.users?.find(
        (u) => u.email?.toLowerCase() === normalizeEmail(email)
      );
      if (existing) {
        await supabase.auth.admin.updateUserById(existing.id, {
          password,
          email_confirm: true,
        });
        return { id: existing.id };
      }
    }
    return { error: error?.message ?? "Failed to create auth user." };
  }
  return { id: data.user.id };
}

export async function updateAuthPassword(
  authUserId: string,
  newPassword: string
): Promise<{ error?: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { error: "Supabase is not configured." };
  const { error } = await supabase.auth.admin.updateUserById(authUserId, {
    password: newPassword,
  });
  return error ? { error: error.message } : {};
}

export async function updateAuthEmail(
  authUserId: string,
  newEmail: string
): Promise<{ error?: string }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return { error: "Supabase is not configured." };
  const { error } = await supabase.auth.admin.updateUserById(authUserId, {
    email: normalizeEmail(newEmail),
    email_confirm: true,
  });
  return error ? { error: error.message } : {};
}

// ============================================================
// Pending signups (with in-memory fallback if Supabase table
// lacks service_role write grant)
// ============================================================

const globalFallback = globalThis as typeof globalThis & {
  __jdjsFallbackMembers?: Map<string, StudentAccount>;
  __jdjsFallbackPendingSignups?: Map<string, PendingSignupRecord>;
  __jdjsFallbackPasswordResets?: Map<string, PasswordResetRecord>;
  __jdjsFallbackRequests?: Map<string, EquipmentRequestItem>;
  __jdjsFallbackRequestSeq?: number;
};

function getFallbackRequestsMap(): Map<string, EquipmentRequestItem> {
  if (!globalFallback.__jdjsFallbackRequests) {
    globalFallback.__jdjsFallbackRequests = new Map();
  }
  return globalFallback.__jdjsFallbackRequests;
}

function getFallbackMembersMap(): Map<string, StudentAccount> {
  if (!globalFallback.__jdjsFallbackMembers) {
    globalFallback.__jdjsFallbackMembers = new Map();
  }
  return globalFallback.__jdjsFallbackMembers;
}

function getFallbackPendingMap(): Map<string, PendingSignupRecord> {
  if (!globalFallback.__jdjsFallbackPendingSignups) {
    globalFallback.__jdjsFallbackPendingSignups = new Map();
  }
  return globalFallback.__jdjsFallbackPendingSignups;
}

function getFallbackResetMap(): Map<string, PasswordResetRecord> {
  if (!globalFallback.__jdjsFallbackPasswordResets) {
    globalFallback.__jdjsFallbackPasswordResets = new Map();
  }
  return globalFallback.__jdjsFallbackPasswordResets;
}

function isPermissionDenied(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42501" ||
    Boolean(error.message?.toLowerCase().includes("permission denied"))
  );
}

export async function upsertPendingSignup(
  record: PendingSignupRecord
): Promise<void> {
  const normalized = normalizeEmail(record.email);
  const nextRecord = { ...record, email: normalized };
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    getFallbackPendingMap().set(normalized, nextRecord);
    return;
  }
  const { error } = await supabase.from("pending_signups").upsert(
    {
      email: normalized,
      last_name: record.lastName,
      first_name: record.firstName,
      middle_initial: record.middleInitial,
      extension: record.extension,
      sex: record.sex,
      birthdate: record.birthdate ?? null,
      contact_number: record.contactNumber,
      verification_code: record.code,
      password: record.password,
      expires_at: new Date(record.expiresAt).toISOString(),
    },
    { onConflict: "email" }
  );
  if (error) {
    if (isPermissionDenied(error)) {
      getFallbackPendingMap().set(normalized, nextRecord);
      return;
    }
    throw dbError("Failed to store pending signup", error);
  }
  getFallbackPendingMap().set(normalized, nextRecord);
}

export async function getPendingSignup(
  email: string
): Promise<PendingSignupRecord | null> {
  const normalized = normalizeEmail(email);
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return getFallbackPendingMap().get(normalized) ?? null;
  }
  const { data, error } = await supabase
    .from("pending_signups")
    .select("*")
    .eq("email", normalized)
    .maybeSingle();
  if (error) {
    if (isPermissionDenied(error)) {
      return getFallbackPendingMap().get(normalized) ?? null;
    }
    throw dbError("Failed to load pending signup", error);
  }
  if (!data) {
    return getFallbackPendingMap().get(normalized) ?? null;
  }
  const row = data as {
    email: string;
    last_name: string;
    first_name: string;
    middle_initial: string | null;
    extension: string | null;
    sex: string | null;
    birthdate: string | null;
    contact_number: string | null;
    verification_code: string;
    password: string;
    expires_at: string;
  };
  return {
    email: row.email,
    lastName: row.last_name,
    firstName: row.first_name,
    middleInitial: row.middle_initial ?? "",
    extension: row.extension ?? "None",
    sex: row.sex ?? "",
    birthdate: row.birthdate ?? undefined,
    contactNumber: row.contact_number ?? "",
    password: row.password,
    code: row.verification_code,
    expiresAt: new Date(row.expires_at).getTime(),
  };
}

export async function deletePendingSignup(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  getFallbackPendingMap().delete(normalized);
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase
    .from("pending_signups")
    .delete()
    .eq("email", normalized);
}

// ============================================================
// Password resets
// ============================================================

export async function upsertPasswordReset(
  email: string,
  code: string,
  expiresAt: number
): Promise<void> {
  const normalized = normalizeEmail(email);
  const nextRecord: PasswordResetRecord = { email: normalized, code, expiresAt };
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    getFallbackResetMap().set(normalized, nextRecord);
    return;
  }
  const { error } = await supabase.from("password_resets").upsert(
    {
      email: normalized,
      code,
      expires_at: new Date(expiresAt).toISOString(),
    },
    { onConflict: "email" }
  );
  if (error) {
    if (isPermissionDenied(error)) {
      getFallbackResetMap().set(normalized, nextRecord);
      return;
    }
    throw dbError("Failed to store password reset", error);
  }
  getFallbackResetMap().set(normalized, nextRecord);
}

export async function getPasswordReset(
  email: string
): Promise<PasswordResetRecord | null> {
  const normalized = normalizeEmail(email);
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return getFallbackResetMap().get(normalized) ?? null;
  }
  const { data, error } = await supabase
    .from("password_resets")
    .select("*")
    .eq("email", normalized)
    .maybeSingle();
  if (error) {
    if (isPermissionDenied(error)) {
      return getFallbackResetMap().get(normalized) ?? null;
    }
    throw dbError("Failed to load password reset", error);
  }
  if (!data) {
    return getFallbackResetMap().get(normalized) ?? null;
  }
  const row = data as { email: string; code: string; expires_at: string };
  return {
    email: row.email,
    code: row.code,
    expiresAt: new Date(row.expires_at).getTime(),
  };
}

export async function deletePasswordReset(email: string): Promise<void> {
  const normalized = normalizeEmail(email);
  getFallbackResetMap().delete(normalized);
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase
    .from("password_resets")
    .delete()
    .eq("email", normalized);
}

// ============================================================
// Equipment
// ============================================================

const SEED_EQUIPMENT: Array<
  Omit<EquipmentItem, "id"> & { numericId: number }
> = [
  { numericId: 11, name: "Microscope", brandModel: "Olympus CX23 Binocular", serialCode: "SL-201", category: "Science Lab", storageLocation: "Science Lab · Optics Cabinet S1", condition: "Good", totalUnits: 12, availableUnits: 10 },
  { numericId: 14, name: "Beaker & Flask Set", brandModel: "Pyrex Glassware Set", serialCode: "SL-204", category: "Science Lab", storageLocation: "Science Lab · Glassware Shelf S2", condition: "Good", totalUnits: 15, availableUnits: 13 },
  { numericId: 19, name: "Safety Goggles", brandModel: "3M Anti-Fog Lab Goggles", serialCode: "SL-209", category: "Science Lab", storageLocation: "Science Lab · Safety Locker S4", condition: "Good", totalUnits: 25, availableUnits: 20 },
  { numericId: 20, name: "Anatomy Model", brandModel: "Human Torso Classroom Model", serialCode: "SL-210", category: "Science Lab", storageLocation: "Science Lab · Biology Display S4", condition: "Good", totalUnits: 3, availableUnits: 3 },
  { numericId: 84, name: "Solar System", brandModel: "Manual Planetary Orrery Model", serialCode: "SL-211", category: "Science Lab", storageLocation: "Science Lab · Astronomy Shelf S1", condition: "Good", totalUnits: 3, availableUnits: 3 },
  { numericId: 85, name: "Lab Gown", brandModel: "Protective Laboratory Gown", serialCode: "SL-212", category: "Science Lab", storageLocation: "Science Lab · Safety Locker S4", condition: "Good", totalUnits: 20, availableUnits: 18 },
  { numericId: 29, name: "Scoreboard", brandModel: "Portable Whiteboard Scoreboard", serialCode: "SR-301", category: "Sports Room", storageLocation: "Sports Room · Coach Desk S1", condition: "Good", totalUnits: 3, availableUnits: 3 },
  { numericId: 22, name: "Volleyball", brandModel: "Mikasa Official Volleyball", serialCode: "SR-302", category: "Sports Room", storageLocation: "Sports Room · Ball Cage S1", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 21, name: "Basketball", brandModel: "Molten Official Size 7", serialCode: "SR-303", category: "Sports Room", storageLocation: "Sports Room · Ball Cage S1", condition: "Good", totalUnits: 12, availableUnits: 9 },
  { numericId: 25, name: "Soccer Ball", brandModel: "Adidas Official Size 5", serialCode: "SR-304", category: "Sports Room", storageLocation: "Sports Room · Ball Cage S1", condition: "Good", totalUnits: 8, availableUnits: 7 },
  { numericId: 24, name: "Table Tennis", brandModel: "Butterfly Paddles + Balls", serialCode: "SR-305", category: "Sports Room", storageLocation: "Sports Room · Racket Locker S2", condition: "Good", totalUnits: 8, availableUnits: 6 },
  { numericId: 23, name: "Badminton", brandModel: "Yonex Rackets + Shuttlecocks", serialCode: "SR-306", category: "Sports Room", storageLocation: "Sports Room · Racket Locker S2", condition: "Good", totalUnits: 14, availableUnits: 11 },
  { numericId: 57, name: "Volleyball Net", brandModel: "Official Tension Volleyball Net", serialCode: "SR-307", category: "Sports Room", storageLocation: "Sports Room · Net Rack S2", condition: "Good", totalUnits: 4, availableUnits: 4 },
  { numericId: 58, name: "Badminton Net", brandModel: "Standard Court Badminton Net", serialCode: "SR-308", category: "Sports Room", storageLocation: "Sports Room · Net Rack S2", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 26, name: "Yoga Mat", brandModel: "Non-Slip Exercise Mat", serialCode: "SR-309", category: "Sports Room", storageLocation: "Sports Room · Mat Stack S3", condition: "Good", totalUnits: 16, availableUnits: 14 },
  { numericId: 27, name: "Training Cones", brandModel: "Agility Cones Set", serialCode: "SR-310", category: "Sports Room", storageLocation: "Sports Room · Field Gear Bin S3", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 28, name: "Stopwatch", brandModel: "Casio Digital Stopwatch", serialCode: "SR-311", category: "Sports Room", storageLocation: "Sports Room · Coach Desk S1", condition: "Good", totalUnits: 10, availableUnits: 8 },
  { numericId: 59, name: "Chessboard", brandModel: "Wooden Chessboard & Pieces", serialCode: "SR-312", category: "Sports Room", storageLocation: "Sports Room · Board Games Shelf S4", condition: "Good", totalUnits: 10, availableUnits: 9 },
  { numericId: 60, name: "Chess Timer", brandModel: "DGT Digital Chess Clock", serialCode: "SR-313", category: "Sports Room", storageLocation: "Sports Room · Board Games Shelf S4", condition: "Good", totalUnits: 8, availableUnits: 7 },
  { numericId: 61, name: "Scrabble", brandModel: "Classic Scrabble Board Game", serialCode: "SR-314", category: "Sports Room", storageLocation: "Sports Room · Board Games Shelf S4", condition: "Good", totalUnits: 8, availableUnits: 7 },
  { numericId: 62, name: "Jenga", brandModel: "Classic Wooden Block Tower", serialCode: "SR-315", category: "Sports Room", storageLocation: "Sports Room · Board Games Shelf S4", condition: "Good", totalUnits: 8, availableUnits: 8 },
  { numericId: 63, name: "Jumping Ropes", brandModel: "Adjustable Speed Jump Rope", serialCode: "SR-316", category: "Sports Room", storageLocation: "Sports Room · Field Gear Bin S3", condition: "Good", totalUnits: 15, availableUnits: 13 },
  { numericId: 64, name: "Hula Hoops", brandModel: "Lightweight Fitness Hoop", serialCode: "SR-317", category: "Sports Room", storageLocation: "Sports Room · Field Gear Bin S3", condition: "Good", totalUnits: 12, availableUnits: 10 },
  { numericId: 65, name: "Frisbee", brandModel: "Ultimate Sport Flying Disc", serialCode: "SR-318", category: "Sports Room", storageLocation: "Sports Room · Field Gear Bin S3", condition: "Good", totalUnits: 10, availableUnits: 9 },
  { numericId: 30, name: "Camera", brandModel: "Canon EOS 1500D DSLR", serialCode: "MS-401", category: "Media Studio", storageLocation: "Media Studio · Dry Cabinet M1", condition: "Good", totalUnits: 5, availableUnits: 4 },
  { numericId: 31, name: "Camera Tripod", brandModel: "Manfrotto Aluminum Tripod", serialCode: "MS-402", category: "Media Studio", storageLocation: "Media Studio · Grip Rack M1", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 32, name: "Camera Gimbal", brandModel: "DJI RS 3 Mini Stabilizer", serialCode: "MS-403", category: "Media Studio", storageLocation: "Media Studio · Dry Cabinet M1", condition: "Good", totalUnits: 4, availableUnits: 3 },
  { numericId: 33, name: "Wireless Microphone", brandModel: "Rode Wireless GO II", serialCode: "MS-404", category: "Media Studio", storageLocation: "Media Studio · Audio Drawer M2", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 36, name: "Projector", brandModel: "Epson Classroom Projector", serialCode: "MS-407", category: "Media Studio", storageLocation: "Media Studio · AV Shelf M3", condition: "Good", totalUnits: 8, availableUnits: 6 },
  { numericId: 37, name: "Projector Screen", brandModel: "100-Inch Tripod Screen", serialCode: "MS-408", category: "Media Studio", storageLocation: "Media Studio · AV Shelf M3", condition: "Good", totalUnits: 5, availableUnits: 4 },
  { numericId: 38, name: "Video Switcher", brandModel: "Blackmagic ATEM Mini Pro", serialCode: "MS-409", category: "Media Studio", storageLocation: "Media Studio · Control Desk M2", condition: "Good", totalUnits: 3, availableUnits: 3 },
  { numericId: 67, name: "Speaker", brandModel: "Studio Monitor Speaker Pair", serialCode: "MS-410", category: "Media Studio", storageLocation: "Media Studio · Audio Shelf M2", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 68, name: "Microphone", brandModel: "Handheld Dynamic Microphone", serialCode: "MS-411", category: "Media Studio", storageLocation: "Media Studio · Audio Drawer M2", condition: "Good", totalUnits: 10, availableUnits: 8 },
  { numericId: 69, name: "HDMI Cable", brandModel: "Braided High-Speed HDMI Cable", serialCode: "MS-412", category: "Media Studio", storageLocation: "Media Studio · Cable Bin M3", condition: "Good", totalUnits: 20, availableUnits: 18 },
  { numericId: 39, name: "First Aid Kit", brandModel: "Emergency Responder Medical Bag", serialCode: "DR-501", category: "DRRM", storageLocation: "DRRM · Readiness Locker D1", condition: "Good", totalUnits: 8, availableUnits: 7 },
  { numericId: 40, name: "Spineboard", brandModel: "Ferno Emergency Spineboard", serialCode: "DR-502", category: "DRRM", storageLocation: "DRRM · Rescue Bay D1", condition: "Good", totalUnits: 4, availableUnits: 4 },
  { numericId: 41, name: "Stretcher", brandModel: "Folding Aluminum Stretcher", serialCode: "DR-503", category: "DRRM", storageLocation: "DRRM · Rescue Bay D1", condition: "Good", totalUnits: 4, availableUnits: 4 },
  { numericId: 42, name: "AED Kit", brandModel: "AED Trainer + CPR Manikin", serialCode: "DR-504", category: "DRRM", storageLocation: "DRRM · Medical Cabinet D1", condition: "Good", totalUnits: 4, availableUnits: 3 },
  { numericId: 43, name: "Megaphone", brandModel: "TOA 25W Shoulder Megaphone", serialCode: "DR-505", category: "DRRM", storageLocation: "DRRM · Comms Shelf D2", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 44, name: "Two-Way Radio", brandModel: "Motorola Handheld Radio Pair", serialCode: "DR-506", category: "DRRM", storageLocation: "DRRM · Comms Shelf D2", condition: "Good", totalUnits: 10, availableUnits: 8 },
  { numericId: 45, name: "Safety Hard Hat", brandModel: "3M Helmet + Reflective Vest", serialCode: "DR-507", category: "DRRM", storageLocation: "DRRM · PPE Rack D2", condition: "Good", totalUnits: 20, availableUnits: 18 },
  { numericId: 46, name: "Flashlight", brandModel: "Fenix Rechargeable Searchlight", serialCode: "DR-508", category: "DRRM", storageLocation: "DRRM · Gear Shelf D3", condition: "Good", totalUnits: 8, availableUnits: 7 },
  { numericId: 47, name: "Rescue Rope", brandModel: "Petzl 30m Rope + Carabiners", serialCode: "DR-509", category: "DRRM", storageLocation: "DRRM · Rescue Bay D3", condition: "Good", totalUnits: 4, availableUnits: 4 },
  { numericId: 66, name: "Emergency Whistle", brandModel: "High-Decibel Aluminum Whistle", serialCode: "DR-510", category: "DRRM", storageLocation: "DRRM · Readiness Locker D1", condition: "Good", totalUnits: 25, availableUnits: 22 },
  { numericId: 83, name: "Wheelchair", brandModel: "Folding Steel Medical Wheelchair", serialCode: "DR-511", category: "DRRM", storageLocation: "DRRM · Rescue Bay D1", condition: "Good", totalUnits: 4, availableUnits: 4 },
  { numericId: 70, name: "Chairs", brandModel: "Stackable Monoblock Chairs", serialCode: "MT-701", category: "Maintenance Room", storageLocation: "Maintenance Room · Storage Hallway G1", condition: "Good", totalUnits: 60, availableUnits: 50 },
  { numericId: 71, name: "Tables", brandModel: "Folding Rectangular Tables", serialCode: "MT-702", category: "Maintenance Room", storageLocation: "Maintenance Room · Storage Hallway G1", condition: "Good", totalUnits: 20, availableUnits: 16 },
  { numericId: 73, name: "Extension Cord", brandModel: "Heavy-Duty 15m Power Extension", serialCode: "MT-703", category: "Maintenance Room", storageLocation: "Maintenance Room · Electrical Bin G2", condition: "Good", totalUnits: 15, availableUnits: 12 },
  { numericId: 75, name: "Toolbox", brandModel: "General Maintenance Tool Kit", serialCode: "MT-704", category: "Maintenance Room", storageLocation: "Maintenance Room · Tool Locker G3", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 76, name: "Electric Fan", brandModel: "Industrial Stand Fan", serialCode: "MT-705", category: "Maintenance Room", storageLocation: "Maintenance Room · Storage Hallway G1", condition: "Good", totalUnits: 10, availableUnits: 8 },
  { numericId: 72, name: "Ladder", brandModel: "Aluminum Folding Step Ladder", serialCode: "MT-706", category: "Maintenance Room", storageLocation: "Maintenance Room · Utility Bay G2", condition: "Good", totalUnits: 6, availableUnits: 5 },
  { numericId: 78, name: "Campus Field", brandModel: "JDJS University Open Sports Field", serialCode: "CF-801", category: "Campus Facilities", storageLocation: "Sports Complex · Main Grounds", condition: "Good", totalUnits: 1, availableUnits: 1 },
  { numericId: 79, name: "Audio Visual Room", brandModel: "AVR Multimedia Theater (80 Seats)", serialCode: "CF-802", category: "Campus Facilities", storageLocation: "Main Academic Building · 2nd Floor", condition: "Good", totalUnits: 1, availableUnits: 1 },
  { numericId: 80, name: "Function Hall", brandModel: "JDJS Grand Function Hall (200 Seats)", serialCode: "CF-803", category: "Campus Facilities", storageLocation: "Student Center · 3rd Floor", condition: "Good", totalUnits: 1, availableUnits: 1 },
  { numericId: 81, name: "Dining Hall", brandModel: "University Banquet & Dining Hall", serialCode: "CF-804", category: "Campus Facilities", storageLocation: "Campus Commons · Ground Floor", condition: "Good", totalUnits: 1, availableUnits: 1 },
  { numericId: 82, name: "Dance Room", brandModel: "Mirrored Dance & Rehearsal Studio", serialCode: "CF-805", category: "Campus Facilities", storageLocation: "Cultural & PE Wing · 2nd Floor", condition: "Good", totalUnits: 1, availableUnits: 1 },
  { numericId: 86, name: "Campus Gymnasium", brandModel: "Main Indoor University Gymnasium", serialCode: "CF-806", category: "Campus Facilities", storageLocation: "Sports Complex · Main Arena", condition: "Good", totalUnits: 1, availableUnits: 1 },
  { numericId: 87, name: "Dumbbell Set", brandModel: "Rubber Hex Dumbbell Pair (5–20 kg)", serialCode: "GY-901", category: "Gymnasium", storageLocation: "Gymnasium · Free Weights Rack G1", condition: "Good", totalUnits: 10, availableUnits: 8 },
  { numericId: 88, name: "Kettlebell Set", brandModel: "Cast Iron Kettlebell (8–16 kg)", serialCode: "GY-902", category: "Gymnasium", storageLocation: "Gymnasium · Strength Zone G1", condition: "Good", totalUnits: 8, availableUnits: 7 },
  { numericId: 89, name: "Gymnastics Mat", brandModel: "Thick Folding Exercise & Tumbling Mat", serialCode: "GY-903", category: "Gymnasium", storageLocation: "Gymnasium · Floor Mat Bay G3", condition: "Good", totalUnits: 12, availableUnits: 10 },
  { numericId: 90, name: "Medicine Ball", brandModel: "Textured Core Medicine Ball", serialCode: "GY-904", category: "Gymnasium", storageLocation: "Gymnasium · Conditioning Rack G2", condition: "Good", totalUnits: 10, availableUnits: 9 },
  { numericId: 91, name: "Pull-Up Resistance Bands", brandModel: "Heavy-Duty Gym Resistance Band Set", serialCode: "GY-905", category: "Gymnasium", storageLocation: "Gymnasium · Mobility Locker G2", condition: "Good", totalUnits: 14, availableUnits: 12 },
];

async function ensureEquipmentSeeded(): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { count, error } = await supabase
    .from("equipment")
    .select("id", { count: "exact", head: true });
  if (error || (count ?? 0) > 0) return;

  const { error: insertError } = await supabase
    .from("equipment")
    .upsert(
      SEED_EQUIPMENT.map((item) => ({
        numeric_id: item.numericId,
        name: item.name,
        brand_model: item.brandModel,
        serial_code: item.serialCode,
        category: item.category,
        storage_location: item.storageLocation,
        condition: item.condition,
        total_units: item.totalUnits,
        available_units: item.availableUnits,
      })),
      { onConflict: "numeric_id", ignoreDuplicates: true }
    );
  if (insertError) {
    console.error("Failed to seed equipment:", insertError.message);
  }
}

const globalForEquipment = globalThis as typeof globalThis & {
  __jdjsFallbackEquipment?: Map<string, EquipmentItem>;
  __jdjsDeletedEquipmentIds?: Set<string>;
};

function getFallbackEquipmentMap(): Map<string, EquipmentItem> {
  if (!globalForEquipment.__jdjsFallbackEquipment) {
    globalForEquipment.__jdjsFallbackEquipment = new Map<string, EquipmentItem>();
  }
  return globalForEquipment.__jdjsFallbackEquipment;
}

function getDeletedEquipmentIds(): Set<string> {
  if (!globalForEquipment.__jdjsDeletedEquipmentIds) {
    globalForEquipment.__jdjsDeletedEquipmentIds = new Set<string>();
  }
  return globalForEquipment.__jdjsDeletedEquipmentIds;
}

export async function listEquipment(): Promise<EquipmentItem[]> {
  const byId = new Map<string, EquipmentItem>();
  const deleted = getDeletedEquipmentIds();
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await ensureEquipmentSeeded();
    const { data, error } = await supabase
      .from("equipment")
      .select("*")
      .order("numeric_id", { ascending: true });
    if (error && !isPermissionDenied(error)) {
      throw dbError("Failed to list equipment", error);
    }
    if (Array.isArray(data)) {
      for (const row of data as EquipmentRow[]) {
        const item = equipmentRowToItem(row);
        if (!deleted.has(item.id)) {
          byId.set(item.id, item);
        }
      }
    }
  }
  const existingNumericIds = new Set(
    Array.from(byId.values()).map((i) => i.numericId)
  );
  for (const seed of SEED_EQUIPMENT) {
    const seedId = `seed-${seed.numericId}`;
    if (!existingNumericIds.has(seed.numericId) && !deleted.has(seedId)) {
      byId.set(seedId, {
        id: seedId,
        ...seed,
      });
    }
  }
  for (const fallback of getFallbackEquipmentMap().values()) {
    if (!deleted.has(fallback.id)) {
      byId.set(fallback.id, fallback);
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.numericId - b.numericId);
}

export async function getEquipmentById(
  id: string
): Promise<EquipmentItem | null> {
  if (getDeletedEquipmentIds().has(id)) return null;
  const fallback = getFallbackEquipmentMap().get(id);
  if (fallback) return fallback;
  if (id.startsWith("seed-")) {
    const numId = Number(id.replace("seed-", ""));
    const found = SEED_EQUIPMENT.find((s) => s.numericId === numId);
    return found ? { id, ...found } : null;
  }
  if (!UUID_REGEX.test(id)) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("equipment")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (isPermissionDenied(error)) return null;
    throw dbError("Failed to load equipment", error);
  }
  return data ? equipmentRowToItem(data as EquipmentRow) : null;
}

export async function createEquipmentItem(fields: {
  name: string;
  brandModel: string;
  serialCode: string;
  category: string;
  storageLocation: string;
  condition: EquipmentCondition;
  totalUnits: number;
  availableUnits: number;
  imageUrl?: string;
}): Promise<EquipmentItem> {
  const allExisting = await listEquipment();
  const maxNumeric = allExisting.reduce(
    (max, item) => Math.max(max, item.numericId),
    0
  );
  const numericId = maxNumeric + 1;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("equipment")
      .insert({
        numeric_id: numericId,
        name: fields.name,
        brand_model: fields.brandModel,
        serial_code: fields.serialCode,
        category: fields.category,
        storage_location: fields.storageLocation,
        condition: fields.condition,
        total_units: fields.totalUnits,
        available_units: fields.availableUnits,
        image_url: fields.imageUrl ?? null,
      })
      .select("*")
      .single();
    if (!error && data) {
      return equipmentRowToItem(data as EquipmentRow);
    }
    if (error && !isPermissionDenied(error)) {
      // Fall through to fallback store if table constraints/columns differ
    }
  }

  const created: EquipmentItem = {
    id: `eq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    numericId,
    name: fields.name,
    brandModel: fields.brandModel,
    serialCode: fields.serialCode,
    category: fields.category,
    storageLocation: fields.storageLocation,
    condition: fields.condition,
    totalUnits: fields.totalUnits,
    availableUnits: fields.availableUnits,
    imageUrl: fields.imageUrl,
  };
  getFallbackEquipmentMap().set(created.id, created);
  return created;
}

export async function updateEquipmentItem(
  id: string,
  fields: Partial<{
    name: string;
    brand_model: string;
    serial_code: string;
    category: string;
    storage_location: string;
    condition: EquipmentCondition;
    total_units: number;
    available_units: number;
    image_url: string | null;
  }>
): Promise<EquipmentItem | null> {
  const existing = await getEquipmentById(id);
  if (!existing) return null;

  const updatedLocal: EquipmentItem = {
    ...existing,
    name: fields.name ?? existing.name,
    brandModel: fields.brand_model ?? existing.brandModel,
    serialCode: fields.serial_code ?? existing.serialCode,
    category: fields.category ?? existing.category,
    storageLocation: fields.storage_location ?? existing.storageLocation,
    condition: fields.condition ?? existing.condition,
    totalUnits: fields.total_units ?? existing.totalUnits,
    availableUnits: fields.available_units ?? existing.availableUnits,
    imageUrl:
      fields.image_url === null
        ? undefined
        : fields.image_url ?? existing.imageUrl,
  };

  let resultItem: EquipmentItem = updatedLocal;
  const supabase = getSupabaseAdmin();

  if (supabase && UUID_REGEX.test(id)) {
    const { data, error } = await supabase
      .from("equipment")
      .update(fields)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (!error && data) {
      resultItem = equipmentRowToItem(data as EquipmentRow);
    } else {
      getFallbackEquipmentMap().set(id, updatedLocal);
    }
  } else {
    getFallbackEquipmentMap().set(id, updatedLocal);
  }

  // Keep denormalized fields on equipment_requests in sync with updated equipment/facility
  const requestSyncFields: Partial<{
    equipment_name: string;
    category: string;
    storage_location: string;
  }> = {};
  if (fields.name !== undefined) requestSyncFields.equipment_name = fields.name;
  if (fields.category !== undefined) requestSyncFields.category = fields.category;
  if (fields.storage_location !== undefined) {
    requestSyncFields.storage_location = fields.storage_location;
  }
  if (Object.keys(requestSyncFields).length > 0) {
    if (supabase && UUID_REGEX.test(id)) {
      await supabase
        .from("equipment_requests")
        .update(requestSyncFields)
        .eq("equipment_id", id);
    }
    for (const [reqId, r] of getFallbackRequestsMap().entries()) {
      if (r.equipmentId === id) {
        getFallbackRequestsMap().set(reqId, {
          ...r,
          equipmentName: fields.name ?? r.equipmentName,
          category: fields.category ?? r.category,
          storageLocation: fields.storage_location ?? r.storageLocation,
        });
      }
    }
  }

  return resultItem;
}

export async function deleteEquipmentItem(id: string): Promise<boolean> {
  getFallbackEquipmentMap().delete(id);
  getDeletedEquipmentIds().add(id);
  const supabase = getSupabaseAdmin();
  if (!supabase || !UUID_REGEX.test(id)) return true;
  const { data, error } = await supabase
    .from("equipment")
    .delete()
    .eq("id", id)
    .select("id");
  if (error && !isPermissionDenied(error)) {
    throw dbError("Failed to delete equipment", error);
  }
  return (data?.length ?? 0) > 0 || true;
}

export async function adjustEquipmentUnits(
  id: string,
  delta: number
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const item = await getEquipmentById(id);
  if (!item) return;
  const next = Math.min(
    item.totalUnits,
    Math.max(0, item.availableUnits + delta)
  );
  const { error } = await supabase
    .from("equipment")
    .update({ available_units: next })
    .eq("id", id);
  if (error && !isPermissionDenied(error)) {
    throw dbError("Failed to adjust equipment units", error);
  }
}

export async function syncFacilityUnits(id: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const item = await getEquipmentById(id);
  if (!item || item.category !== "Campus Facilities") return;
  const allRequests = await listRequests();
  const activeApproved = allRequests.filter(
    (r) => r.equipmentId === id && r.status === "Approved"
  ).length;
  const next = Math.min(
    item.totalUnits,
    Math.max(0, item.totalUnits - activeApproved)
  );
  const { error } = await supabase
    .from("equipment")
    .update({ available_units: next })
    .eq("id", id);
  if (error && !isPermissionDenied(error)) {
    throw dbError("Failed to sync facility units", error);
  }
}

// ============================================================
// Equipment requests
// ============================================================

async function nextRequestCode(): Promise<string> {
  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.rpc("next_request_number");
    if (!error && data !== null && data !== undefined) {
      return `REQ-${String(data).padStart(4, "0")}`;
    }
  }
  globalFallback.__jdjsFallbackRequestSeq =
    (globalFallback.__jdjsFallbackRequestSeq ?? 100) + 1;
  return `REQ-${String(globalFallback.__jdjsFallbackRequestSeq).padStart(4, "0")}`;
}

export async function listRequests(): Promise<EquipmentRequestItem[]> {
  const fallbackList = Array.from(getFallbackRequestsMap().values());
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return fallbackList.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const { data, error } = await supabase
    .from("equipment_requests")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    if (isPermissionDenied(error)) {
      return fallbackList.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    throw dbError("Failed to list requests", error);
  }
  const dbItems = (data as RequestRow[]).map(requestRowToItem);
  const byId = new Map<string, EquipmentRequestItem>();
  for (const r of fallbackList) byId.set(r.id, r);
  for (const r of dbItems) {
    const fb = byId.get(r.id);
    byId.set(
      r.id,
      fb
        ? {
            ...fb,
            ...r,
            declineReason: r.declineReason ?? fb.declineReason,
            signedLetterFileName:
              r.signedLetterFileName ?? fb.signedLetterFileName,
            signedLetterFileUrl: r.signedLetterFileUrl ?? fb.signedLetterFileUrl,
            adminSignatureUrl: r.adminSignatureUrl ?? fb.adminSignatureUrl,
            approvedBy: r.approvedBy ?? fb.approvedBy,
            approvedAt: r.approvedAt ?? fb.approvedAt,
          }
        : r
    );
  }
  return Array.from(byId.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getRequestById(
  id: string
): Promise<EquipmentRequestItem | null> {
  const fallback = getFallbackRequestsMap().get(id);
  if (!UUID_REGEX.test(id)) return fallback ?? null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return fallback ?? null;
  const { data, error } = await supabase
    .from("equipment_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    if (isPermissionDenied(error)) return fallback ?? null;
    throw dbError("Failed to load request", error);
  }
  return data ? requestRowToItem(data as RequestRow) : fallback ?? null;
}

export async function createRequest(fields: {
  borrowerName: string;
  email: string;
  memberId?: string;
  equipmentId: string;
  equipmentName: string;
  category: string;
  storageLocation?: string;
  type: RequestType;
  reason?: string;
  letterFileName: string;
  letterFileUrl: string;
  startDate: string;
  dueDate: string;
  pickupTime?: string;
  dueTime?: string;
}): Promise<EquipmentRequestItem> {
  const supabase = getSupabaseAdmin();
  const requestCode = supabase
    ? await nextRequestCode()
    : `REQ-${String(
        (globalFallback.__jdjsFallbackRequestSeq =
          (globalFallback.__jdjsFallbackRequestSeq ?? 100) + 1)
      ).padStart(4, "0")}`;

  if (!supabase) {
    const item: EquipmentRequestItem = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      requestCode,
      borrowerName: fields.borrowerName,
      email: normalizeEmail(fields.email),
      equipmentId: fields.equipmentId,
      equipmentName: fields.equipmentName,
      category: fields.category,
      storageLocation: fields.storageLocation ?? "",
      type: fields.type,
      status: "Pending",
      reason: fields.reason,
      letterFileName: fields.letterFileName,
      letterFileUrl: fields.letterFileUrl,
      startDate: fields.startDate,
      dueDate: fields.dueDate,
      pickupTime: fields.pickupTime,
      dueTime: fields.dueTime,
      createdAt: new Date().toISOString(),
    };
    getFallbackRequestsMap().set(item.id, item);
    return item;
  }

  const { data, error } = await supabase
    .from("equipment_requests")
    .insert({
      request_code: requestCode,
      borrower_name: fields.borrowerName,
      email: normalizeEmail(fields.email),
      member_id: fields.memberId ?? null,
      equipment_id: fields.equipmentId,
      equipment_name: fields.equipmentName,
      category: fields.category,
      storage_location: fields.storageLocation ?? null,
      request_type: fields.type,
      status: "Pending",
      reason: fields.reason ?? null,
      letter_file_name: fields.letterFileName,
      letter_file_url: fields.letterFileUrl,
      start_date: fields.startDate,
      due_date: fields.dueDate,
      pickup_time: fields.pickupTime ?? null,
      due_time: fields.dueTime ?? null,
    })
    .select("*")
    .single();
  if (error) {
    if (isPermissionDenied(error)) {
      const item: EquipmentRequestItem = {
        id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        requestCode,
        borrowerName: fields.borrowerName,
        email: normalizeEmail(fields.email),
        equipmentId: fields.equipmentId,
        equipmentName: fields.equipmentName,
        category: fields.category,
        storageLocation: fields.storageLocation ?? "",
        type: fields.type,
        status: "Pending",
        reason: fields.reason,
        letterFileName: fields.letterFileName,
        letterFileUrl: fields.letterFileUrl,
        startDate: fields.startDate,
        dueDate: fields.dueDate,
        pickupTime: fields.pickupTime,
        dueTime: fields.dueTime,
        createdAt: new Date().toISOString(),
      };
      getFallbackRequestsMap().set(item.id, item);
      return item;
    }
    throw dbError("Failed to create request", error);
  }
  const created = requestRowToItem(data as RequestRow);
  getFallbackRequestsMap().set(created.id, created);
  return created;
}

export async function updateRequest(
  id: string,
  fields: Partial<{
    status: RequestStatus;
    signed_letter_file_name: string;
    signed_letter_file_url: string;
    admin_signature_url: string;
    approved_by: string;
    approved_at: string;
    decline_reason: string;
  }>
): Promise<EquipmentRequestItem | null> {
  const existingFallback = getFallbackRequestsMap().get(id);
  if (existingFallback) {
    const updatedFallback: EquipmentRequestItem = {
      ...existingFallback,
      status: fields.status ?? existingFallback.status,
      signedLetterFileName:
        fields.signed_letter_file_name ?? existingFallback.signedLetterFileName,
      signedLetterFileUrl:
        fields.signed_letter_file_url ?? existingFallback.signedLetterFileUrl,
      adminSignatureUrl:
        fields.admin_signature_url ?? existingFallback.adminSignatureUrl,
      approvedBy: fields.approved_by ?? existingFallback.approvedBy,
      approvedAt: fields.approved_at ?? existingFallback.approvedAt,
      declineReason: fields.decline_reason ?? existingFallback.declineReason,
    };
    getFallbackRequestsMap().set(id, updatedFallback);
  }
  if (!UUID_REGEX.test(id)) {
    return getFallbackRequestsMap().get(id) ?? null;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) return getFallbackRequestsMap().get(id) ?? null;
  const { data, error } = await supabase
    .from("equipment_requests")
    .update(fields)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) {
    if (isPermissionDenied(error)) {
      return getFallbackRequestsMap().get(id) ?? null;
    }
    // Retry with core status-only update if an optional column is missing in Supabase
    if (fields.status) {
      const retry = await supabase
        .from("equipment_requests")
        .update({ status: fields.status })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (!retry.error && retry.data) {
        const merged = {
          ...requestRowToItem(retry.data as RequestRow),
          ...(fields.signed_letter_file_name
            ? { signedLetterFileName: fields.signed_letter_file_name }
            : {}),
          ...(fields.signed_letter_file_url
            ? { signedLetterFileUrl: fields.signed_letter_file_url }
            : {}),
          ...(fields.admin_signature_url
            ? { adminSignatureUrl: fields.admin_signature_url }
            : {}),
          ...(fields.approved_by ? { approvedBy: fields.approved_by } : {}),
          ...(fields.approved_at ? { approvedAt: fields.approved_at } : {}),
          ...(fields.decline_reason
            ? { declineReason: fields.decline_reason }
            : {}),
        };
        getFallbackRequestsMap().set(id, merged);
        return merged;
      }
    }
    return getFallbackRequestsMap().get(id) ?? null;
  }
  return data
    ? requestRowToItem(data as RequestRow)
    : getFallbackRequestsMap().get(id) ?? null;
}

export async function deleteRequest(id: string): Promise<void> {
  getFallbackRequestsMap().delete(id);
  if (!UUID_REGEX.test(id)) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("equipment_requests")
    .delete()
    .eq("id", id);
  if (error && !isPermissionDenied(error)) {
    throw dbError("Failed to delete request", error);
  }
}

export async function reassignRequestsEmail(
  oldEmail: string,
  newEmail: string,
  borrowerName: string
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase
    .from("equipment_requests")
    .update({ email: normalizeEmail(newEmail), borrower_name: borrowerName })
    .eq("email", normalizeEmail(oldEmail));
  if (error) throw dbError("Failed to reassign requests", error);
}

// ============================================================
// Account action requests
// ============================================================

async function nextAccountRequestCode(): Promise<string> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase.rpc("next_account_request_number");
  if (error) throw dbError("Failed to allocate account request code", error);
  return `ACC-${String(data).padStart(4, "0")}`;
}

export async function listAccountRequests(): Promise<AccountActionRequest[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("account_requests")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw dbError("Failed to list account requests", error);
  return (data as AccountRequestRow[]).map(accountRequestRowToItem);
}

export async function getLatestAccountRequest(
  email: string
): Promise<AccountActionRequest | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("account_requests")
    .select("*")
    .eq("email", normalizeEmail(email))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw dbError("Failed to load account request", error);
  return data ? accountRequestRowToItem(data as AccountRequestRow) : null;
}

export async function hasPendingAccountRequest(email: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("account_requests")
    .select("id")
    .eq("email", normalizeEmail(email))
    .eq("status", "Pending")
    .limit(1);
  if (error) throw dbError("Failed to check account requests", error);
  return (data?.length ?? 0) > 0;
}

export async function createAccountRequest(fields: {
  email: string;
  fullName: string;
  memberRole?: MemberRole;
  memberId?: string;
  action: AccountRequestAction;
  reasons: string[];
  reasonNote?: string;
}): Promise<AccountActionRequest> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);

  const requestCode = await nextAccountRequestCode();
  const { data, error } = await supabase
    .from("account_requests")
    .insert({
      request_code: requestCode,
      email: normalizeEmail(fields.email),
      full_name: fields.fullName,
      member_role: fields.memberRole ?? null,
      member_id: fields.memberId ?? null,
      action: fields.action,
      reasons: fields.reasons,
      reason_note: fields.reasonNote ?? null,
      status: "Pending",
    })
    .select("*")
    .single();
  if (error) throw dbError("Failed to create account request", error);
  return accountRequestRowToItem(data as AccountRequestRow);
}

export async function getAccountRequestById(
  id: string
): Promise<AccountActionRequest | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("account_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError("Failed to load account request", error);
  return data ? accountRequestRowToItem(data as AccountRequestRow) : null;
}

export async function updateAccountRequestStatus(
  id: string,
  status: AccountRequestStatus
): Promise<AccountActionRequest | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("account_requests")
    .update({ status })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) throw dbError("Failed to update account request", error);
  return data ? accountRequestRowToItem(data as AccountRequestRow) : null;
}

export async function deletePendingAccountRequests(email: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase
    .from("account_requests")
    .delete()
    .eq("email", normalizeEmail(email))
    .eq("status", "Pending");
  if (error) throw dbError("Failed to cancel account requests", error);
}

export async function reassignAccountRequestsEmail(
  oldEmail: string,
  newEmail: string
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase
    .from("account_requests")
    .update({ email: normalizeEmail(newEmail) })
    .eq("email", normalizeEmail(oldEmail));
  if (error) throw dbError("Failed to reassign account requests", error);
}

export async function deleteRequestsByEquipment(equipmentId: string): Promise<void> {
  for (const [reqId, r] of getFallbackRequestsMap().entries()) {
    if (r.equipmentId === equipmentId) {
      getFallbackRequestsMap().delete(reqId);
    }
  }
  if (!UUID_REGEX.test(equipmentId)) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase
    .from("equipment_requests")
    .delete()
    .eq("equipment_id", equipmentId);
  if (error && !isPermissionDenied(error)) {
    throw dbError("Failed to delete equipment requests", error);
  }
}

export async function deletePendingRequestsByEmail(email: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase
    .from("equipment_requests")
    .delete()
    .eq("email", normalizeEmail(email))
    .eq("status", "Pending");
  if (error) throw dbError("Failed to delete pending requests", error);
}

// ============================================================
// Admins
// ============================================================

export async function getAdminByEmail(
  email: string
): Promise<AdminAccount | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("admins")
    .select("*")
    .eq("email", normalizeEmail(email))
    .maybeSingle();
  if (error) throw dbError("Failed to load admin", error);
  return data ? adminRowToAdmin(data as AdminRow) : null;
}

export async function adminEmailExists(email: string): Promise<boolean> {
  return (await getAdminByEmail(email)) !== null;
}

export async function createAdmin(fields: {
  authUserId: string;
  email: string;
  fullName: string;
  department: string;
  adminId: string;
  contactNumber: string;
  roleTitle: string;
}): Promise<AdminAccount> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("admins")
    .insert({
      id: fields.authUserId,
      email: normalizeEmail(fields.email),
      full_name: fields.fullName,
      department: fields.department,
      admin_id: fields.adminId,
      contact_number: fields.contactNumber,
      role_title: fields.roleTitle,
    })
    .select("*")
    .single();
  if (error) throw dbError("Failed to create admin", error);
  return adminRowToAdmin(data as AdminRow);
}

// ============================================================
// Audit log
// ============================================================

const globalForAudit = globalThis as typeof globalThis & {
  __jdjsFallbackAuditLogs?: AuditLogEntry[];
};

function getFallbackAuditLogs(): AuditLogEntry[] {
  if (!globalForAudit.__jdjsFallbackAuditLogs) {
    globalForAudit.__jdjsFallbackAuditLogs = [];
  }
  return globalForAudit.__jdjsFallbackAuditLogs;
}

export async function recordAuditLog(
  entry: Omit<AuditLogEntry, "id" | "timestamp">
): Promise<AuditLogEntry> {
  const fallbackEntry: AuditLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actorName: entry.actorName,
    actorEmail: entry.actorEmail,
    actorRole: entry.actorRole,
    category: entry.category,
    action: entry.action,
    target: entry.target,
    details: entry.details,
  };

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    getFallbackAuditLogs().unshift(fallbackEntry);
    return fallbackEntry;
  }

  const { data, error } = await supabase
    .from("audit_logs")
    .insert({
      actor_name: entry.actorName,
      actor_email: entry.actorEmail,
      actor_role: entry.actorRole,
      category: entry.category,
      action: entry.action,
      target: entry.target,
      details: entry.details ?? null,
    })
    .select("*")
    .single();
  if (error) {
    getFallbackAuditLogs().unshift(fallbackEntry);
    if (getFallbackAuditLogs().length > 500) {
      getFallbackAuditLogs().length = 500;
    }
    return fallbackEntry;
  }
  const row = data as {
    id: number;
    timestamp: string;
    actor_name: string;
    actor_email: string;
    actor_role: AuditLogEntry["actorRole"];
    category: AuditLogEntry["category"];
    action: string;
    target: string;
    details: string | null;
  };
  return {
    id: String(row.id),
    timestamp: row.timestamp,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    category: row.category,
    action: row.action,
    target: row.target,
    details: row.details ?? undefined,
  };
}

async function listAuditLogs(): Promise<AuditLogEntry[]> {
  const fallback = getFallbackAuditLogs();
  const byId = new Map<string, AuditLogEntry>();
  for (const item of fallback) {
    byId.set(item.id, item);
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("audit_logs")
      .select("*")
      .order("timestamp", { ascending: false })
      .limit(500);
    if (!error && Array.isArray(data)) {
      for (const row of data as Array<{
        id: number;
        timestamp: string;
        actor_name: string;
        actor_email: string;
        actor_role: AuditLogEntry["actorRole"];
        category: AuditLogEntry["category"];
        action: string;
        target: string;
        details: string | null;
      }>) {
        const id = String(row.id);
        if (!byId.has(id)) {
          byId.set(id, {
            id,
            timestamp: row.timestamp,
            actorName: row.actor_name,
            actorEmail: row.actor_email,
            actorRole: row.actor_role,
            category: row.category,
            action: row.action,
            target: row.target,
            details: row.details ?? undefined,
          });
        }
      }
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 500);
}

// ============================================================
// Admin overview payload
// ============================================================

export async function getAdminOverviewPayload() {
  const [equipment, requests, members, accountRequests, auditLogs] =
    await Promise.all([
      listEquipment(),
      listRequests(),
      listMembers(),
      listAccountRequests(),
      listAuditLogs(),
    ]);

  const sortedMembers = members
    .map((s) => ({
      ...serializeStudent(s),
      deactivated: Boolean(s.deactivated),
      deactivationReasons: s.deactivationReasons ?? [],
      deactivationNote: s.deactivationNote ?? "",
      createdAt: s.createdAt,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    equipment,
    requests,
    members: sortedMembers,
    accountRequests,
    auditLogs,
  };
}

export { isSupabaseAdminConfigured };

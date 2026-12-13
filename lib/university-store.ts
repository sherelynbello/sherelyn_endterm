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

function memberRowToStudent(
  row: Omit<MemberRow, "id_card_url"> & { id_card_url?: string | null }
): StudentAccount {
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
  approved_by_name?: string | null;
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
    approvedBy: row.approved_by_name ?? row.approved_by ?? undefined,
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

export async function getMemberByEmail(
  email: string
): Promise<StudentAccount | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("members")
    .select("*")
    .eq("email", normalizeEmail(email))
    .maybeSingle();
  if (error) throw dbError("Failed to load member", error);
  return data ? memberRowToStudent(data as MemberRow) : null;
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

const LIGHTWEIGHT_MEMBER_COLS =
  "id,email,full_name,last_name,first_name,middle_name,middle_initial,extension,sex,birthdate,contact_number,member_role,member_id,course,profile_completed,avatar_url,id_verified,deactivated,deactivation_reasons,deactivation_note,created_at";

export async function listMembers(): Promise<StudentAccount[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("members")
    .select(LIGHTWEIGHT_MEMBER_COLS)
    .order("created_at", { ascending: false });
  if (error) throw dbError("Failed to list members", error);
  return (data as unknown as MemberRow[]).map(memberRowToStudent);
}

export async function getMemberIdCardByEmail(
  email: string
): Promise<string | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("members")
    .select("id_card_url")
    .eq("email", normalized)
    .maybeSingle();
  if (error) throw dbError("Failed to load member ID card", error);
  return (data as { id_card_url: string | null } | null)?.id_card_url ?? null;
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
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("members")
    .update(fields)
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) throw dbError("Failed to update member profile", error);
  if (!data) throw new Error("Member profile was not found.");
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
  if (error) throw dbError("Failed to save member", error);
  return memberRowToStudent(data as MemberRow);
}

export async function setMemberDeactivation(
  email: string,
  deactivated: boolean,
  reasons?: string[],
  note?: string
): Promise<void> {
  const normalized = normalizeEmail(email);
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase
    .from("members")
    .update({
      deactivated,
      deactivation_reasons: deactivated ? reasons ?? null : null,
      deactivation_note: deactivated ? note ?? null : null,
    })
    .eq("email", normalized);
  if (error) throw dbError("Failed to update member status", error);
}

export async function updateMemberRole(
  email: string,
  memberRole: MemberRole
): Promise<void> {
  const normalized = normalizeEmail(email);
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
// Pending signups and password resets
// ============================================================

export async function upsertPendingSignup(
  record: PendingSignupRecord
): Promise<void> {
  const normalized = normalizeEmail(record.email);
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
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
  if (error) throw dbError("Failed to store pending signup", error);
}

export async function getPendingSignup(
  email: string
): Promise<PendingSignupRecord | null> {
  const normalized = normalizeEmail(email);
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("pending_signups")
    .select("*")
    .eq("email", normalized)
    .maybeSingle();
  if (error) throw dbError("Failed to load pending signup", error);
  if (!data) return null;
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
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase.from("pending_signups").delete().eq("email", normalized);
  if (error) throw dbError("Failed to delete pending signup", error);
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
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase.from("password_resets").upsert(
    {
      email: normalized,
      code,
      expires_at: new Date(expiresAt).toISOString(),
    },
    { onConflict: "email" }
  );
  if (error) throw dbError("Failed to store password reset", error);
}

export async function getPasswordReset(
  email: string
): Promise<PasswordResetRecord | null> {
  const normalized = normalizeEmail(email);
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("password_resets")
    .select("*")
    .eq("email", normalized)
    .maybeSingle();
  if (error) throw dbError("Failed to load password reset", error);
  if (!data) {
    return null;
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
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase.from("password_resets").delete().eq("email", normalized);
  if (error) throw dbError("Failed to delete password reset", error);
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

let equipmentSeededOnce = false;

async function ensureEquipmentSeeded(): Promise<void> {
  if (equipmentSeededOnce) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { count, error } = await supabase
    .from("equipment")
    .select("id", { count: "exact", head: true });
  if (error) return;
  if ((count ?? 0) > 0) {
    equipmentSeededOnce = true;
    return;
  }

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

export async function listEquipment(): Promise<EquipmentItem[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment")
    .select("*")
    .order("numeric_id", { ascending: true });
  if (error) throw dbError("Failed to list equipment", error);
  if (!data || data.length === 0) {
    await ensureEquipmentSeeded();
    const { data: seeded, error: seededErr } = await supabase
      .from("equipment")
      .select("*")
      .order("numeric_id", { ascending: true });
    if (seededErr) throw dbError("Failed to list equipment", seededErr);
    return (seeded as EquipmentRow[]).map(equipmentRowToItem);
  }
  equipmentSeededOnce = true;
  return (data as EquipmentRow[]).map(equipmentRowToItem);
}

export async function getEquipmentById(id: string): Promise<EquipmentItem | null> {
  if (!UUID_REGEX.test(id)) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError("Failed to load equipment", error);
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
  if (!supabase) throw dbError("Supabase is not configured", null);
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
  if (error) throw dbError("Failed to create equipment", error);
  return equipmentRowToItem(data as EquipmentRow);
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
  if (!UUID_REGEX.test(id)) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment")
    .update(fields)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) throw dbError("Failed to update equipment", error);
  if (!data) return null;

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
    const { error: syncError } = await supabase
      .from("equipment_requests")
      .update(requestSyncFields)
      .eq("equipment_id", id);
    if (syncError) throw dbError("Failed to update equipment on requests", syncError);
  }
  return equipmentRowToItem(data as EquipmentRow);
}

export async function deleteEquipmentItem(id: string): Promise<boolean> {
  if (!UUID_REGEX.test(id)) return false;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw dbError("Failed to delete equipment", error);
  return Boolean(data?.length);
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
  if (error) throw dbError("Failed to adjust equipment units", error);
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
  if (error) throw dbError("Failed to sync facility units", error);
}

// ============================================================
// Equipment requests
// ============================================================

async function nextRequestCode(): Promise<string> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase.rpc("next_request_number");
  if (error || data == null) throw dbError("Failed to allocate request code", error);
  return `REQ-${String(data).padStart(4, "0")}`;
}

const LIGHTWEIGHT_REQUEST_COLS =
  "id,request_code,borrower_name,email,equipment_id,equipment_name,category,storage_location,request_type,status,reason,letter_file_name,signed_letter_file_name,approved_by,approved_by_name,approved_at,decline_reason,start_date,due_date,pickup_time,due_time,created_at";

const requestAttachmentCache = new Map<
  string,
  {
    letterFileUrl?: string;
    signedLetterFileUrl?: string;
    adminSignatureUrl?: string;
  }
>();

export async function listRequests(email?: string): Promise<EquipmentRequestItem[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const query = supabase
    .from("equipment_requests")
    .select(LIGHTWEIGHT_REQUEST_COLS)
    .order("created_at", { ascending: false });
  if (email !== undefined) query.eq("email", normalizeEmail(email));
  const { data, error } = await query;
  if (error) throw dbError("Failed to list equipment requests", error);

  return (data as unknown as RequestRow[]).map(requestRowToItem);
}

export async function getRequestAttachment(id: string): Promise<{
  letterFileUrl?: string;
  signedLetterFileUrl?: string;
  adminSignatureUrl?: string;
} | null> {
  if (!UUID_REGEX.test(id)) return null;
  const cached = requestAttachmentCache.get(id);
  if (cached) return cached;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment_requests")
    .select("id,letter_file_url,signed_letter_file_url,admin_signature_url")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError("Failed to load request attachment", error);
  if (!data) return null;
  const row = data as {
    id: string;
    letter_file_url: string | null;
    signed_letter_file_url: string | null;
    admin_signature_url: string | null;
  };
  const result = {
    letterFileUrl: row.letter_file_url ?? undefined,
    signedLetterFileUrl: row.signed_letter_file_url ?? undefined,
    adminSignatureUrl: row.admin_signature_url ?? undefined,
  };
  requestAttachmentCache.set(id, result);
  return result;
}

export async function listFacilityBookings() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment_requests")
    .select("id,equipment_id,start_date,due_date,pickup_time,due_time,status,request_type")
    .eq("category", "Campus Facilities")
    .in("status", ["Pending", "Approved"])
    .order("created_at", { ascending: false });
  if (error) throw dbError("Failed to list facility bookings", error);
  return data.map((row) => ({
    id: row.id as string,
    equipmentId: row.equipment_id as string,
    startDate: (row.start_date ?? "") as string,
    dueDate: (row.due_date ?? "") as string,
    pickupTime: (row.pickup_time ?? undefined) as string | undefined,
    dueTime: (row.due_time ?? undefined) as string | undefined,
    status: row.status as "Pending" | "Approved",
    type: row.request_type as RequestType,
  }));
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getRequestById(
  id: string
): Promise<EquipmentRequestItem | null> {
  if (!UUID_REGEX.test(id)) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw dbError("Failed to load request", error);
  return data ? requestRowToItem(data as RequestRow) : null;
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
  if (!supabase) throw dbError("Supabase is not configured", null);
  const requestCode = await nextRequestCode();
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
  if (error) throw dbError("Failed to create request", error);
  return requestRowToItem(data as RequestRow);
}

export async function updateRequest(
  id: string,
  fields: Partial<{
    status: RequestStatus;
    signed_letter_file_name: string;
    signed_letter_file_url: string;
    admin_signature_url: string;
    approved_by_name: string;
    approved_at: string;
    decline_reason: string;
  }>
): Promise<EquipmentRequestItem | null> {
  if (!UUID_REGEX.test(id)) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("equipment_requests")
    .update(fields)
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) throw dbError("Failed to update request", error);
  requestAttachmentCache.delete(id);
  return data ? requestRowToItem(data as RequestRow) : null;
}

export async function deleteRequest(id: string): Promise<void> {
  if (!UUID_REGEX.test(id)) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase.from("equipment_requests").delete().eq("id", id);
  if (error) throw dbError("Failed to delete request", error);
  requestAttachmentCache.delete(id);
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
  if (!UUID_REGEX.test(equipmentId)) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { error } = await supabase
    .from("equipment_requests")
    .delete()
    .eq("equipment_id", equipmentId);
  if (error) throw dbError("Failed to delete equipment requests", error);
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

export async function recordAuditLog(
  entry: Omit<AuditLogEntry, "id" | "timestamp">
): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    console.error("Failed to save audit log: Supabase is not configured.");
    return;
  }
  const { error } = await supabase.from("audit_logs").insert({
    actor_name: entry.actorName,
    actor_email: entry.actorEmail,
    actor_role: entry.actorRole,
    category: entry.category,
    action: entry.action,
    target: entry.target,
    details: entry.details ?? null,
  });
  if (error) console.error("Failed to save audit log:", error.code);
}

type AuditLogRow = {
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

async function listAuditLogs(): Promise<AuditLogEntry[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw dbError("Supabase is not configured", null);
  const { data, error } = await supabase
    .from("audit_logs")
    .select("*")
    .order("timestamp", { ascending: false })
    .limit(200);
  if (error) throw dbError("Failed to list audit logs", error);
  return (data as AuditLogRow[]).map((row) => ({
    id: String(row.id),
    timestamp: row.timestamp,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    category: row.category,
    action: row.action,
    target: row.target,
    details: row.details ?? undefined,
  }));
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

"use client";

import Image from "next/image";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import AvatarCropModal from "@/components/AvatarCropModal";
import BirthdatePicker, {
  calculateAgeFromIso,
} from "@/components/BirthdatePicker";
import CustomDropdown from "@/components/CustomDropdown";
import FacilityCalendarModal, {
  type FacilityBookingSlot,
} from "@/components/FacilityCalendarModal";
import PasswordField from "@/components/PasswordField";
import {
  COUNTRY_DIAL_OPTIONS,
  formatContactNumber,
  parseContactNumber,
} from "@/lib/country-codes";
import { scanUniversityIdImage } from "@/lib/id-ocr";
import {
  createIdempotencyKey,
  isClientRateLimited,
  sendIdempotent,
} from "@/lib/idempotent-fetch";
import {
  getEquipmentPhotoUrl,
  parseEquipmentNumericId,
} from "@/lib/equipment-photos";
import {
  getTodayIsoLocal,
  validateBirthdate,
  validateStrongPassword,
} from "@/lib/password";
import { scrollToFieldById, scrollToFirstError } from "@/lib/scroll-to-error";
import {
  type AccountActionRequest,
  EQUIPMENT_CATEGORIES,
  type EquipmentItem,
  type EquipmentRequestItem,
  type MemberRole,
} from "@/lib/university-store";

export interface StudentProfile {
  fullName: string;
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
  profileCompleted?: boolean;
  email: string;
  avatarUrl?: string;
  idCardUrl?: string;
  idVerified?: boolean;
}

type PortalView =
  | "dashboard"
  | "browse"
  | "facilities"
  | "requests"
  | "borrowed"
  | "returned"
  | "profile"
  | "borrow-form"
  | "reserve-form"
  | "facility-form";

interface UniversityPortalProps {
  student: StudentProfile;
  onSignOut: () => void;
  onProfileUpdate?: (updated: StudentProfile) => void;
  onAccountDeactivated?: (message: string) => void;
}

const EXTENSION_OPTIONS = [
  { value: "None", label: "None" },
  { value: "Jr.", label: "Jr." },
  { value: "Sr.", label: "Sr." },
  { value: "II", label: "II" },
  { value: "III", label: "III" },
  { value: "IV", label: "IV" },
  { value: "V", label: "V" },
];

const SEX_OPTIONS = [
  { value: "Male", label: "Male" },
  { value: "Female", label: "Female" },
  { value: "Prefer not to say", label: "Prefer not to say" },
];

const MEMBER_ROLE_OPTIONS: { value: MemberRole; label: string }[] = [
  { value: "Student", label: "Student" },
  { value: "Faculty", label: "Faculty" },
  { value: "Staff", label: "Staff" },
];

const FACULTY_DEPARTMENT_OPTIONS = [
  { value: "College of Computer Studies", label: "College of Computer Studies" },
  { value: "College of Engineering", label: "College of Engineering" },
  { value: "College of Science", label: "College of Science" },
  { value: "College of Education", label: "College of Education" },
  { value: "College of Business & Accountancy", label: "College of Business & Accountancy" },
  { value: "College of Arts & Humanities", label: "College of Arts & Humanities" },
  { value: "Senior High School Faculty", label: "Senior High School Faculty" },
  { value: "Physical Education & Sports", label: "Physical Education & Sports" },
  { value: "Other Faculty Department", label: "Other Faculty Department" },
];

const DEACTIVATION_REASONS = [
  "Graduated",
  "Transferring",
  "Duplication (Accidentally created another account)",
  "I suspect unauthorized access to my account and want to shut it down.",
  "Other",
];

const DELETION_REASONS = [
  "Graduated / Alumni",
  "Transferring or withdrawing from the university",
  "Privacy concerns / Removing personal data",
  "Duplicate account created by mistake",
  "Other",
];

function getInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

function getCurrentTimeHm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}`;
}

function parseHmToMinutes(hm?: string): number | null {
  if (!hm) return null;
  const m = hm.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function minutesToHm(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.floor(totalMins)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function addDaysToIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2] + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function getDefaultScheduleForDate(chosenDate: string): {
  startDate: string;
  dueDate: string;
  pickupTime: string;
  dueTime: string;
} {
  const todayIso = getTodayIsoLocal();
  const safeStart = chosenDate && chosenDate >= todayIso ? chosenDate : todayIso;
  if (safeStart > todayIso) {
    return {
      startDate: safeStart,
      dueDate: safeStart,
      pickupTime: "09:00",
      dueTime: "10:00",
    };
  }
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const roundedStart = Math.max(8 * 60, Math.ceil((nowMins + 1) / 5) * 5);
  if (roundedStart >= 23 * 60 + 30) {
    const startClamped = Math.min(nowMins + 1, 23 * 60 + 55);
    return {
      startDate: todayIso,
      dueDate: addDaysToIso(todayIso, 1),
      pickupTime: minutesToHm(startClamped),
      dueTime: "09:00",
    };
  }
  return {
    startDate: todayIso,
    dueDate: todayIso,
    pickupTime: minutesToHm(roundedStart),
    dueTime: minutesToHm(Math.min(roundedStart + 60, 23 * 60 + 59)),
  };
}

function formatTime12h(hm?: string): string {
  if (!hm) return "";
  const mins = parseHmToMinutes(hm);
  if (mins === null) return hm;
  const hours24 = Math.floor(mins / 60);
  const minutes = mins % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${period}`;
}

function getRequestScheduleLabels(
  type?: string,
  category?: string
): {
  startLabel: string;
  endLabel: string;
  reasonLabel: string;
} {
  if (type === "Request" || category === "Campus Facilities") {
    return {
      startLabel: "Start Date & Time",
      endLabel: "End Date & Time",
      reasonLabel: "Purpose / Event Reason",
    };
  }
  if (type === "Reserve") {
    return {
      startLabel: "Pickup Date & Time",
      endLabel: "Return / Due Date & Time",
      reasonLabel: "Purpose / Reason",
    };
  }
  return {
    startLabel: "Borrow Date & Time",
    endLabel: "Return / Due Date & Time",
    reasonLabel: "Purpose / Reason",
  };
}

type PersistedPortalDraft = {
  view: PortalView;
  profileTab?: "overview" | "settings";
  formCategory?: string;
  formEquipmentId?: string;
  formReason?: string;
  borrowDate?: string;
  dueDate?: string;
  pickupTime?: string;
  dueTime?: string;
  letterFileName?: string;
  letterFileUrl?: string;
  idempotencyKey?: string;
  inFlight?: boolean;
};

const VALID_PORTAL_VIEWS: PortalView[] = [
  "dashboard",
  "browse",
  "facilities",
  "requests",
  "returned",
  "profile",
  "borrow-form",
  "reserve-form",
  "facility-form",
];

function getPortalDraftStorageKey(email: string): string {
  return `jdjs_portal_draft_${email.trim().toLowerCase()}`;
}

function readPortalDraft(email: string): PersistedPortalDraft | null {
  if (typeof window === "undefined" || !email) return null;
  try {
    const raw = window.sessionStorage.getItem(getPortalDraftStorageKey(email));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPortalDraft>;
    if (!parsed || typeof parsed.view !== "string") return null;
    if (!VALID_PORTAL_VIEWS.includes(parsed.view as PortalView)) return null;
    return parsed as PersistedPortalDraft;
  } catch {
    return null;
  }
}

export default function UniversityPortal({
  student,
  onSignOut,
  onProfileUpdate,
  onAccountDeactivated,
}: UniversityPortalProps) {
  const isProfileComplete = student.profileCompleted !== false;
  const isEmailVerified = student.idVerified !== false;

  const initialDraft = readPortalDraft(student.email);

  const [view, setView] = useState<PortalView>(() => {
    if (!isProfileComplete && !isEmailVerified) return "profile";
    if (!isProfileComplete) return "profile";
    return initialDraft?.view ?? "dashboard";
  });
  const [profileTab, setProfileTab] = useState<"overview" | "settings">(() => {
    if (!isProfileComplete) return "settings";
    return initialDraft?.profileTab ?? "overview";
  });
  const [viewHistory, setViewHistory] = useState<PortalView[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [requests, setRequests] = useState<EquipmentRequestItem[]>([]);
  const [seenApprovedKeys, setSeenApprovedKeys] = useState<Set<string>>(
    () => {
      if (typeof window === "undefined") return new Set();
      try {
        const raw = window.localStorage.getItem(
          `jdjs_seen_req_${student.email}`
        );
        return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
      } catch {
        return new Set();
      }
    }
  );
  const [seenReturnedIds, setSeenReturnedIds] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      const raw = window.localStorage.getItem(
        `jdjs_seen_returned_${student.email}`
      );
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });
  const [pendingNavAction, setPendingNavAction] = useState<
    | {
        kind: "view";
        target: PortalView;
        nextProfileTab?: "overview" | "settings";
      }
    | { kind: "back" }
    | null
  >(null);

  function markRequestUpdatesSeen(list: EquipmentRequestItem[]) {
    setSeenApprovedKeys((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const r of list) {
        if (r.status === "Approved" || r.signedLetterFileUrl) {
          const key = `${r.id}:${r.status}:${r.signedLetterFileUrl ? "signed" : ""}`;
          if (!next.has(key)) {
            next.add(key);
            changed = true;
          }
        }
      }
      if (!changed) return prev;
      try {
        window.localStorage.setItem(
          `jdjs_seen_req_${student.email}`,
          JSON.stringify(Array.from(next))
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function markReturnedSeen(list: EquipmentRequestItem[]) {
    setSeenReturnedIds((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const r of list) {
        if (r.status === "Returned" && !next.has(r.id)) {
          next.add(r.id);
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        window.localStorage.setItem(
          `jdjs_seen_returned_${student.email}`,
          JSON.stringify(Array.from(next))
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function executeNavAction(
    action:
      | {
          kind: "view";
          target: PortalView;
          nextProfileTab?: "overview" | "settings";
        }
      | { kind: "back" }
  ) {
    if (action.kind === "back") {
      if (viewHistory.length === 0) return;
      const previous = viewHistory[viewHistory.length - 1];
      setViewHistory((prev) => prev.slice(0, -1));
      setView(previous);
      if (previous === "requests") {
        markRequestUpdatesSeen(requests);
      } else if (previous === "returned") {
        markReturnedSeen(requests);
      }
      setToast(null);
      return;
    }

    if (action.target !== view) {
      setViewHistory((prev) => [...prev.slice(-9), view]);
    }
    setView(action.target);
    if (action.target === "requests") {
      markRequestUpdatesSeen(requests);
    } else if (action.target === "returned") {
      markReturnedSeen(requests);
    }
    if (action.nextProfileTab) {
      setProfileTab(action.nextProfileTab);
    }
    setMobileMenuOpen(false);
    setToast(null);
  }

  function hasUnsavedWork(
    target?: PortalView,
    nextProfileTab?: "overview" | "settings"
  ): boolean {
    const inProfileSettingsEdit =
      view === "profile" && profileTab === "settings" && isProfileDirty;
    if (inProfileSettingsEdit) {
      if (target === "profile" && nextProfileTab === "settings") return false;
      return true;
    }
    const inRequestDraft =
      view === "borrow-form" ||
      view === "reserve-form" ||
      view === "facility-form";
    if (inRequestDraft && target !== view) {
      return true;
    }
    return false;
  }

  function navigateToView(
    target: PortalView,
    nextProfileTab?: "overview" | "settings"
  ) {
    if (!isProfileComplete && target !== "profile") {
      setView("profile");
      setToast({
        type: "error",
        text: "Please complete your profile (upload photo, choose member type, and enter your ID) before accessing other sections.",
      });
      return;
    }
    if (hasUnsavedWork(target, nextProfileTab)) {
      setMobileMenuOpen(false);
      setPendingNavAction({ kind: "view", target, nextProfileTab });
      return;
    }
    executeNavAction({ kind: "view", target, nextProfileTab });
  }

  function navigateBack() {
    if (viewHistory.length === 0) return;
    if (hasUnsavedWork()) {
      setPendingNavAction({ kind: "back" });
      return;
    }
    executeNavAction({ kind: "back" });
  }

  function toggleSidebar() {
    if (window.matchMedia("(min-width: 1024px)").matches) {
      setSidebarHidden((prev) => !prev);
    } else {
      setMobileMenuOpen((prev) => !prev);
    }
  }

  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [catalogColleges, setCatalogColleges] = useState<string[]>([]);
  const [catalogCourses, setCatalogCourses] = useState<
    Array<{ id: string; name: string; college: string | null }>
  >([]);
  const [customCourseMode, setCustomCourseMode] = useState(false);
  const [facilityReservations, setFacilityReservations] = useState<
    Record<string, { startDate: string; dueDate: string; dueTime?: string }>
  >({});
  const [facilityBookings, setFacilityBookings] = useState<
    Record<string, FacilityBookingSlot[]>
  >({});
  const [calendarFacility, setCalendarFacility] =
    useState<EquipmentItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Search & Browse
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [facilitySearch, setFacilitySearch] = useState("");

  // Notifications, Profile Menu & Logout Confirmation Modal
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Borrow / Reserve Form state
  const [formCategory, setFormCategory] = useState(
    () => initialDraft?.formCategory ?? ""
  );
  const [formEquipmentId, setFormEquipmentId] = useState(
    () => initialDraft?.formEquipmentId ?? ""
  );
  const [formReason, setFormReason] = useState(
    () => initialDraft?.formReason ?? ""
  );
  const [letterFileName, setLetterFileName] = useState(
    () => initialDraft?.letterFileName ?? ""
  );
  const [letterFileUrl, setLetterFileUrl] = useState(
    () => initialDraft?.letterFileUrl ?? ""
  );
  const [borrowDate, setBorrowDate] = useState(
    () => initialDraft?.borrowDate ?? getTodayIso()
  );
  const [dueDate, setDueDate] = useState(
    () => initialDraft?.dueDate ?? getTodayIso()
  );
  const [pickupTime, setPickupTime] = useState(
    () => initialDraft?.pickupTime ?? "09:00"
  );
  const [dueTime, setDueTime] = useState(
    () => initialDraft?.dueTime ?? "10:00"
  );
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const requestKeyRef = useRef<string | null>(
    initialDraft?.idempotencyKey ?? null
  );
  const interruptedDraftRef = useRef<{
    inFlight: boolean;
    equipmentId?: string;
    startDate?: string;
    dueDate?: string;
  } | null>(
    initialDraft?.inFlight
      ? {
          inFlight: true,
          equipmentId: initialDraft.formEquipmentId,
          startDate: initialDraft.borrowDate,
          dueDate: initialDraft.dueDate,
        }
      : null
  );
  const letterInputRef = useRef<HTMLInputElement>(null);

  // Cancel Request busy state
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const cancelKeysRef = useRef<Map<string, string>>(new Map());

  // Profile Form state
  const [firstName, setFirstName] = useState(student.firstName ?? "");
  const [lastName, setLastName] = useState(student.lastName ?? "");
  const [middleName, setMiddleName] = useState(
    student.middleName ?? student.middleInitial ?? ""
  );
  const [extension, setExtension] = useState(student.extension ?? "None");
  const [profileEmail, setProfileEmail] = useState(student.email);
  const initialContact = parseContactNumber(student.contactNumber ?? "");
  const [profileCountryCode, setProfileCountryCode] = useState(
    initialContact.countryCode
  );
  const [contactNumber, setContactNumber] = useState(
    initialContact.localDigits
  );
  const [sex, setSex] = useState(student.sex ?? "Female");
  const [birthdate, setBirthdate] = useState(student.birthdate ?? "");
  const [memberRole, setMemberRole] = useState<MemberRole | "">(
    student.memberRole ?? ""
  );
  const [memberId, setMemberId] = useState(student.memberId ?? "");
  const [course, setCourse] = useState(student.course ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(
    student.avatarUrl
  );
  const [idCardUrl, setIdCardUrl] = useState<string | undefined>(
    student.idCardUrl
  );
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [hasSavedProfile, setHasSavedProfile] = useState(false);
  const profileKeyRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const idCardInputRef = useRef<HTMLInputElement>(null);

  const isProfileDirty =
    firstName.trim() !== (student.firstName ?? "").trim() ||
    lastName.trim() !== (student.lastName ?? "").trim() ||
    middleName.trim() !==
      (student.middleName ?? student.middleInitial ?? "").trim() ||
    extension !== (student.extension ?? "None") ||
    profileEmail.trim().toLowerCase() !== student.email.trim().toLowerCase() ||
    formatContactNumber(profileCountryCode, contactNumber) !==
      formatContactNumber(
        parseContactNumber(student.contactNumber ?? "").countryCode,
        parseContactNumber(student.contactNumber ?? "").localDigits
      ) ||
    sex !== (student.sex ?? "Female") ||
    birthdate !== (student.birthdate ?? "") ||
    memberRole !== (student.memberRole ?? "") ||
    memberId.trim() !== (student.memberId ?? "").trim() ||
    course.trim() !== (student.course ?? "").trim() ||
    (avatarUrl ?? "") !== (student.avatarUrl ?? "") ||
    (idCardUrl ?? "") !== (student.idCardUrl ?? "");

  const isProfileSavedDisabled = hasSavedProfile && !isProfileDirty;

  // Change Password & Forgot Password in Profile state
  const [passwordMode, setPasswordMode] = useState<"change" | "forgot">(
    "change"
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<
    Record<string, string>
  >({});
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const changePasswordKeyRef = useRef<string | null>(null);

  const [profileResetCode, setProfileResetCode] = useState("");
  const [isSendingProfileReset, setIsSendingProfileReset] = useState(false);
  const profileResetKeyRef = useRef<string | null>(null);
  const toastRef = useRef<HTMLDivElement>(null);
  const [profileErrors, setProfileErrors] = useState<Record<string, string>>(
    {}
  );
  const [requestErrors, setRequestErrors] = useState<Record<string, string>>(
    {}
  );
  const [isScanningId, setIsScanningId] = useState(false);
  const [idScanStatus, setIdScanStatus] = useState<
    "idle" | "scanning" | "verified" | "unrecognized"
  >("idle");
  const [idScanMessage, setIdScanMessage] = useState("");
  const [pendingAvatarCropSrc, setPendingAvatarCropSrc] = useState<
    string | null
  >(null);
  const [highlightedRequestId, setHighlightedRequestId] = useState<
    string | null
  >(null);
  const [docPreview, setDocPreview] = useState<{
    title: string;
    url: string;
    fileName: string;
    signatureUrl?: string;
  } | null>(null);

  // Facebook-style Deactivate / Delete Account state
  const [accountAction, setAccountAction] = useState<"deactivate" | "delete">(
    "deactivate"
  );
  const [deactivateStep, setDeactivateStep] = useState<
    "idle" | "reasons" | "confirm"
  >("idle");
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [otherReasonText, setOtherReasonText] = useState("");
  const [deactivatePassword, setDeactivatePassword] = useState("");
  const [showDeactivatePassword, setShowDeactivatePassword] = useState(false);
  const [deactivateConfirmed, setDeactivateConfirmed] = useState(false);
  const [isDeactivating, setIsDeactivating] = useState(false);
  const [accountRequest, setAccountRequest] =
    useState<AccountActionRequest | null>(null);
  const [isCancellingAccountReq, setIsCancellingAccountReq] = useState(false);
  const deactivateKeyRef = useRef<string | null>(null);

  const isProfileDirtyRef = useRef(isProfileDirty);
  const studentRef = useRef(student);
  const onProfileUpdateRef = useRef(onProfileUpdate);
  const onAccountDeactivatedRef = useRef(onAccountDeactivated);
  const onSignOutRef = useRef(onSignOut);

  useEffect(() => {
    isProfileDirtyRef.current = isProfileDirty;
    studentRef.current = student;
    onProfileUpdateRef.current = onProfileUpdate;
    onAccountDeactivatedRef.current = onAccountDeactivated;
    onSignOutRef.current = onSignOut;
  }, [
    isProfileDirty,
    student,
    onProfileUpdate,
    onAccountDeactivated,
    onSignOut,
  ]);

  // Client-side spam / rate-limit guard
  const actionTimestampsRef = useRef<number[]>([]);
  const actionCooldownUntilRef = useRef<number>(0);

  function checkActionRateLimit(): boolean {
    if (isClientRateLimited(actionTimestampsRef, actionCooldownUntilRef, 5, 10_000)) {
      setToast({
        type: "error",
        text: "Too many requests. Please try again later.",
      });
      return false;
    }
    return true;
  }

  useEffect(() => {
    let cancelled = false;

    function handleSyncedAccountPayload(accData: {
      accountRequest?: AccountActionRequest | null;
      accountStatus?: "active" | "deactivated" | "deleted";
      student?: StudentProfile | null;
    }) {
      if (cancelled) return false;
      if (accData.accountStatus === "deactivated") {
        const notify = onAccountDeactivatedRef.current;
        if (notify) {
          notify("Your account has been deactivated by an administrator.");
        } else {
          onSignOutRef.current();
        }
        return true;
      }
      if (accData.accountStatus === "deleted") {
        const notify = onAccountDeactivatedRef.current;
        if (notify) {
          notify("Your account deletion request was approved and your account has been closed.");
        } else {
          onSignOutRef.current();
        }
        return true;
      }
      if (accData.accountRequest !== undefined) {
        setAccountRequest(accData.accountRequest);
      }
      if (accData.student && !isProfileDirtyRef.current) {
        const prev = studentRef.current;
        const next = accData.student;
        if (
          prev.memberRole !== next.memberRole ||
          prev.fullName !== next.fullName ||
          prev.course !== next.course ||
          prev.memberId !== next.memberId ||
          prev.idVerified !== next.idVerified ||
          prev.profileCompleted !== next.profileCompleted ||
          prev.avatarUrl !== next.avatarUrl
        ) {
          onProfileUpdateRef.current?.(next);
        }
      }
      return false;
    }

    async function loadCatalog() {
      try {
        const catRes = await fetch("/api/catalog", { cache: "no-store" });
        const catData = catRes.ok
          ? ((await catRes.json()) as {
              colleges?: string[];
              courses?: Array<{ id: string; name: string; college: string | null }>;
              source?: "jdjs" | "fallback";
            })
          : {};
        let resolvedColleges = Array.isArray(catData.colleges)
          ? catData.colleges
          : [];
        let resolvedCourses = Array.isArray(catData.courses)
          ? catData.courses
          : [];

        const publicJdjsUrl = (
          process.env.NEXT_PUBLIC_JDJS_BASE_URL ?? ""
        )
          .trim()
          .replace(/\/+$/, "");
        if (catData.source !== "jdjs" && publicJdjsUrl) {
          try {
            const directRes = await fetch(`${publicJdjsUrl}/api/public/catalog`, {
              headers: { Accept: "application/json" },
              credentials: "omit",
              cache: "no-store",
              signal: AbortSignal.timeout(3000),
            });
            if (directRes.ok) {
              const directData = (await directRes.json()) as {
                colleges?: string[];
                courses?: Array<{ id: string; name: string; college: string | null }>;
              };
              if (
                Array.isArray(directData.courses) &&
                directData.courses.length > 0
              ) {
                resolvedCourses = directData.courses;
              }
              if (
                Array.isArray(directData.colleges) &&
                directData.colleges.length > 0
              ) {
                resolvedColleges = directData.colleges;
              }
            }
          } catch {
            // Keep server catalog fallback if direct browser fetch fails
          }
        }

        if (!cancelled) {
          if (resolvedColleges.length > 0) {
            setCatalogColleges(resolvedColleges);
          }
          if (resolvedCourses.length > 0) {
            setCatalogCourses(resolvedCourses);
          }
        }
      } catch {
        // Keep built-in fallback options if catalog fetch fails
      }
    }

    async function loadData() {
      try {
        const [res, accRes] = await Promise.all([
          fetch(
            `/api/equipment/borrow?email=${encodeURIComponent(student.email)}`,
            { cache: "no-store" }
          ),
          fetch(
            `/api/auth/deactivate?email=${encodeURIComponent(student.email)}`,
            { cache: "no-store" }
          ),
        ]);
        const data = (await res.json()) as {
          equipment?: EquipmentItem[];
          requests?: EquipmentRequestItem[];
          facilityReservations?: Record<
            string,
            { startDate: string; dueDate: string; dueTime?: string }
          >;
          facilityBookings?: Record<string, FacilityBookingSlot[]>;
        };
        const accData = accRes.ok
          ? ((await accRes.json()) as {
              accountRequest?: AccountActionRequest | null;
              accountStatus?: "active" | "deactivated" | "deleted";
              student?: StudentProfile | null;
            })
          : { accountRequest: null };

        if (!cancelled) {
          if (handleSyncedAccountPayload(accData)) return;
          const loadedEq = data.equipment ?? [];
          const loadedReqs = data.requests ?? [];
          setEquipment(loadedEq);
          setRequests(loadedReqs);
          if (data.facilityReservations) {
            setFacilityReservations(data.facilityReservations);
          }
          if (data.facilityBookings) {
            setFacilityBookings(data.facilityBookings);
          }
          if (loadedEq.length > 0) {
            setFormCategory((prev) => prev || loadedEq[0].category);
            setFormEquipmentId((prev) => prev || loadedEq[0].id);
          }

          if (interruptedDraftRef.current?.inFlight) {
            const interrupted = interruptedDraftRef.current;
            interruptedDraftRef.current = null;
            const alreadySaved = loadedReqs.some(
              (r) =>
                r.status === "Pending" &&
                r.equipmentId === interrupted.equipmentId &&
                r.startDate === interrupted.startDate &&
                r.dueDate === interrupted.dueDate
            );
            if (alreadySaved) {
              requestKeyRef.current = null;
              setFormReason("");
              setLetterFileName("");
              setLetterFileUrl("");
              setView("requests");
              setToast({
                type: "success",
                text: "Your interrupted request was already completed and restored from the database.",
              });
            } else {
              setToast({
                type: "error",
                text: "Previous transaction was interrupted before completing. Database state is unchanged — you can safely review and submit again.",
              });
            }
          }
        }
      } catch {
        if (!cancelled) {
          setToast({
            type: "error",
            text: "Unable to load equipment data. Please refresh.",
          });
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void loadCatalog();
    void loadData();

    async function syncEquipmentAndRequests() {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const [res, accRes] = await Promise.all([
          fetch(
            `/api/equipment/borrow?email=${encodeURIComponent(student.email)}`,
            { cache: "no-store" }
          ),
          fetch(
            `/api/auth/deactivate?email=${encodeURIComponent(student.email)}`,
            { cache: "no-store" }
          ),
        ]);
        if (cancelled) return;
        if (accRes.ok) {
          const accData = (await accRes.json()) as {
            accountRequest?: AccountActionRequest | null;
            accountStatus?: "active" | "deactivated" | "deleted";
            student?: StudentProfile | null;
          };
          if (handleSyncedAccountPayload(accData)) return;
        }
        if (res.ok) {
          const data = (await res.json()) as {
            equipment?: EquipmentItem[];
            requests?: EquipmentRequestItem[];
            facilityReservations?: Record<
              string,
              { startDate: string; dueDate: string; dueTime?: string }
            >;
            facilityBookings?: Record<string, FacilityBookingSlot[]>;
          };
          if (data.equipment) setEquipment(data.equipment);
          if (data.requests) setRequests(data.requests);
          if (data.facilityReservations) {
            setFacilityReservations(data.facilityReservations);
          }
          if (data.facilityBookings) {
            setFacilityBookings(data.facilityBookings);
          }
        }
      } catch {
        // Ignore transient background sync errors
      }
    }

    const interval = setInterval(() => {
      void syncEquipmentAndRequests();
    }, 5000);
    const handleFocusOrVisibility = () => {
      void syncEquipmentAndRequests();
    };
    window.addEventListener("focus", handleFocusOrVisibility);
    document.addEventListener("visibilitychange", handleFocusOrVisibility);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", handleFocusOrVisibility);
      document.removeEventListener("visibilitychange", handleFocusOrVisibility);
    };
  }, [student.email]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
        setProfileMenuOpen(false);
        setLogoutConfirmOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const equipmentOnly = useMemo(
    () => equipment.filter((item) => item.category !== "Campus Facilities"),
    [equipment]
  );

  const facilityItems = useMemo(
    () => equipment.filter((item) => item.category === "Campus Facilities"),
    [equipment]
  );

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of EQUIPMENT_CATEGORIES) {
      if (cat !== "Campus Facilities") {
        map.set(cat, 0);
      }
    }
    for (const item of equipmentOnly) {
      map.set(item.category, (map.get(item.category) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [equipmentOnly]);

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === "Pending"),
    [requests]
  );

  const declinedRequests = useMemo(
    () => requests.filter((r) => r.status === "Declined"),
    [requests]
  );

  const borrowedRequests = useMemo(
    () => requests.filter((r) => r.status === "Approved"),
    [requests]
  );

  const returnedRequests = useMemo(
    () => requests.filter((r) => r.status === "Returned"),
    [requests]
  );

  const isAccountLocked = accountRequest?.status === "Pending";
  const activeOrPendingCount = pendingRequests.length + borrowedRequests.length;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isFormView =
      view === "borrow-form" ||
      view === "reserve-form" ||
      view === "facility-form";
    const draft: PersistedPortalDraft = isFormView
      ? {
          view,
          profileTab,
          formCategory,
          formEquipmentId,
          formReason,
          borrowDate,
          dueDate,
          pickupTime,
          dueTime,
          letterFileName,
          letterFileUrl:
            letterFileUrl && letterFileUrl.length <= 1_800_000
              ? letterFileUrl
              : undefined,
          idempotencyKey: requestKeyRef.current ?? undefined,
          inFlight: isSubmittingRequest,
        }
      : {
          view,
          profileTab,
        };
    try {
      window.sessionStorage.setItem(
        getPortalDraftStorageKey(student.email),
        JSON.stringify(draft)
      );
    } catch {
      // Ignore storage quota errors for large attachments
      try {
        window.sessionStorage.setItem(
          getPortalDraftStorageKey(student.email),
          JSON.stringify({ ...draft, letterFileUrl: undefined })
        );
      } catch {
        // Ignore
      }
    }
  }, [
    student.email,
    view,
    profileTab,
    formCategory,
    formEquipmentId,
    formReason,
    borrowDate,
    dueDate,
    pickupTime,
    dueTime,
    letterFileName,
    letterFileUrl,
    isSubmittingRequest,
  ]);

  useEffect(() => {
    const hasActiveTx =
      isSubmittingRequest ||
      isSavingProfile ||
      isChangingPassword ||
      isDeactivating ||
      Boolean(cancellingId);
    if (!hasActiveTx) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [
    isSubmittingRequest,
    isSavingProfile,
    isChangingPassword,
    isDeactivating,
    cancellingId,
  ]);

  useEffect(() => {
    if (!toast) return;
    if (toastRef.current) {
      toastRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const timer = setTimeout(() => {
      setToast(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const notificationItems = useMemo(() => {
    const requestNotifs = requests.map((req) => ({
      id: req.id,
      kind: req.type as "Borrow" | "Reserve" | "Request",
      title:
        req.type === "Reserve"
          ? `Reservation Request · ${req.equipmentName}`
          : req.type === "Request"
          ? `Facility Request · ${req.equipmentName}`
          : `Borrow Request · ${req.equipmentName}`,
      description:
        req.status === "Declined" && req.declineReason
          ? `${req.category} · ${req.storageLocation} — Declined reason: "${req.declineReason}"`
          : `${req.category} · ${req.storageLocation}${
              req.reason ? ` — "${req.reason}"` : ""
            }`,
      meta: `${req.requestCode} · ${req.startDate}${
        req.pickupTime ? ` at ${formatTime12h(req.pickupTime)}` : ""
      } → ${req.dueDate}${
        req.dueTime ? ` at ${formatTime12h(req.dueTime)}` : ""
      }`,
      status: req.status,
      targetView: "requests" as PortalView,
    }));

    const systemNotifs = [
      {
        id: "sys-profile-status",
        kind: "System" as const,
        title: isProfileComplete
          ? "Member Profile Verified"
          : "Complete Your Member Profile",
        description: isProfileComplete
          ? `Your ${student.memberRole ?? "Member"} profile (${
              student.memberId ?? "verified"
            }) is active for borrowing.`
          : "Upload a profile picture, select your member type, and enter your ID to unlock borrowing.",
        meta: "Account Status · JDJS Equipment Portal",
        status: isProfileComplete ? "Verified" : "Action Required",
        targetView: "profile" as PortalView,
      },
      {
        id: "sys-welcome",
        kind: "System" as const,
        title: "Welcome to JDJS Equipment Portal",
        description: `Browse ${
          equipment.length || 57
        } items & venues across Science Lab, Sports Room, Media Studio, DRRM, Maintenance Room, and Campus Facilities.`,
        meta: "System Notice · All endpoints idempotent",
        status: "Info",
        targetView: "browse" as PortalView,
      },
    ];

    return [...requestNotifs, ...systemNotifs];
  }, [
    requests,
    equipment.length,
    isProfileComplete,
    student.memberRole,
    student.memberId,
  ]);

  const unreadCount = useMemo(
    () => notificationItems.filter((n) => !readIds.has(n.id)).length,
    [notificationItems, readIds]
  );

  const searchMatchedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return equipmentOnly;
    return equipmentOnly.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.brandModel.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.storageLocation.toLowerCase().includes(q)
    );
  }, [equipmentOnly, searchQuery]);

  const filteredFacilities = useMemo(() => {
    const q = facilitySearch.trim().toLowerCase();
    if (!q) return facilityItems;
    return facilityItems.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.brandModel.toLowerCase().includes(q) ||
        item.storageLocation.toLowerCase().includes(q)
    );
  }, [facilityItems, facilitySearch]);

  const activeCategory = selectedCategory;

  const browseItems = useMemo(
    () =>
      activeCategory === "All"
        ? searchMatchedItems
        : searchMatchedItems.filter((i) => i.category === activeCategory),
    [searchMatchedItems, activeCategory]
  );

  const selectedFormItem = useMemo(
    () => equipment.find((e) => e.id === formEquipmentId) ?? null,
    [equipment, formEquipmentId]
  );

  function openRequestForm(
    targetView: "borrow-form" | "reserve-form" | "facility-form",
    preselected?: EquipmentItem,
    preselectedDate?: string
  ) {
    if (accountRequest?.status === "Pending") {
      setToast({
        type: "error",
        text: "New borrowing is paused while your account deactivation or deletion request is pending admin review.",
      });
      return;
    }
    if (
      preselected?.condition === "Under Maintenance" ||
      preselected?.condition === "Needs Repair"
    ) {
      setToast({
        type: "error",
        text:
          preselected.condition === "Needs Repair"
            ? `${preselected.name} is currently marked Needs Repair and cannot be requested.`
            : `${preselected.name} is currently under maintenance and cannot be requested.`,
      });
      return;
    }
    const item =
      preselected ??
      (targetView === "facility-form" ? facilityItems[0] : equipmentOnly[0]);
    if (item) {
      setFormCategory(item.category);
      setFormEquipmentId(item.id);
    }
    const schedule = getDefaultScheduleForDate(
      preselectedDate || getTodayIso()
    );
    setFormReason("");
    setLetterFileName("");
    setLetterFileUrl("");
    setBorrowDate(schedule.startDate);
    setDueDate(schedule.dueDate);
    setPickupTime(schedule.pickupTime);
    setDueTime(schedule.dueTime);
    setRequestErrors({});
    requestKeyRef.current = null;
    setToast(null);
    if (view !== targetView) {
      setViewHistory((prev) => [...prev.slice(-9), view]);
    }
    setView(targetView);
  }

  async function handleSubmitRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmittingRequest || !selectedFormItem) return;
    if (!checkActionRateLimit()) return;

    const isFacilityReq =
      view === "facility-form" ||
      selectedFormItem.category === "Campus Facilities";
    const todayIso = getTodayIsoLocal();
    if (!borrowDate || borrowDate < todayIso) {
      setRequestErrors({
        startDate: isFacilityReq
          ? "Start date cannot be in the past."
          : "Request date cannot be in the past.",
      });
      scrollToFieldById("start-date");
      return;
    }

    if (!dueDate || dueDate < borrowDate) {
      setRequestErrors({
        dueDate: isFacilityReq
          ? "End date cannot be earlier than the start date."
          : "Return / due date cannot be earlier than the borrow / pickup date.",
      });
      scrollToFieldById("due-date");
      return;
    }

    const nowHm = getCurrentTimeHm();
    const nowMins = parseHmToMinutes(nowHm) ?? 0;
    const pickupMins = parseHmToMinutes(pickupTime);
    const dueMins = parseHmToMinutes(dueTime);

    if (!pickupTime || pickupMins === null) {
      setRequestErrors({
        pickupTime: isFacilityReq
          ? "Please select a valid start time."
          : "Please select a valid borrow / pickup time.",
      });
      scrollToFieldById("pickup-time");
      return;
    }

    if (borrowDate === todayIso && pickupMins < nowMins) {
      setRequestErrors({
        pickupTime: isFacilityReq
          ? "Start time cannot be in the past. Please choose a present or upcoming time."
          : "Borrow / pickup time cannot be in the past. Please choose a present or upcoming time.",
      });
      scrollToFieldById("pickup-time");
      return;
    }

    if (!dueTime || dueMins === null) {
      setRequestErrors({
        dueTime: isFacilityReq
          ? "Please select a valid end time."
          : "Please select a valid return / due time.",
      });
      scrollToFieldById("due-time");
      return;
    }

    if (dueDate === todayIso && dueMins <= nowMins) {
      setRequestErrors({
        dueTime: isFacilityReq
          ? "End time must be a present or future time, not in the past."
          : "Return / due time must be a present or future time, not in the past.",
      });
      scrollToFieldById("due-time");
      return;
    }

    if (dueDate === borrowDate && dueMins <= pickupMins) {
      setRequestErrors({
        dueTime: isFacilityReq
          ? "End time must be later than the start time."
          : "Return / due time must be later than the borrow / pickup time.",
      });
      scrollToFieldById("due-time");
      return;
    }

    if (selectedFormItem.category === "Campus Facilities") {
      const bookings = facilityBookings[selectedFormItem.id] ?? [];
      const conflict = bookings.find(
        (b) => b.startDate <= dueDate && borrowDate <= b.dueDate
      );
      if (conflict) {
        const msg = `This facility is already ${
          conflict.status === "Approved" ? "borrowed" : "reserved"
        } from ${conflict.startDate} to ${conflict.dueDate}. Please choose other available dates.`;
        setRequestErrors({
          startDate: msg,
          dueDate: "Choose dates outside the booked schedule.",
        });
        scrollToFieldById("start-date");
        return;
      }
    }

    if (!letterFileName || !letterFileUrl) {
      setRequestErrors({
        letter: "Please attach your borrowing/request letter before submitting.",
      });
      scrollToFieldById("request-letter-section");
      return;
    }
    setRequestErrors({});

    if (!requestKeyRef.current) {
      requestKeyRef.current = createIdempotencyKey();
    }

    const type =
      view === "reserve-form"
        ? "Reserve"
        : view === "facility-form"
        ? "Request"
        : "Borrow";
    setIsSubmittingRequest(true);
    setToast(null);

    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
        equipment?: EquipmentItem[];
        requests?: EquipmentRequestItem[];
        facilityReservations?: Record<
          string,
          { startDate: string; dueDate: string; dueTime?: string }
        >;
        facilityBookings?: Record<string, FacilityBookingSlot[]>;
      }>(
        "/api/equipment/borrow",
        "POST",
        {
          email: student.email,
          borrowerName: student.fullName,
          equipmentId: selectedFormItem.id,
          type,
          reason: formReason.trim() || undefined,
          letterFileName,
          letterFileUrl,
          startDate: borrowDate,
          dueDate,
          pickupTime: pickupTime || undefined,
          dueTime: dueTime || undefined,
        },
        requestKeyRef.current
      );

      if (!res.ok) {
        setToast({
          type: "error",
          text: res.data.error ?? "Unable to submit request.",
        });
        return;
      }

      requestKeyRef.current = null;
      interruptedDraftRef.current = null;
      setFormReason("");
      setLetterFileName("");
      setLetterFileUrl("");
      if (res.data.equipment) setEquipment(res.data.equipment);
      if (res.data.requests) setRequests(res.data.requests);
      if (res.data.facilityReservations) {
        setFacilityReservations(res.data.facilityReservations);
      }
      if (res.data.facilityBookings) {
        setFacilityBookings(res.data.facilityBookings);
      }
      setToast({
        type: "success",
        text: res.data.message ?? "Request submitted.",
      });
      setView("requests");
    } catch {
      setToast({
        type: "error",
        text: "Network error. Retrying will safely reuse the same idempotency key.",
      });
    } finally {
      setIsSubmittingRequest(false);
    }
  }

  async function handleCancelRequest(reqItem: EquipmentRequestItem) {
    if (cancellingId) return;
    let key = cancelKeysRef.current.get(reqItem.id);
    if (!key) {
      key = createIdempotencyKey();
      cancelKeysRef.current.set(reqItem.id, key);
    }

    setCancellingId(reqItem.id);
    setToast(null);

    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
        equipment?: EquipmentItem[];
        requests?: EquipmentRequestItem[];
        facilityReservations?: Record<
          string,
          { startDate: string; dueDate: string; dueTime?: string }
        >;
        facilityBookings?: Record<string, FacilityBookingSlot[]>;
      }>(
        "/api/equipment/borrow",
        "DELETE",
        { email: student.email, requestId: reqItem.id },
        key
      );

      if (!res.ok) {
        setToast({
          type: "error",
          text: res.data.error ?? "Unable to cancel request.",
        });
        return;
      }

      cancelKeysRef.current.delete(reqItem.id);
      if (res.data.equipment) setEquipment(res.data.equipment);
      if (res.data.requests) setRequests(res.data.requests);
      if (res.data.facilityReservations) {
        setFacilityReservations(res.data.facilityReservations);
      }
      if (res.data.facilityBookings) {
        setFacilityBookings(res.data.facilityBookings);
      }
      setToast({
        type: "success",
        text: res.data.message ?? "Request cancelled.",
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error. Retrying will safely reuse the same idempotency key.",
      });
    } finally {
      setCancellingId(null);
    }
  }

  const PROFILE_FIELD_IDS: Record<string, string> = {
    avatar: "profile-avatar-section",
    firstName: "profile-first-name",
    lastName: "profile-last-name",
    email: "profile-email",
    contactNumber: "profile-contact",
    memberRole: "profile-member-role",
    birthdate: "profile-birthdate",
    memberId: "member-id",
    course: "member-course",
  };

  function resetProfileDraft() {
    setFirstName(student.firstName ?? "");
    setLastName(student.lastName ?? "");
    setMiddleName(student.middleName ?? student.middleInitial ?? "");
    setExtension(student.extension ?? "None");
    setProfileEmail(student.email ?? "");
    const parsedPhone = parseContactNumber(student.contactNumber ?? "");
    setProfileCountryCode(parsedPhone.countryCode);
    setContactNumber(parsedPhone.localDigits);
    setSex(student.sex ?? "Female");
    setBirthdate(student.birthdate ?? "");
    setMemberRole(student.memberRole ?? "");
    setMemberId(student.memberId ?? "");
    setCourse(student.course ?? "");
    setAvatarUrl(student.avatarUrl);
    setIdCardUrl(student.idCardUrl);
    setProfileErrors({});
    profileKeyRef.current = null;
  }

  async function saveProfileChanges(): Promise<boolean> {
    if (isSavingProfile) return false;

    const errors: Record<string, string> = {};

    if (!avatarUrl) {
      errors.avatar = "Please upload a profile picture before saving.";
    }
    if (firstName.trim().length < 2) {
      errors.firstName = "First name is required.";
    }
    if (lastName.trim().length < 2) {
      errors.lastName = "Last name is required.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileEmail.trim())) {
      errors.email = "Enter a valid email address.";
    }
    const activeCountry =
      COUNTRY_DIAL_OPTIONS.find((c) => c.code === profileCountryCode) ??
      COUNTRY_DIAL_OPTIONS[0];
    const contactDigits = contactNumber.replace(/\D/g, "");
    if (
      profileCountryCode === "PH"
        ? contactDigits.length !== 9
        : contactDigits.length < 7 || contactDigits.length > 12
    ) {
      errors.contactNumber =
        profileCountryCode === "PH"
          ? "Enter the 9 digits after +63 9."
          : `Enter a valid contact number (7–${activeCountry.maxDigits} digits).`;
    }
    if (!memberRole) {
      errors.memberRole =
        "Please choose your Member Type (Student, Faculty, or Staff).";
    }
    if (birthdate.trim()) {
      const birthdateError = validateBirthdate(birthdate);
      if (birthdateError) {
        errors.birthdate = birthdateError;
      }
    }
    if (memberId.trim().length < 4) {
      const idName =
        memberRole === "Student"
          ? "Student ID"
          : memberRole === "Faculty"
          ? "Faculty ID"
          : memberRole === "Staff"
          ? "Staff ID"
          : "University ID";
      errors.memberId = `Please enter a valid ${idName} (at least 4 digits) or upload your JDJS ID.`;
    }
    if (course.trim().length < 2) {
      const courseLabel =
        memberRole === "Faculty"
          ? "Faculty Department / College"
          : memberRole === "Staff"
          ? "Office / Department"
          : "Course / Program";
      errors.course = `Please enter your ${courseLabel}.`;
    }

    if (Object.keys(errors).length > 0) {
      setProfileErrors(errors);
      scrollToFirstError(errors, PROFILE_FIELD_IDS);
      return false;
    }
    setProfileErrors({});
    if (!checkActionRateLimit()) return false;

    if (!profileKeyRef.current) {
      profileKeyRef.current = createIdempotencyKey();
    }

    setIsSavingProfile(true);
    setToast(null);

    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
        student?: StudentProfile;
      }>(
        "/api/auth/profile",
        "POST",
        {
          currentEmail: student.email,
          firstName,
          lastName,
          middleName,
          extension,
          sex,
          birthdate,
          contactNumber: formatContactNumber(
            profileCountryCode,
            contactNumber
          ),
          memberRole,
          memberId: memberId.trim(),
          course: course.trim(),
          email: profileEmail,
          avatarUrl: avatarUrl ?? null,
          idCardUrl: idCardUrl ?? null,
        },
        profileKeyRef.current
      );

      if (!res.ok || !res.data.student) {
        const errMsg = res.data.error ?? "Could not save profile changes.";
        if (/(student id|faculty id|staff id)/i.test(errMsg)) {
          const nextErrors = { memberId: errMsg };
          setProfileErrors((prev) => ({ ...prev, ...nextErrors }));
          scrollToFirstError(nextErrors, PROFILE_FIELD_IDS);
        }
        setToast({
          type: "error",
          text: errMsg,
        });
        return false;
      }

      profileKeyRef.current = null;
      setHasSavedProfile(true);
      onProfileUpdate?.(res.data.student);
      setToast({
        type: "success",
        text: res.data.message ?? "Profile changes saved.",
      });
      return true;
    } catch {
      setToast({
        type: "error",
        text: "Network error. Retrying will safely reuse the same idempotency key.",
      });
      return false;
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleSaveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await saveProfileChanges();
  }

  async function handleChangePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isChangingPassword) return;

    const errors: Record<string, string> = {};
    if (!currentPassword) {
      errors.currentPassword = "Enter your current password.";
    }
    const passwordError = validateStrongPassword(newPassword);
    if (passwordError) {
      errors.newPassword = passwordError;
    }
    if (newPassword !== confirmNewPassword) {
      errors.confirmNewPassword = "New password and confirmation do not match.";
    }

    if (Object.keys(errors).length > 0) {
      setPasswordErrors(errors);
      setToast({
        type: "error",
        text: Object.values(errors)[0],
      });
      scrollToFirstError(errors, {
        currentPassword: "current-password",
        newPassword: "new-password",
        confirmNewPassword: "confirm-new-password",
      });
      return;
    }
    setPasswordErrors({});

    if (!changePasswordKeyRef.current) {
      changePasswordKeyRef.current = createIdempotencyKey();
    }

    setIsChangingPassword(true);
    setToast(null);

    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
      }>(
        "/api/auth/change-password",
        "POST",
        {
          email: student.email,
          currentPassword,
          newPassword,
        },
        changePasswordKeyRef.current
      );

      if (!res.ok) {
        const msg = res.data.error ?? "Unable to change password.";
        const lower = msg.toLowerCase();
        if (
          res.status === 401 ||
          lower.includes("current password") ||
          lower.includes("incorrect")
        ) {
          setPasswordErrors({ currentPassword: msg });
          scrollToFieldById("current-password");
        } else if (lower.includes("new password")) {
          setPasswordErrors({ newPassword: msg });
          scrollToFieldById("new-password");
        }
        setToast({
          type: "error",
          text: msg,
        });
        return;
      }

      changePasswordKeyRef.current = null;
      setPasswordErrors({});
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setToast({
        type: "success",
        text: res.data.message ?? "Password updated successfully.",
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error. Retrying will safely reuse the same idempotency key.",
      });
    } finally {
      setIsChangingPassword(false);
    }
  }

  async function handleSendProfileResetCode() {
    if (isSendingProfileReset) return;
    setIsSendingProfileReset(true);
    setToast(null);

    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
      }>(
        "/api/auth/forgot-password",
        "POST",
        { email: student.email },
        createIdempotencyKey()
      );

      if (!res.ok) {
        setToast({
          type: "error",
          text: res.data.error ?? "Unable to send reset code.",
        });
        return;
      }

      setPasswordMode("forgot");
      setProfileResetCode("");
      setNewPassword("");
      setConfirmNewPassword("");
      profileResetKeyRef.current = null;
      setToast({
        type: "success",
        text:
          res.data.message ??
          `Sent a 6-digit password reset code to ${student.email}.`,
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error while sending reset code.",
      });
    } finally {
      setIsSendingProfileReset(false);
    }
  }

  async function handleSubmitProfileReset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isChangingPassword) return;

    const errors: Record<string, string> = {};
    if (!/^\d{6}$/.test(profileResetCode.trim())) {
      errors.resetCode = "Enter the 6-digit verification code sent to your email.";
    }
    const passwordError = validateStrongPassword(newPassword);
    if (passwordError) {
      errors.newPassword = passwordError;
    }
    if (newPassword !== confirmNewPassword) {
      errors.confirmNewPassword = "New password and confirmation do not match.";
    }

    if (Object.keys(errors).length > 0) {
      setPasswordErrors(errors);
      setToast({
        type: "error",
        text: Object.values(errors)[0],
      });
      scrollToFirstError(errors, {
        resetCode: "profile-reset-code",
        newPassword: "forgot-new-password",
        confirmNewPassword: "forgot-confirm-password",
      });
      return;
    }
    setPasswordErrors({});

    if (!profileResetKeyRef.current) {
      profileResetKeyRef.current = createIdempotencyKey();
    }

    setIsChangingPassword(true);
    setToast(null);

    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
      }>(
        "/api/auth/forgot-password",
        "POST",
        {
          email: student.email,
          code: profileResetCode.trim(),
          newPassword,
        },
        profileResetKeyRef.current
      );

      if (!res.ok) {
        const msg = res.data.error ?? "Unable to reset password.";
        if (msg.toLowerCase().includes("code")) {
          setPasswordErrors({ resetCode: msg });
        } else if (msg.toLowerCase().includes("password")) {
          setPasswordErrors({ newPassword: msg });
        }
        setToast({
          type: "error",
          text: msg,
        });
        return;
      }

      profileResetKeyRef.current = null;
      setPasswordErrors({});
      setProfileResetCode("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordMode("change");
      setToast({
        type: "success",
        text: res.data.message ?? "Password has been reset successfully.",
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error. Retrying will safely reuse the same idempotency key.",
      });
    } finally {
      setIsChangingPassword(false);
    }
  }

  function toggleDeactivationReason(reason: string) {
    setSelectedReasons((prev) =>
      prev.includes(reason)
        ? prev.filter((r) => r !== reason)
        : [...prev, reason]
    );
    deactivateKeyRef.current = null;
  }

  function handleContinueFromReasons() {
    if (selectedReasons.length === 0) {
      setToast({
        type: "error",
        text: "Please select at least one reason for deactivating your account.",
      });
      return;
    }

    if (
      selectedReasons.includes("Other") &&
      otherReasonText.trim().length < 3
    ) {
      setToast({
        type: "error",
        text: "Please describe your reason in the 'Other' text box.",
      });
      return;
    }

    setToast(null);
    setDeactivateStep("confirm");
  }

  async function handleDeactivateAccount(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isDeactivating) return;

    if (!deactivatePassword) {
      setToast({
        type: "error",
        text: "Enter your current password to confirm account deactivation.",
      });
      return;
    }

    if (!deactivateConfirmed) {
      setToast({
        type: "error",
        text: "Please check the confirmation box before deactivating your account.",
      });
      return;
    }

    if (!deactivateKeyRef.current) {
      deactivateKeyRef.current = createIdempotencyKey();
    }

    setIsDeactivating(true);
    setToast(null);

    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
        accountRequest?: AccountActionRequest | null;
      }>(
        "/api/auth/deactivate",
        "POST",
        {
          email: student.email,
          password: deactivatePassword,
          action: accountAction,
          reasons: selectedReasons,
          otherReason: otherReasonText.trim() || undefined,
          confirmed: deactivateConfirmed,
        },
        deactivateKeyRef.current
      );

      if (!res.ok) {
        if (res.data.accountRequest) {
          setAccountRequest(res.data.accountRequest);
          setDeactivateStep("idle");
        }
        setToast({
          type: "error",
          text: res.data.error ?? "Unable to submit account request.",
        });
        return;
      }

      deactivateKeyRef.current = null;
      if (res.data.accountRequest) {
        setAccountRequest(res.data.accountRequest);
      }
      setDeactivateStep("idle");
      setDeactivatePassword("");
      setDeactivateConfirmed(false);
      setToast({
        type: "success",
        text:
          res.data.message ??
          "Your account request has been submitted for admin review.",
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error. Retrying will safely reuse the same idempotency key.",
      });
    } finally {
      setIsDeactivating(false);
    }
  }

  async function handleCancelAccountRequest() {
    if (!accountRequest || isCancellingAccountReq) return;
    setIsCancellingAccountReq(true);
    setToast(null);
    try {
      const res = await sendIdempotent<{
        message?: string;
        error?: string;
        accountRequest?: AccountActionRequest | null;
      }>(
        "/api/auth/deactivate",
        "DELETE",
        { email: student.email, requestId: accountRequest.id },
        createIdempotencyKey()
      );
      if (!res.ok) {
        setToast({
          type: "error",
          text: res.data.error ?? "Unable to cancel account request.",
        });
        return;
      }
      setAccountRequest(res.data.accountRequest ?? null);
      setToast({
        type: "success",
        text: res.data.message ?? "Account request cancelled.",
      });
    } catch {
      setToast({
        type: "error",
        text: "Network error while cancelling account request.",
      });
    } finally {
      setIsCancellingAccountReq(false);
    }
  }

  function readImageAsDataUrl(
    file: File | undefined,
    onLoaded: (dataUrl: string) => void
  ) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setToast({
        type: "error",
        text: "Please select an image file only (PNG, JPG, WEBP, or GIF).",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onLoaded(reader.result);
        profileKeyRef.current = null;
      }
    };
    reader.readAsDataURL(file);
  }

  function handleLetterPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setToast({
        type: "error",
        text: "Please attach a letter file smaller than 2 MB.",
      });
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setLetterFileName(file.name);
        setLetterFileUrl(reader.result);
        setRequestErrors((prev) => ({ ...prev, letter: "" }));
        setToast((prev) => (prev?.type === "error" ? null : prev));
        requestKeyRef.current = null;
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAvatarPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    readImageAsDataUrl(file, (url) => {
      setPendingAvatarCropSrc(url);
    });
  }

  function handleIdCardPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    readImageAsDataUrl(file, async (dataUrl) => {
      if (!dataUrl) {
        setIdCardUrl(undefined);
        setIdScanStatus("idle");
        setIdScanMessage("");
        return;
      }

      setIsScanningId(true);
      setIdScanStatus("scanning");
      setIdScanMessage("Scanning & verifying JDJS University ID card...");
      setProfileErrors((prev) => ({ ...prev, idCard: "" }));

      try {
        const result = await scanUniversityIdImage(dataUrl);
        if (!result.isUniversityId || !result.detectedId) {
          setIdCardUrl(undefined);
          setIdScanStatus("unrecognized");
          const rejectMsg =
            "Only a verified JDJS University ID card (showing JDJS University and your ID Number) can be uploaded.";
          setIdScanMessage(rejectMsg);
          setProfileErrors((prev) => ({ ...prev, idCard: rejectMsg }));
          setToast({ type: "error", text: rejectMsg });
          return;
        }

        setIdCardUrl(dataUrl);
        profileKeyRef.current = null;

        if (result.detectedRole) {
          setMemberRole(result.detectedRole);
          setProfileErrors((prev) => ({ ...prev, memberRole: "" }));
        }

        if (result.detectedCourse) {
          setCourse(result.detectedCourse);
          setProfileErrors((prev) => ({ ...prev, course: "" }));
        }

        setMemberId(result.detectedId);
        setProfileErrors((prev) => ({ ...prev, memberId: "", idCard: "" }));
        setIdScanStatus("verified");
        const filledParts = [
          `ID #${result.detectedId}`,
          result.detectedRole ?? null,
          result.detectedCourse ?? null,
        ]
          .filter(Boolean)
          .join(" · ");
        setIdScanMessage(`JDJS University ID verified! Auto-filled ${filledParts}.`);
      } finally {
        setIsScanningId(false);
      }
    });
  }

  const resolvedRole = student.memberRole || memberRole;
  const activeMemberLabel = resolvedRole
    ? `${resolvedRole} Member`
    : "Profile Setup Pending";
  const activeMemberId = student.memberId || memberId;

  const headerTitle =
    view === "dashboard" || view === "borrow-form" || view === "reserve-form"
      ? "Dashboard"
      : view === "browse"
      ? "Browse Equipment"
      : view === "facilities" || view === "facility-form"
      ? "Campus Facilities"
      : view === "requests"
      ? "My Requests"
      : view === "borrowed"
      ? "My Borrow"
      : view === "returned"
      ? "My Returned"
      : "Profile";

  return (
    <div className="fixed inset-0 z-20 flex h-screen w-full overflow-hidden bg-white text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Deep Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col justify-between bg-[#111c2d] text-slate-200 transition-all duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarHidden ? "lg:-ml-64" : "lg:ml-0"}`}
      >
        <div>
          <div className="flex items-center gap-3 border-b border-white/8 px-5 py-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center">
              <Image
                src="/images/jdjs-logo.png"
                alt="JDJS University Crest"
                width={36}
                height={36}
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider text-white uppercase">
                JDJS University
              </p>
              <p className="text-[10px] font-semibold leading-tight tracking-[0.14em] text-[#dca03a] uppercase">
                Equipment Portal
              </p>
            </div>
          </div>

          {/* Member Identity Block */}
          <button
            type="button"
            onClick={() => {
              setProfileTab("overview");
              navigateToView("profile");
            }}
            disabled={!isEmailVerified}
            aria-disabled={!isEmailVerified}
            title={!isEmailVerified ? "Verify your email to access profile" : undefined}
            className="border-b border-white/8 px-5 py-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
          >
            <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-400 uppercase">
              Member
            </p>
            <p className="mt-1 truncate text-sm font-bold text-white">
              {student.fullName}
            </p>
            <p className="mt-0.5 text-xs font-medium text-[#dca03a]">
              {activeMemberLabel}
            </p>
          </button>

          <nav aria-label="Portal navigation" className="mt-4 space-y-1.5 px-3">
            {(
              [
                { id: "dashboard", label: "Dashboard" },
                { id: "browse", label: "Browse Equipment" },
                { id: "facilities", label: "Campus Facilities" },
                { id: "requests", label: "My Requests" },
                { id: "borrowed", label: "My Borrow" },
                { id: "returned", label: "My Returned" },
                { id: "profile", label: "My Profile" },
              ] as const
            ).map((item) => {
              const isActive =
                view === item.id ||
                (item.id === "dashboard" &&
                  (view === "borrow-form" || view === "reserve-form")) ||
                (item.id === "facilities" && view === "facility-form");
              const badgeCount =
                item.id === "requests"
                  ? pendingRequests.length
                  : item.id === "borrowed"
                  ? borrowedRequests.length
                  : item.id === "returned"
                  ? returnedRequests.filter((r) => !seenReturnedIds.has(r.id))
                      .length
                  : 0;
              const hasUnseenApproved =
                item.id === "requests" &&
                requests.some(
                  (r) =>
                    (r.status === "Approved" || Boolean(r.signedLetterFileUrl)) &&
                    !seenApprovedKeys.has(
                      `${r.id}:${r.status}:${r.signedLetterFileUrl ? "signed" : ""}`
                    )
                );
              const isDashboard = item.id === "dashboard";
              const isProfileNav = item.id === "profile";
              const isClickable = isEmailVerified || isProfileComplete;
              const isNavDisabled = isProfileNav
                ? false
                : isDashboard
                ? !isClickable
                : !isProfileComplete;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={isNavDisabled}
                  aria-disabled={isNavDisabled}
                  title={
                    isNavDisabled
                      ? isDashboard
                        ? "Verify your email to access dashboard"
                        : "Complete your profile first to unlock navigation"
                      : undefined
                  }
                  onClick={() =>
                    isProfileNav
                      ? navigateToView(
                          "profile",
                          isProfileComplete ? "overview" : "settings"
                        )
                      : navigateToView(item.id)
                  }
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-300 ${
                    isActive
                      ? "cursor-pointer bg-[#dca03a] font-bold text-[#141926] shadow-md shadow-[#dca03a]/20"
                      : "cursor-pointer font-medium text-slate-300 hover:bg-white/6 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span>{item.label}</span>
                    {hasUnseenApproved && (
                      <span
                        title="You have an approved request update"
                        className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-[#111c2d]"
                      />
                    )}
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold ${
                        isActive
                          ? "bg-[#141926] text-[#dca03a]"
                          : "bg-[#dca03a] text-[#141926]"
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Log Out Button */}
        <div className="p-4">
          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            className="w-full cursor-pointer rounded-xl border border-white/15 bg-transparent py-2 text-xs font-semibold text-slate-200 transition hover:border-[#dca03a]/60 hover:bg-white/5 hover:text-white"
          >
            Log Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
        {/* Top Bar */}
        <header className="relative z-20 flex shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-4 py-3 backdrop-blur-md sm:px-7">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarHidden ? "Show sidebar" : "Hide sidebar"}
              title={sidebarHidden ? "Show sidebar" : "Hide sidebar"}
              className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-4 w-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>

            {viewHistory.length > 0 && (
              <button
                type="button"
                onClick={navigateBack}
                aria-label="Go back to previous page"
                title="Back"
                className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-700 transition hover:bg-slate-100"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-4 w-4"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
              </button>
            )}

            <h1 className="shrink-0 text-base font-bold text-slate-900">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {/* Notifications Bell Button (opens modal) */}
            <button
              type="button"
              aria-label="Notifications"
              aria-expanded={notificationsOpen}
              onClick={() => {
                setReadIds(new Set(notificationItems.map((n) => n.id)));
                setNotificationsOpen(true);
              }}
              className="relative cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="h-4 w-4"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
                />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <span className="hidden text-xs font-medium text-slate-700 sm:inline">
              Welcome, {student.fullName}
            </span>

            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-label="Open profile menu"
                aria-expanded={profileMenuOpen}
                className="flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full ring-1 ring-slate-200 transition hover:ring-2 hover:ring-[#dca03a]"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={student.fullName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#111c2d] text-xs font-bold text-[#dca03a]">
                    {getInitials(student.fullName)}
                  </div>
                )}
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 z-40 mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigateToView("profile", "overview");
                    }}
                    disabled={!isEmailVerified}
                    aria-disabled={!isEmailVerified}
                    className="flex w-full cursor-pointer items-center px-4 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                  >
                    My Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigateToView("profile", "settings");
                    }}
                    className="flex w-full cursor-pointer items-center px-4 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Settings
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setLogoutConfirmOpen(true);
                    }}
                    className="flex w-full cursor-pointer items-center px-4 py-2 text-left text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="relative z-10 flex-1 overflow-y-auto scroll-smooth bg-white p-4 sm:p-7">
          {isAccountLocked && accountRequest && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-xs">
              <span>
                <strong className="font-bold">
                  {accountRequest.action === "delete"
                    ? "Deletion Request Pending"
                    : "Deactivation Request Pending"}
                </strong>{" "}
                — Submitted on{" "}
                {new Date(accountRequest.createdAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
                . New borrowing and profile editing are paused until an admin
                reviews your request.
              </span>
              <button
                type="button"
                onClick={() => navigateToView("profile", "settings")}
                className="cursor-pointer rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100"
              >
                Manage Request
              </button>
            </div>
          )}

          {toast && (
            <div
              ref={toastRef}
              role="status"
              aria-live="polite"
              className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-sm shadow-xs ${
                toast.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="ml-4 cursor-pointer text-xs font-semibold opacity-70 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}

          {isLoading && view !== "profile" ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-500">
              Loading JDJS Equipment Borrowing System...
            </div>
          ) : (
            <>
              {/* DASHBOARD VIEW */}
              {view === "dashboard" && (
                <div className="space-y-6">
                  {/* Deep Navy + Gold Hero Banner */}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-l-4 border-[#dca03a] bg-[#111c2d] px-6 py-5 text-white shadow-md">
                    <div>
                      <p className="text-[11px] font-bold tracking-[0.16em] text-[#dca03a] uppercase">
                        JDJS Equipment Borrowing System
                      </p>
                      <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                        Welcome, {student.fullName}!
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        Browse campus laboratory, studio, and room equipment and
                        manage your borrowing schedule.
                      </p>
                    </div>
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold text-emerald-300">
                      {activeMemberLabel}
                    </span>
                  </div>

                  {/* Main Gold & Navy CTA Buttons */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <button
                        type="button"
                        disabled={isAccountLocked}
                        onClick={() => navigateToView("browse")}
                        className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#dca03a] px-6 py-4 text-sm font-bold text-[#141926] shadow-md shadow-[#dca03a]/20 transition hover:bg-[#c78d28] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>Borrow Equipment</span>
                      </button>
                      <button
                        type="button"
                        disabled={isAccountLocked}
                        onClick={() => navigateToView("browse")}
                        className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#111c2d] px-6 py-4 text-sm font-bold text-[#dca03a] shadow-md transition hover:bg-[#192840] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>Reserve Equipment</span>
                      </button>
                      <button
                        type="button"
                        disabled={isAccountLocked}
                        onClick={() => navigateToView("facilities")}
                        className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#dca03a]/50 bg-[#111c2d] px-6 py-4 text-sm font-bold text-white shadow-md transition hover:bg-[#192840] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>Request Facility</span>
                      </button>
                    </div>
                    {isAccountLocked && (
                      <p className="text-xs font-semibold text-amber-200">
                        Borrowing and facility requests are disabled while your
                        account request is pending admin review.
                      </p>
                    )}
                  </div>

                  {/* Two KPI Cards */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => navigateToView("requests")}
                      className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xs transition hover:border-[#dca03a] hover:shadow-md"
                    >
                      <div>
                        <p className="text-xs font-semibold tracking-wider text-[#b57917] uppercase">
                          Currently Borrowed
                        </p>
                        <p className="mt-2 text-3xl font-bold text-slate-900">
                          {borrowedRequests.length}
                        </p>
                      </div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fef7e6] text-[#b57917]">
                        📦
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateToView("requests")}
                      className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xs transition hover:border-[#dca03a] hover:shadow-md"
                    >
                      <div>
                        <p className="text-xs font-semibold tracking-wider text-[#b57917] uppercase">
                          Pending Requests
                        </p>
                        <p className="mt-2 text-3xl font-bold text-slate-900">
                          {pendingRequests.length}
                        </p>
                      </div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#fef7e6] text-[#b57917]">
                        🕒
                      </div>
                    </button>
                  </div>

                  {/* Featured Equipment Table */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between pb-4">
                      <div>
                        <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                          Room Highlights
                        </p>
                        <h3 className="text-base font-bold text-slate-900">
                          Featured Equipment
                        </h3>
                        <p className="text-xs text-slate-500">
                          Browse available school equipment across campus
                          storage rooms.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setView("browse")}
                        className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                      >
                        View All Inventory
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-y border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                          <tr>
                            <th className="px-3 py-2.5">Category</th>
                            <th className="px-3 py-2.5">Equipment Name</th>
                            <th className="px-3 py-2.5">Brand / Model</th>
                            <th className="px-3 py-2.5 text-right">
                              Available
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {EQUIPMENT_CATEGORIES.filter(
                            (cat) => cat !== "Campus Facilities"
                          )
                            .map((cat) =>
                              equipment.find((e) => e.category === cat)
                            )
                            .filter((item): item is EquipmentItem =>
                              Boolean(item)
                            )
                            .map((item) => {
                              const isMaintenance =
                                item.condition === "Under Maintenance";
                              const isRepair =
                                item.condition === "Needs Repair";
                              const isDisabled =
                                isMaintenance ||
                                isRepair ||
                                item.availableUnits <= 0 ||
                                isAccountLocked;
                              return (
                              <tr
                                key={item.id}
                                role={isDisabled ? undefined : "button"}
                                tabIndex={isDisabled ? undefined : 0}
                                onClick={() => {
                                  if (!isDisabled) {
                                    openRequestForm("borrow-form", item);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (
                                    !isDisabled &&
                                    (e.key === "Enter" || e.key === " ")
                                  ) {
                                    e.preventDefault();
                                    openRequestForm("borrow-form", item);
                                  }
                                }}
                                className={`group transition ${
                                  isDisabled
                                    ? "cursor-not-allowed opacity-60"
                                    : "cursor-pointer hover:bg-[#fef7e6]/60"
                                }`}
                              >
                                <td className="px-3 py-3 text-xs font-semibold text-[#b57917]">
                                  {item.category}
                                </td>
                                <td className="px-3 py-3 font-semibold text-slate-900">
                                  <div className="flex items-center gap-3">
                                    <img
                                      src={getEquipmentPhotoUrl(item)}
                                      alt={item.name}
                                      className="h-11 w-14 shrink-0 rounded-lg bg-slate-50 p-0.5 object-contain ring-1 ring-slate-200 transition duration-200 group-hover:scale-110"
                                    />
                                    <span className="transition group-hover:text-[#b57917]">
                                      {item.name}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-slate-500">
                                  {item.brandModel}
                                </td>
                                <td className="px-3 py-3 text-right font-semibold">
                                  {isMaintenance ? (
                                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                      Under Maintenance
                                    </span>
                                  ) : isRepair ? (
                                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
                                      Needs Repair
                                    </span>
                                  ) : item.availableUnits <= 0 ? (
                                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                                      0 available
                                    </span>
                                  ) : (
                                    <span className="text-emerald-600">
                                      {item.availableUnits}
                                    </span>
                                  )}
                                </td>
                              </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Activity Table */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between pb-4">
                      <div>
                        <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                          Activity Log
                        </p>
                        <h3 className="text-base font-bold text-slate-900">
                          My Borrow Activity
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateToView("requests")}
                        className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                      >
                        View All
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-y border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                          <tr>
                            <th className="px-3 py-2.5">Type</th>
                            <th className="px-3 py-2.5">Item</th>
                            <th className="px-3 py-2.5">Date</th>
                            <th className="px-3 py-2.5">Due Date</th>
                            <th className="px-3 py-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {requests.length === 0 ? (
                            <tr>
                              <td
                                colSpan={5}
                                className="px-3 py-6 text-center text-xs text-slate-400"
                              >
                                No borrowing activity yet.
                              </td>
                            </tr>
                          ) : (
                            requests.slice(0, 4).map((req) => {
                              const matched = equipment.find(
                                (e) => e.id === req.equipmentId
                              );
                              const parsedNumericId = parseEquipmentNumericId(
                                req.equipmentId,
                                matched?.numericId
                              );
                              const statusBadge =
                                req.status === "Approved"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : req.status === "Returned"
                                  ? "bg-sky-50 text-sky-700"
                                  : req.status === "Declined"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-[#fef7e6] text-[#b57917]";
                              return (
                                <tr key={req.id}>
                                  <td className="px-3 py-3 font-semibold text-[#b57917]">
                                    {req.type}
                                  </td>
                                  <td className="px-3 py-3 font-semibold text-slate-800">
                                    <div className="flex items-center gap-3">
                                      <img
                                        src={getEquipmentPhotoUrl({
                                          numericId: parsedNumericId,
                                          name: req.equipmentName,
                                          category: req.category,
                                          imageUrl: matched?.imageUrl,
                                        })}
                                        alt={req.equipmentName}
                                        className="h-11 w-14 shrink-0 rounded-lg bg-slate-50 p-0.5 object-contain ring-1 ring-slate-200"
                                      />
                                      <span>{req.equipmentName}</span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-3 text-slate-500">
                                    {req.startDate}
                                  </td>
                                  <td className="px-3 py-3 text-slate-500">
                                    {req.dueDate}
                                  </td>
                                  <td className="px-3 py-3">
                                    <span
                                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusBadge}`}
                                    >
                                      {req.status}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* BROWSE EQUIPMENT VIEW */}
              {view === "browse" && (
                <div className="space-y-5">
                  <div className="space-y-3">
                    <h2 className="text-2xl font-bold text-slate-900">
                      Equipment Collection
                    </h2>
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search equipment..."
                      className="w-full rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm text-slate-800 shadow-sm placeholder:text-slate-400 focus:border-[#dca03a] focus:outline-none focus:ring-2 focus:ring-[#dca03a]/30"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
                    {/* Left Category Sidebar */}
                    <div className="max-h-[calc(100vh-11rem)] overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-3 shadow-xs lg:sticky lg:top-0 lg:col-span-1 lg:self-start">
                      <p className="px-3 py-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                        Equipment Categories
                      </p>
                      <div className="mt-1 space-y-1">
                        {[
                          {
                            name: "All Equipment",
                            value: "All",
                            count: searchMatchedItems.length,
                          },
                          ...categories.map((c) => ({
                            name: c.name,
                            value: c.name,
                            count: searchMatchedItems.filter(
                              (item) => item.category === c.name
                            ).length,
                          })),
                        ].map((cat) => {
                          const isSelected = activeCategory === cat.value;
                          return (
                            <button
                              key={cat.value}
                              type="button"
                              onClick={() => setSelectedCategory(cat.value)}
                              className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition ${
                                isSelected
                                  ? "bg-[#fef7e6] text-[#b57917]"
                                  : cat.count === 0 && searchQuery.trim()
                                  ? "text-slate-400 hover:bg-slate-50"
                                  : "text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              <span>{cat.name}</span>
                              <span
                                className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                                  isSelected
                                    ? "bg-[#dca03a] text-[#141926]"
                                    : "bg-slate-100 text-slate-500"
                                }`}
                              >
                                {cat.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right Equipment Grid */}
                    <div className="space-y-4 lg:col-span-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-lg font-bold text-slate-900">
                          {activeCategory === "All"
                            ? "All Equipment"
                            : activeCategory}
                        </h3>
                        <p className="text-xs font-medium text-slate-500">
                          {browseItems.length} item(s)
                          {searchQuery.trim() && (
                            <>
                              {" "}
                              for &ldquo;{searchQuery.trim()}&rdquo;
                              <button
                                type="button"
                                onClick={() => setSearchQuery("")}
                                className="ml-2 cursor-pointer font-semibold text-[#b57917] hover:underline"
                              >
                                Clear
                              </button>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {browseItems.length === 0 && (
                          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400 md:col-span-2">
                            No equipment in this category matches your search.
                          </div>
                        )}
                        {browseItems.map((item) => {
                          const isMaintenance =
                            item.condition === "Under Maintenance";
                          const isRepair = item.condition === "Needs Repair";
                          const isItemDisabled =
                            isMaintenance ||
                            isRepair ||
                            item.availableUnits <= 0 ||
                            isAccountLocked;
                          return (
                          <div
                            key={item.id}
                            className={`flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs ${
                              isMaintenance || isRepair ? "opacity-75" : ""
                            }`}
                          >
                            <div>
                              <div className="relative flex h-56 w-full items-center justify-center overflow-hidden border-b border-slate-100 bg-slate-50/90 p-3">
                                <img
                                  src={getEquipmentPhotoUrl(item)}
                                  alt={item.name}
                                  className="max-h-full max-w-full rounded-lg object-contain transition duration-200 hover:scale-[1.03]"
                                />
                                <span
                                  className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-xs ${
                                    isMaintenance
                                      ? "bg-amber-100/95 text-amber-900"
                                      : isRepair
                                      ? "bg-rose-100/95 text-rose-800"
                                      : item.availableUnits <= 0
                                      ? "bg-rose-100/95 text-rose-800"
                                      : "bg-emerald-100/95 text-emerald-800"
                                  }`}
                                >
                                  {isMaintenance
                                    ? "Under Maintenance"
                                    : isRepair
                                    ? "Needs Repair"
                                    : `${item.availableUnits} available`}
                                </span>
                              </div>
                              <div className="p-5 pb-0">
                                <span className="text-xs font-semibold text-[#b57917]">
                                  {item.category}
                                </span>
                                <h4 className="mt-1">
                                  <button
                                    type="button"
                                    disabled={isItemDisabled}
                                    onClick={() =>
                                      openRequestForm("borrow-form", item)
                                    }
                                    className="cursor-pointer text-left text-base font-bold text-slate-900 transition hover:text-[#b57917] hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
                                  >
                                    {item.name}
                                  </button>
                                </h4>
                                <p className="text-xs text-slate-500">
                                  {item.brandModel}
                                </p>
                                <p className="mt-1 text-xs text-slate-400">
                                  {item.storageLocation}
                                </p>
                              </div>
                            </div>

                            <div className="mt-4 space-y-2 p-5 pt-0">
                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  disabled={isItemDisabled}
                                  onClick={() =>
                                    openRequestForm("borrow-form", item)
                                  }
                                  className="cursor-pointer rounded-xl bg-[#dca03a] px-3 py-2 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isMaintenance
                                    ? "Maintenance"
                                    : isRepair
                                    ? "Needs Repair"
                                    : "Borrow"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isItemDisabled}
                                  onClick={() =>
                                    openRequestForm("reserve-form", item)
                                  }
                                  className="cursor-pointer rounded-xl border border-[#dca03a]/55 bg-white px-3 py-2 text-xs font-semibold text-[#b57917] transition hover:bg-[#fef7e6] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isMaintenance || isRepair
                                    ? "Unavailable"
                                    : "Reserve"}
                                </button>
                              </div>
                              {isAccountLocked && (
                                <p className="text-[11px] font-medium text-amber-700">
                                  Borrowing paused while account request is
                                  pending.
                                </p>
                              )}
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* CAMPUS FACILITIES VIEW */}
              {view === "facilities" && (
                <div className="space-y-5">
                  <div className="space-y-3">
                    <div>
                      <h2 className="text-2xl font-bold text-slate-900">
                        Campus Facilities &amp; Venues
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Request university spaces and venues for events,
                        activities, and rehearsals.
                      </p>
                    </div>
                    <input
                      type="search"
                      value={facilitySearch}
                      onChange={(e) => setFacilitySearch(e.target.value)}
                      placeholder="Search campus field, audio visual room, function hall, dining hall, dance room, or gymnasium..."
                      className="w-full rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-sm text-slate-800 shadow-sm placeholder:text-slate-400 focus:border-[#dca03a] focus:outline-none focus:ring-2 focus:ring-[#dca03a]/30"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {filteredFacilities.length === 0 && (
                      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400 md:col-span-2 lg:col-span-3">
                        No campus facilities match your search.
                      </div>
                    )}
                    {filteredFacilities.map((facility) => {
                      const activeRes = facilityReservations[facility.id];
                      const isMaintenance =
                        facility.condition === "Under Maintenance";
                      const isRepair = facility.condition === "Needs Repair";
                      const isManuallyUnavailable =
                        !activeRes && facility.availableUnits <= 0;
                      const isFacilityBlocked =
                        isMaintenance ||
                        isRepair ||
                        isManuallyUnavailable ||
                        isAccountLocked;
                      return (
                        <div
                          key={facility.id}
                          className={`flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs ${
                            isMaintenance || isRepair ? "opacity-75" : ""
                          }`}
                        >
                          <div>
                            <div className="relative flex h-52 w-full items-center justify-center overflow-hidden border-b border-slate-100 bg-slate-50/90 p-2.5">
                              <img
                                src={getEquipmentPhotoUrl(facility)}
                                alt={facility.name}
                                className="max-h-full max-w-full rounded-xl object-contain transition duration-200 hover:scale-[1.02]"
                              />
                              <span
                                className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[11px] font-semibold shadow-xs ${
                                  isMaintenance
                                    ? "bg-amber-100/95 text-amber-900"
                                    : isRepair
                                    ? "bg-rose-100/95 text-rose-800"
                                    : activeRes
                                    ? "bg-amber-100/95 text-amber-900"
                                    : facility.availableUnits <= 0
                                    ? "bg-rose-100/95 text-rose-800"
                                    : "bg-emerald-100/95 text-emerald-800"
                                }`}
                              >
                                {isMaintenance
                                  ? "Under Maintenance"
                                  : isRepair
                                  ? "Needs Repair"
                                  : activeRes
                                  ? `Reserved until ${activeRes.dueDate}`
                                  : facility.availableUnits <= 0
                                  ? "Unavailable"
                                  : "Available"}
                              </span>
                            </div>
                            <div className="p-5 pb-0">
                              <span className="text-xs font-semibold text-[#b57917]">
                                {facility.category}
                              </span>
                              <h4 className="mt-1">
                                <button
                                  type="button"
                                  disabled={isFacilityBlocked}
                                  onClick={() =>
                                    openRequestForm("facility-form", facility)
                                  }
                                  className="cursor-pointer text-left text-base font-bold text-slate-900 transition hover:text-[#b57917] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {facility.name}
                                </button>
                              </h4>
                              <p className="text-xs text-slate-500">
                                {facility.brandModel}
                              </p>
                              <p className="mt-1 text-xs text-slate-400">
                                {facility.storageLocation}
                              </p>
                              {activeRes && (
                                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                                  Reserved from{" "}
                                  <span className="font-bold">
                                    {activeRes.startDate}
                                  </span>{" "}
                                  until{" "}
                                  <span className="font-bold">
                                    {activeRes.dueDate}
                                  </span>
                                  {activeRes.dueTime
                                    ? ` (${formatTime12h(activeRes.dueTime)})`
                                    : ""}
                                  .
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 flex flex-col gap-2 p-5 pt-0">
                            <button
                              type="button"
                              onClick={() => setCalendarFacility(facility)}
                              className="w-full cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#dca03a] hover:bg-[#fef7e6]/60 hover:text-[#111c2d]"
                            >
                              📅 View Availability Calendar
                            </button>
                            <button
                              type="button"
                              disabled={isFacilityBlocked}
                              onClick={() =>
                                openRequestForm("facility-form", facility)
                              }
                              className="w-full cursor-pointer rounded-xl bg-[#dca03a] px-4 py-2.5 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                            >
                              {isAccountLocked
                                ? "Paused (Account Request Pending)"
                                : isMaintenance
                                ? "Under Maintenance"
                                : isRepair
                                ? "Needs Repair"
                                : isManuallyUnavailable
                                ? "Unavailable"
                                : activeRes
                                ? "Request Other Dates"
                                : "Request"}
                            </button>
                            {isAccountLocked && (
                              <p className="text-[11px] font-medium text-amber-700">
                                New facility requests are paused until your
                                account request is reviewed.
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {calendarFacility &&
                    (() => {
                      const liveFacility =
                        equipment.find((e) => e.id === calendarFacility.id) ??
                        calendarFacility;
                      const liveActiveRes =
                        facilityReservations[liveFacility.id];
                      return (
                        <FacilityCalendarModal
                          facility={liveFacility}
                          bookings={facilityBookings[liveFacility.id] ?? []}
                          isFacilityDisabled={
                            liveFacility.condition === "Under Maintenance" ||
                            liveFacility.condition === "Needs Repair" ||
                            (!liveActiveRes &&
                              liveFacility.availableUnits <= 0) ||
                            isAccountLocked
                          }
                          onClose={() => setCalendarFacility(null)}
                          onRequestFacility={(facility, selectedDate) =>
                            openRequestForm(
                              "facility-form",
                              facility,
                              selectedDate
                            )
                          }
                        />
                      );
                    })()}
                </div>
              )}

              {/* BORROW / RESERVE / FACILITY FORM VIEW */}
              {(view === "borrow-form" ||
                view === "reserve-form" ||
                view === "facility-form") && (
                <div className="mx-auto max-w-2xl space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#dca03a] text-sm font-bold text-[#141926]">
                      {view === "borrow-form"
                        ? "B"
                        : view === "reserve-form"
                        ? "R"
                        : "F"}
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-slate-900">
                        {view === "borrow-form"
                          ? "Borrow Equipment"
                          : view === "reserve-form"
                          ? "Reserve Equipment"
                          : "Request Facility"}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {view === "facility-form"
                          ? "Review the selected venue, attach your request letter, and set your schedule."
                          : "Review your selected school equipment, set your schedule, and attach your request letter."}
                      </p>
                    </div>
                  </div>

                  {!selectedFormItem ? (
                    <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
                      <p className="text-sm font-semibold text-slate-800">
                        This item or facility is no longer available in the inventory.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          navigateToView(
                            view === "facility-form" ? "facilities" : "browse"
                          )
                        }
                        className="cursor-pointer rounded-xl bg-[#dca03a] px-5 py-2.5 text-xs font-bold text-[#141926] hover:bg-[#c78d28]"
                      >
                        Back to{" "}
                        {view === "facility-form"
                          ? "Campus Facilities"
                          : "Browse Equipment"}
                      </button>
                    </div>
                  ) : (
                  <form
                    onSubmit={handleSubmitRequest}
                    className="space-y-4 rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-xl backdrop-blur-md"
                  >
                    {(() => {
                      const isFacilityForm =
                        selectedFormItem.category === "Campus Facilities";
                      const activeRes =
                        facilityReservations[selectedFormItem.id];
                      return (
                        <>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                                {isFacilityForm
                                  ? "Facility Category"
                                  : "Equipment Category"}
                              </span>
                              <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700">
                                {selectedFormItem.category || formCategory}
                              </div>
                            </div>
                            <div>
                              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                                {isFacilityForm
                                  ? "Selected Facility"
                                  : "Equipment Item"}
                              </span>
                              <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700">
                                {isFacilityForm
                                  ? `${selectedFormItem.name} — ${
                                      activeRes
                                        ? "Select open dates"
                                        : "Available"
                                    }`
                                  : `${selectedFormItem.name} — ${selectedFormItem.availableUnits} available`}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#dca03a]/30 bg-[#fef7e6]/50 px-4 py-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={getEquipmentPhotoUrl(selectedFormItem)}
                                alt={selectedFormItem.name}
                                className="h-14 w-18 shrink-0 rounded-lg bg-white p-1 object-contain ring-1 ring-slate-200"
                              />
                              <div>
                                <p className="text-sm font-bold text-slate-900">
                                  {selectedFormItem.name}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {selectedFormItem.brandModel} ·{" "}
                                  {selectedFormItem.storageLocation}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                                isFacilityForm && activeRes
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-700"
                              }`}
                            >
                              {isFacilityForm
                                ? activeRes
                                  ? "Other dates open"
                                  : "Available"
                                : `${selectedFormItem.availableUnits} available`}
                            </span>
                          </div>
                        </>
                      );
                    })()}

                    {view === "facility-form" &&
                      selectedFormItem &&
                      (facilityBookings[selectedFormItem.id]?.length ?? 0) >
                        0 && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
                          <p className="font-bold">
                            Unavailable / Booked Dates for{" "}
                            {selectedFormItem.name}:
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {facilityBookings[selectedFormItem.id].map((b) => (
                              <span
                                key={b.id}
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  b.status === "Approved"
                                    ? "bg-rose-100 text-rose-800"
                                    : "bg-amber-100 text-amber-900"
                                }`}
                              >
                                {b.startDate === b.dueDate
                                  ? b.startDate
                                  : `${b.startDate} → ${b.dueDate}`}{" "}
                                ({b.status === "Approved" ? "Borrowed" : "Reserved"})
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                    <div className="space-y-4">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="start-date"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            {view === "facility-form"
                              ? "Start Date *"
                              : view === "borrow-form"
                              ? "Borrow Date *"
                              : "Pickup Date *"}
                          </label>
                          <input
                            id="start-date"
                            type="date"
                            required
                            min={getTodayIsoLocal()}
                            value={borrowDate}
                            onChange={(e) => {
                              const nextStart = e.target.value;
                              const today = getTodayIsoLocal();
                              if (nextStart && nextStart < today) {
                                const fallback = getDefaultScheduleForDate(today);
                                setBorrowDate(fallback.startDate);
                                setPickupTime(fallback.pickupTime);
                                if (!dueDate || dueDate <= today) {
                                  setDueDate(fallback.dueDate);
                                  setDueTime(fallback.dueTime);
                                }
                                setRequestErrors((prev) => ({
                                  ...prev,
                                  startDate: "Past dates cannot be selected.",
                                }));
                                return;
                              }
                              setBorrowDate(nextStart);
                              let effectiveDueDate = dueDate;
                              if (dueDate && nextStart && dueDate < nextStart) {
                                effectiveDueDate = nextStart;
                                setDueDate(nextStart);
                              }
                              if (nextStart === today) {
                                const nowMins =
                                  parseHmToMinutes(getCurrentTimeHm()) ?? 0;
                                const curPickupMins =
                                  parseHmToMinutes(pickupTime) ?? 0;
                                if (curPickupMins < nowMins) {
                                  const refreshed =
                                    getDefaultScheduleForDate(today);
                                  setPickupTime(refreshed.pickupTime);
                                  if (effectiveDueDate === today) {
                                    setDueDate(refreshed.dueDate);
                                    setDueTime(refreshed.dueTime);
                                  }
                                }
                              }
                              setRequestErrors((prev) => ({
                                ...prev,
                                startDate: "",
                                dueDate: "",
                                pickupTime: "",
                                dueTime: "",
                              }));
                              requestKeyRef.current = null;
                            }}
                            aria-invalid={Boolean(requestErrors.startDate)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                              requestErrors.startDate
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {requestErrors.startDate && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {requestErrors.startDate}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="pickup-time"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            {view === "facility-form"
                              ? "Start Time *"
                              : view === "borrow-form"
                              ? "Borrow Time *"
                              : "Pickup Time *"}
                          </label>
                          <input
                            id="pickup-time"
                            type="time"
                            required
                            min={
                              borrowDate === getTodayIsoLocal()
                                ? getCurrentTimeHm()
                                : undefined
                            }
                            value={pickupTime}
                            onChange={(e) => {
                              const nextPickup = e.target.value;
                              setPickupTime(nextPickup);
                              requestKeyRef.current = null;

                              const today = getTodayIsoLocal();
                              const nowMins =
                                parseHmToMinutes(getCurrentTimeHm()) ?? 0;
                              const nextStartMins =
                                parseHmToMinutes(nextPickup);
                              const curDueMins = parseHmToMinutes(dueTime);

                              let startErr = "";
                              if (
                                borrowDate === today &&
                                nextStartMins !== null &&
                                nextStartMins < nowMins
                              ) {
                                startErr =
                                  view === "facility-form"
                                    ? "Start time cannot be in the past."
                                    : "Borrow / pickup time cannot be in the past.";
                              }

                              if (
                                dueDate === borrowDate &&
                                nextStartMins !== null &&
                                (curDueMins === null ||
                                  curDueMins <= nextStartMins)
                              ) {
                                if (nextStartMins >= 23 * 60 + 59) {
                                  setDueDate(addDaysToIso(borrowDate, 1));
                                  setDueTime("09:00");
                                } else {
                                  setDueTime(
                                    minutesToHm(
                                      Math.min(
                                        nextStartMins + 60,
                                        23 * 60 + 59
                                      )
                                    )
                                  );
                                }
                              }

                              setRequestErrors((prev) => ({
                                ...prev,
                                pickupTime: startErr,
                                dueTime: "",
                              }));
                            }}
                            aria-invalid={Boolean(requestErrors.pickupTime)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                              requestErrors.pickupTime
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {requestErrors.pickupTime && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {requestErrors.pickupTime}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="due-date"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            {view === "facility-form"
                              ? "End Date *"
                              : "Return / Due Date *"}
                          </label>
                          <input
                            id="due-date"
                            type="date"
                            required
                            min={borrowDate || getTodayIsoLocal()}
                            value={dueDate}
                            onChange={(e) => {
                              const nextDueDate = e.target.value;
                              const minDate = borrowDate || getTodayIsoLocal();
                              if (nextDueDate && nextDueDate < minDate) {
                                setDueDate(minDate);
                                setRequestErrors((prev) => ({
                                  ...prev,
                                  dueDate:
                                    view === "facility-form"
                                      ? "End date cannot be earlier than the start date."
                                      : "Return / due date cannot be earlier than the borrow / pickup date.",
                                }));
                                return;
                              }
                              setDueDate(nextDueDate);
                              const startMins = parseHmToMinutes(pickupTime);
                              const endMins = parseHmToMinutes(dueTime);
                              if (
                                nextDueDate === borrowDate &&
                                startMins !== null &&
                                (endMins === null || endMins <= startMins)
                              ) {
                                if (startMins >= 23 * 60 + 59) {
                                  setDueDate(addDaysToIso(borrowDate, 1));
                                  setDueTime("09:00");
                                } else {
                                  setDueTime(
                                    minutesToHm(
                                      Math.min(startMins + 60, 23 * 60 + 59)
                                    )
                                  );
                                }
                              }
                              setRequestErrors((prev) => ({
                                ...prev,
                                dueDate: "",
                                dueTime: "",
                              }));
                              requestKeyRef.current = null;
                            }}
                            aria-invalid={Boolean(requestErrors.dueDate)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                              requestErrors.dueDate
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {requestErrors.dueDate && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {requestErrors.dueDate}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="due-time"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            {view === "facility-form"
                              ? "End Time *"
                              : "Return / Due Time *"}
                          </label>
                          <input
                            id="due-time"
                            type="time"
                            required
                            min={
                              dueDate === borrowDate &&
                              parseHmToMinutes(pickupTime) !== null
                                ? minutesToHm(
                                    Math.min(
                                      (parseHmToMinutes(pickupTime) ?? 0) + 1,
                                      23 * 60 + 59
                                    )
                                  )
                                : dueDate === getTodayIsoLocal()
                                ? minutesToHm(
                                    Math.min(
                                      (parseHmToMinutes(getCurrentTimeHm()) ??
                                        0) + 1,
                                      23 * 60 + 59
                                    )
                                  )
                                : undefined
                            }
                            value={dueTime}
                            onChange={(e) => {
                              const nextDueTime = e.target.value;
                              setDueTime(nextDueTime);
                              requestKeyRef.current = null;

                              const today = getTodayIsoLocal();
                              const nowMins =
                                parseHmToMinutes(getCurrentTimeHm()) ?? 0;
                              const startMins = parseHmToMinutes(pickupTime);
                              const endMins = parseHmToMinutes(nextDueTime);

                              let endErr = "";
                              if (
                                dueDate === today &&
                                endMins !== null &&
                                endMins <= nowMins
                              ) {
                                endErr =
                                  view === "facility-form"
                                    ? "End time must be a present or future time, not in the past."
                                    : "Return / due time must be a present or future time, not in the past.";
                              } else if (
                                dueDate === borrowDate &&
                                startMins !== null &&
                                endMins !== null &&
                                endMins <= startMins
                              ) {
                                endErr =
                                  view === "facility-form"
                                    ? "End time must be later than the start time."
                                    : "Return / due time must be later than the borrow / pickup time.";
                              }

                              setRequestErrors((prev) => ({
                                ...prev,
                                dueTime: endErr,
                              }));
                            }}
                            aria-invalid={Boolean(requestErrors.dueTime)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                              requestErrors.dueTime
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {requestErrors.dueTime && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {requestErrors.dueTime}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="request-reason"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Purpose / Reason{" "}
                        <span className="font-normal text-slate-400">
                          (Optional — e.g. Laboratory experiment, PE practice, org event)
                        </span>
                      </label>
                      <input
                        id="request-reason"
                        type="text"
                        maxLength={200}
                        value={formReason}
                        onChange={(e) => {
                          setFormReason(e.target.value);
                          requestKeyRef.current = null;
                        }}
                        placeholder={
                          view === "facility-form"
                            ? "e.g. Student Council General Assembly"
                            : "e.g. Biology 101 Lab Session"
                        }
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#dca03a] focus:outline-none"
                      />
                    </div>

                    <div id="request-letter-section">
                      <label
                        htmlFor="letter-attachment"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Borrowing / Request Letter Attachment *{" "}
                        <span className="font-normal text-slate-400">
                          (PDF, Image, or Word up to 2 MB)
                        </span>
                      </label>
                      <input
                        id="letter-attachment"
                        ref={letterInputRef}
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,application/pdf,image/*"
                        onChange={(e) => {
                          setRequestErrors((prev) => ({ ...prev, letter: "" }));
                          handleLetterPick(e);
                        }}
                        className="hidden"
                      />
                      {letterFileName ? (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#dca03a]/50 bg-[#fef7e6]/50 px-3.5 py-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="text-base">📎</span>
                            <span className="truncate text-xs font-semibold text-slate-800">
                              {letterFileName}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() => letterInputRef.current?.click()}
                              className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLetterFileName("");
                                setLetterFileUrl("");
                                if (letterInputRef.current) {
                                  letterInputRef.current.value = "";
                                }
                                requestKeyRef.current = null;
                              }}
                              className="cursor-pointer text-xs font-semibold text-rose-600 hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => letterInputRef.current?.click()}
                          className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-xs font-semibold transition ${
                            requestErrors.letter
                              ? "border-rose-500 bg-rose-50/70 text-rose-700 ring-2 ring-rose-500/20"
                              : "border-slate-300 bg-slate-50/70 text-slate-600 hover:border-[#dca03a] hover:bg-[#fef7e6]/40 hover:text-[#b57917]"
                          }`}
                        >
                          <span>📎</span>
                          <span>Attach Request Letter (PDF, JPG, PNG, DOC)</span>
                        </button>
                      )}
                      {requestErrors.letter && (
                        <p className="mt-1 text-xs font-medium text-rose-600">
                          {requestErrors.letter}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2 pt-2">
                      {toast?.type === "error" && (
                        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
                          {toast.text}
                        </p>
                      )}
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            viewHistory.length > 0
                              ? navigateBack()
                              : navigateToView("dashboard")
                          }
                          className="cursor-pointer rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingRequest || isAccountLocked}
                          className="flex-1 cursor-pointer rounded-xl bg-[#dca03a] px-5 py-2.5 text-sm font-bold text-[#141926] shadow-sm transition hover:bg-[#c78d28] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSubmittingRequest
                            ? "Submitting..."
                            : view === "borrow-form"
                            ? "Send Borrow Request"
                            : view === "facility-form"
                            ? "Submit Facility Request"
                            : "Reserve Equipment"}
                        </button>
                      </div>
                    </div>
                  </form>
                  )}
                </div>
              )}

              {/* MY REQUESTS VIEW */}
              {view === "requests" && (
                <div className="space-y-6">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                      Request Tracker
                    </p>
                    <h2 className="text-2xl font-bold text-slate-900">
                      My Requests
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Track pending, declined, and currently active equipment
                      and facility requests in one place.
                    </p>
                  </div>

                  {(() => {
                    const renderRequestRow = (req: EquipmentRequestItem) => {
                      const matchedItem = equipment.find(
                        (e) => e.id === req.equipmentId
                      );
                      const parsedNumericId = parseEquipmentNumericId(
                        req.equipmentId,
                        matchedItem?.numericId
                      );
                      const statusPill =
                        req.status === "Declined"
                          ? {
                              label: "Declined",
                              classes: "bg-rose-50 text-rose-700",
                            }
                          : req.status === "Approved"
                          ? {
                              label:
                                req.category === "Campus Facilities"
                                  ? "Approved · Facility Booked"
                                  : "Approved · Currently Borrowed",
                              classes: "bg-emerald-50 text-emerald-700",
                            }
                          : {
                              label:
                                req.type === "Reserve"
                                  ? "Pending reservation request"
                                  : req.type === "Request"
                                  ? "Pending facility request"
                                  : "Pending request for borrowing",
                              classes: "bg-[#fef7e6] text-[#b57917]",
                            };

                      return (
                        <div
                          key={req.id}
                          id={`request-row-${req.id}`}
                          className={`p-6 transition sm:p-7 ${
                            highlightedRequestId === req.id
                              ? "bg-[#fef7e6]/60 ring-2 ring-inset ring-[#dca03a]"
                              : ""
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-3.5">
                              <img
                                src={getEquipmentPhotoUrl({
                                  numericId: parsedNumericId,
                                  name: req.equipmentName,
                                  category: req.category,
                                  imageUrl: matchedItem?.imageUrl,
                                })}
                                alt={req.equipmentName}
                                className="h-16 w-20 shrink-0 rounded-xl bg-slate-50 p-1 object-contain ring-1 ring-slate-200"
                              />
                              <div>
                                <h4 className="text-base font-bold text-slate-900">
                                  {req.equipmentName}
                                </h4>
                                <p className="mt-0.5 text-sm text-slate-500">
                                  {req.category} · {req.storageLocation}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${statusPill.classes}`}
                            >
                              {statusPill.label}
                            </span>
                          </div>

                          {(() => {
                            const scheduleLabels = getRequestScheduleLabels(
                              req.type,
                              req.category
                            );
                            return (
                              <>
                                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  <div className="rounded-xl bg-slate-50 px-4 py-3">
                                    <p className="text-xs text-slate-400">
                                      {scheduleLabels.startLabel}
                                    </p>
                                    <p className="mt-0.5 text-sm font-bold text-slate-800">
                                      {req.startDate}
                                      {req.pickupTime
                                        ? ` at ${formatTime12h(req.pickupTime)}`
                                        : ""}
                                    </p>
                                  </div>
                                  <div className="rounded-xl bg-slate-50 px-4 py-3">
                                    <p className="text-xs text-slate-400">
                                      {scheduleLabels.endLabel}
                                    </p>
                                    <p className="mt-0.5 text-sm font-bold text-slate-800">
                                      {req.dueDate}
                                      {req.dueTime
                                        ? ` at ${formatTime12h(req.dueTime)}`
                                        : ""}
                                    </p>
                                  </div>
                                </div>

                                {req.status === "Declined" && (
                                  <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3">
                                    <p className="text-xs font-semibold text-rose-700">
                                      Reason for Decline
                                    </p>
                                    <p className="mt-0.5 text-sm font-medium text-rose-900">
                                      {req.declineReason ||
                                        "No reason was provided by the administrator."}
                                    </p>
                                  </div>
                                )}

                                {req.reason && (
                                  <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3">
                                    <p className="text-xs text-slate-400">
                                      {scheduleLabels.reasonLabel}
                                    </p>
                                    <p className="mt-0.5 text-sm font-medium text-slate-700">
                                      {req.reason}
                                    </p>
                                  </div>
                                )}
                              </>
                            );
                          })()}

                          {req.letterFileName && (
                            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#fef7e6]/60 px-4 py-2.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="text-sm">📎</span>
                                <span className="truncate text-xs font-semibold text-slate-700">
                                  Submitted Letter: {req.letterFileName}
                                </span>
                              </div>
                              {req.letterFileUrl && (
                                <div className="flex shrink-0 items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const isPdfOrig = Boolean(
                                        req.letterFileUrl?.startsWith(
                                          "data:application/pdf"
                                        ) ||
                                          req.letterFileName
                                            ?.toLowerCase()
                                            .endsWith(".pdf")
                                      );
                                      const signedIsPdf = Boolean(
                                        req.signedLetterFileUrl?.startsWith(
                                          "data:application/pdf"
                                        )
                                      );
                                      setDocPreview({
                                        title:
                                          req.signedLetterFileUrl ||
                                          req.adminSignatureUrl
                                            ? `Signed Letter · ${req.requestCode}`
                                            : `Submitted Letter · ${req.requestCode}`,
                                        url: isPdfOrig
                                          ? signedIsPdf
                                            ? req.signedLetterFileUrl!
                                            : req.letterFileUrl!
                                          : req.signedLetterFileUrl ||
                                            req.letterFileUrl!,
                                        fileName: isPdfOrig
                                          ? signedIsPdf
                                            ? req.signedLetterFileName ||
                                              req.letterFileName!
                                            : req.letterFileName!
                                          : req.signedLetterFileName ||
                                            req.letterFileName!,
                                        signatureUrl: signedIsPdf
                                          ? undefined
                                          : req.adminSignatureUrl ||
                                            (isPdfOrig
                                              ? req.signedLetterFileUrl
                                              : undefined),
                                      });
                                    }}
                                    className="cursor-pointer text-xs font-bold text-[#111c2d] hover:underline"
                                  >
                                    View
                                  </button>
                                  <a
                                    href={
                                      req.signedLetterFileUrl ||
                                      req.letterFileUrl
                                    }
                                    download={
                                      req.signedLetterFileName ||
                                      req.letterFileName
                                    }
                                    className="text-xs font-bold text-[#b57917] hover:underline"
                                  >
                                    Download
                                  </a>
                                </div>
                              )}
                            </div>
                          )}

                          {req.status === "Approved" &&
                            ((req.signedLetterFileName &&
                              req.signedLetterFileUrl) ||
                              (req.adminSignatureUrl && req.letterFileUrl)) && (
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-2.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="text-sm">✍️</span>
                                <span className="truncate text-xs font-bold text-emerald-900">
                                  Signed &amp; Approved Letter:{" "}
                                  {req.signedLetterFileName || req.letterFileName}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const isPdfOrig = Boolean(
                                      req.letterFileUrl?.startsWith(
                                        "data:application/pdf"
                                      ) ||
                                        req.letterFileName
                                          ?.toLowerCase()
                                          .endsWith(".pdf")
                                    );
                                    const signedIsPdf = Boolean(
                                      req.signedLetterFileUrl?.startsWith(
                                        "data:application/pdf"
                                      )
                                    );
                                    setDocPreview({
                                      title: `Signed Letter · ${req.requestCode}`,
                                      url: isPdfOrig
                                        ? signedIsPdf
                                          ? req.signedLetterFileUrl!
                                          : req.letterFileUrl!
                                        : req.signedLetterFileUrl ||
                                          req.letterFileUrl!,
                                      fileName: isPdfOrig
                                        ? signedIsPdf
                                          ? req.signedLetterFileName ||
                                            req.letterFileName ||
                                            "signed-letter.pdf"
                                          : req.letterFileName ||
                                            "signed-letter.pdf"
                                        : req.signedLetterFileName ||
                                          req.letterFileName ||
                                          "signed-letter",
                                      signatureUrl: signedIsPdf
                                        ? undefined
                                        : req.adminSignatureUrl ||
                                          (isPdfOrig
                                            ? req.signedLetterFileUrl
                                            : undefined),
                                    });
                                  }}
                                  className="cursor-pointer text-xs font-bold text-emerald-800 hover:underline"
                                >
                                  View Signed Letter
                                </button>
                                <a
                                  href={
                                    req.signedLetterFileUrl ||
                                    req.letterFileUrl!
                                  }
                                  download={
                                    req.signedLetterFileName ||
                                    req.letterFileName ||
                                    "signed-letter"
                                  }
                                  className="text-xs font-bold text-emerald-700 hover:underline"
                                >
                                  Download
                                </a>
                              </div>
                            </div>
                          )}

                          {req.status === "Pending" && (
                            <div className="mt-4 flex justify-end">
                              <button
                                type="button"
                                disabled={cancellingId === req.id}
                                onClick={() => handleCancelRequest(req)}
                                className="cursor-pointer text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50"
                              >
                                {cancellingId === req.id
                                  ? "Cancelling..."
                                  : "Cancel Request"}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    };

                    const sections = [
                      {
                        key: "pending",
                        title: "Pending for Approval",
                        items: pendingRequests,
                        countClass: "text-[#b57917]",
                        emptyText: "No requests pending for approval.",
                      },
                      {
                        key: "declined",
                        title: "Declined",
                        items: declinedRequests,
                        countClass: "text-rose-600",
                        emptyText: "No declined requests.",
                      },
                      {
                        key: "borrowed",
                        title: "Currently Borrowed / Booked",
                        items: borrowedRequests,
                        countClass: "text-emerald-600",
                        emptyText:
                          "No currently borrowed equipment or booked facilities.",
                      },
                    ];

                    return sections.map((section) => (
                      <div key={section.key} className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-slate-900">
                            {section.title}
                          </h3>
                          <span
                            className={`text-xs font-bold ${section.countClass}`}
                          >
                            {section.items.length}
                          </span>
                        </div>

                        {section.items.length === 0 ? (
                          <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-xs text-slate-400">
                            {section.emptyText}
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-sm">
                            {section.items.map(renderRequestRow)}
                          </div>
                        )}
                      </div>
                    ));
                  })()}
                </div>
              )}

              {/* MY BORROW VIEW */}
              {view === "borrowed" && (
                <div className="mx-auto max-w-4xl space-y-6">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                      Active Loans
                    </p>
                    <h2 className="text-2xl font-bold text-slate-900">
                      My Borrow
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      View all equipment and campus facilities you are currently
                      borrowing.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Currently Borrowed Items &amp; Facilities
                      </h3>
                      <span className="text-xs font-bold text-emerald-600">
                        {borrowedRequests.length}
                      </span>
                    </div>

                    {borrowedRequests.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-xs text-slate-400">
                        No currently borrowed equipment or facilities.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-sm">
                        {borrowedRequests.map((req) => {
                          const matchedItem = equipment.find(
                            (e) => e.id === req.equipmentId
                          );
                          const parsedNumericId = parseEquipmentNumericId(
                            req.equipmentId,
                            matchedItem?.numericId
                          );
                          return (
                            <div key={req.id} className="p-6 sm:p-7">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex items-start gap-3.5">
                                  <img
                                    src={getEquipmentPhotoUrl({
                                      numericId: parsedNumericId,
                                      name: req.equipmentName,
                                      category: req.category,
                                      imageUrl: matchedItem?.imageUrl,
                                    })}
                                    alt={req.equipmentName}
                                    className="h-14 w-20 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                                  />
                                  <div>
                                    <h4 className="text-base font-bold text-slate-900">
                                      {req.equipmentName}
                                    </h4>
                                    <p className="mt-0.5 text-sm text-slate-500">
                                      {req.category} · {req.storageLocation}
                                    </p>
                                  </div>
                                </div>
                                <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                                  {req.category === "Campus Facilities"
                                    ? "Approved · Facility Booked"
                                    : "Approved · Currently Borrowed"}
                                </span>
                              </div>

                              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="rounded-xl bg-slate-50 px-4 py-3">
                                  <p className="text-xs text-slate-400">
                                    {req.type === "Reserve"
                                      ? "Pickup date"
                                      : "Borrow date"}
                                  </p>
                                  <p className="mt-0.5 text-sm font-bold text-slate-800">
                                    {req.startDate}
                                    {req.pickupTime ? ` at ${req.pickupTime}` : ""}
                                  </p>
                                </div>
                                <div className="rounded-xl bg-slate-50 px-4 py-3">
                                  <p className="text-xs text-slate-400">
                                    Due date
                                  </p>
                                  <p className="mt-0.5 text-sm font-bold text-slate-800">
                                    {req.dueDate}
                                    {req.dueTime ? ` at ${req.dueTime}` : ""}
                                  </p>
                                </div>
                              </div>

                              {req.reason && (
                                <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3">
                                  <p className="text-xs text-slate-400">
                                    Reason for borrowing
                                  </p>
                                  <p className="mt-0.5 text-sm font-medium text-slate-700">
                                    {req.reason}
                                  </p>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* MY RETURNED VIEW */}
              {view === "returned" && (
                <div className="mx-auto max-w-4xl space-y-6">
                  <div>
                    <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                      Return History
                    </p>
                    <h2 className="text-2xl font-bold text-slate-900">
                      My Returned
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Review all equipment and campus facilities you have
                      returned.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Returned Items &amp; Facilities
                      </h3>
                      <span className="text-xs font-bold text-emerald-600">
                        {returnedRequests.length}
                      </span>
                    </div>

                    {returnedRequests.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center text-xs text-slate-400">
                        No returned equipment yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 shadow-sm">
                        {returnedRequests.map((req) => {
                          const matchedItem = equipment.find(
                            (e) => e.id === req.equipmentId
                          );
                          const parsedNumericId = parseEquipmentNumericId(
                            req.equipmentId,
                            matchedItem?.numericId
                          );
                          return (
                            <div key={req.id} className="p-6 sm:p-7">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex items-start gap-3.5">
                                  <img
                                    src={getEquipmentPhotoUrl({
                                      numericId: parsedNumericId,
                                      name: req.equipmentName,
                                      category: req.category,
                                      imageUrl: matchedItem?.imageUrl,
                                    })}
                                    alt={req.equipmentName}
                                    className="h-16 w-20 shrink-0 rounded-xl bg-slate-50 p-1 object-contain ring-1 ring-slate-200"
                                  />
                                  <div>
                                    <h4 className="text-base font-bold text-slate-900">
                                      {req.equipmentName}
                                    </h4>
                                    <p className="mt-0.5 text-sm text-slate-500">
                                      {req.category} · {req.storageLocation}
                                    </p>
                                  </div>
                                </div>
                                <span className="rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700">
                                  ✓ Returned
                                </span>
                              </div>

                              {(() => {
                                const scheduleLabels = getRequestScheduleLabels(
                                  req.type,
                                  req.category
                                );
                                return (
                                  <>
                                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                      <div className="rounded-xl bg-slate-50 px-4 py-3">
                                        <p className="text-xs text-slate-400">
                                          {scheduleLabels.startLabel}
                                        </p>
                                        <p className="mt-0.5 text-sm font-bold text-slate-800">
                                          {req.startDate}
                                          {req.pickupTime
                                            ? ` at ${formatTime12h(
                                                req.pickupTime
                                              )}`
                                            : ""}
                                        </p>
                                      </div>
                                      <div className="rounded-xl bg-slate-50 px-4 py-3">
                                        <p className="text-xs text-slate-400">
                                          {scheduleLabels.endLabel}
                                        </p>
                                        <p className="mt-0.5 text-sm font-bold text-slate-800">
                                          {req.dueDate}
                                          {req.dueTime
                                            ? ` at ${formatTime12h(
                                                req.dueTime
                                              )}`
                                            : ""}
                                        </p>
                                      </div>
                                    </div>

                                    {req.reason && (
                                      <div className="mt-3 rounded-xl bg-slate-50 px-4 py-3">
                                        <p className="text-xs text-slate-400">
                                          {scheduleLabels.reasonLabel}
                                        </p>
                                        <p className="mt-0.5 text-sm font-medium text-slate-700">
                                          {req.reason}
                                        </p>
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* PROFILE VIEW */}
              {view === "profile" && (
                <div className="mx-auto max-w-3xl space-y-6">
                  {isProfileComplete && profileTab === "overview" ? (
                    <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                      {/* Profile Banner & Header */}
                      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#111c2d] px-6 py-6 text-white sm:px-8">
                        <div className="flex items-center gap-4">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={student.fullName}
                              className="h-20 w-20 rounded-2xl object-cover ring-2 ring-[#dca03a]/70"
                            />
                          ) : (
                            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#dca03a] text-2xl font-bold text-[#141926]">
                              {getInitials(student.fullName)}
                            </div>
                          )}
                          <div>
                            <p className="text-[11px] font-bold tracking-[0.16em] text-[#dca03a] uppercase">
                              My Profile
                            </p>
                            <h2 className="mt-0.5 text-2xl font-bold">
                              {student.fullName}
                            </h2>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                              <span>{activeMemberLabel}</span>
                              {student.course && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#f0b84c]">
                                    {student.course}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setProfileTab("settings")}
                          className="cursor-pointer rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[#dca03a] hover:bg-[#dca03a] hover:text-[#141926]"
                        >
                          ⚙ Edit / Settings
                        </button>
                      </div>

                      {/* Profile Details Grid */}
                      <div className="space-y-6 p-6 sm:p-8">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Full Name
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.fullName}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              {student.memberRole === "Faculty"
                                ? "Faculty Department"
                                : student.memberRole === "Staff"
                                ? "Office / Department"
                                : "Course / Program"}
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.course?.trim() || "Not specified"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Member Type
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.memberRole || "Member"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              University ID
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.memberId || "Not set"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Email Address
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.email}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Contact Number
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.contactNumber || "Not set"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Sex
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.sex || "Not specified"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Birthdate
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {student.birthdate || "Not specified"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                              Age
                            </p>
                            <p className="mt-1 text-sm font-bold text-slate-900">
                              {(() => {
                                const age = calculateAgeFromIso(
                                  student.birthdate ?? ""
                                );
                                return age !== null
                                  ? `${age} ${age === 1 ? "yr" : "yrs"}`
                                  : "Not specified";
                              })()}
                            </p>
                          </div>
                        </div>

                        {/* JDJS ID Verification Summary */}
                        <div className="rounded-2xl border border-[#dca03a]/35 bg-gradient-to-br from-[#111c2d] via-[#17253b] to-[#0d1523] p-5 text-white">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-[11px] font-bold tracking-wider text-[#dca03a] uppercase">
                                JDJS University ID Verification
                              </p>
                              <p className="mt-0.5 text-xs text-slate-300">
                                {idCardUrl && student.memberRole && student.memberId
                                  ? `Verified JDJS ${student.memberRole} (${student.memberId})`
                                  : "No JDJS ID card uploaded yet."}
                              </p>
                            </div>
                            {idCardUrl && student.memberRole && student.memberId ? (
                              <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/40">
                                ✓ Verified
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setProfileTab("settings")}
                                className="cursor-pointer rounded-xl bg-[#dca03a] px-3 py-1.5 text-xs font-bold text-[#141926] hover:bg-[#c78d28]"
                              >
                                Upload ID in Settings
                              </button>
                            )}
                          </div>
                          {idCardUrl && (
                            <div className="mt-4 flex items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white/5 p-2">
                              <img
                                src={idCardUrl}
                                alt="Verified JDJS ID Card"
                                className="max-h-52 w-full rounded-lg object-contain"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {isProfileComplete && (
                        <div className="flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() =>
                              navigateToView("profile", "overview")
                            }
                            className="cursor-pointer rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
                          >
                            ← Back to My Profile
                          </button>
                        </div>
                      )}
                  {/* Mandatory Onboarding Checklist Banner for Newly Verified Accounts */}
                  {!isProfileComplete && (
                    <div className="rounded-2xl border border-[#dca03a]/50 bg-[#111c2d] p-5 text-white shadow-md">
                      <p className="text-[11px] font-bold tracking-[0.16em] text-[#dca03a] uppercase">
                        Action Required · Complete Your Profile
                      </p>
                      <h2 className="mt-1 text-lg font-bold">
                        Finish setting up your member profile to start borrowing
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        Please complete the required verification details below
                        and click <strong>Save Changes</strong>:
                      </p>
                      <ul className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                        <li
                          className={`rounded-xl border px-3 py-2 font-medium ${
                            avatarUrl
                              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                              : "border-white/15 bg-white/5 text-slate-200"
                          }`}
                        >
                          {avatarUrl ? "✓" : "1."} Add Profile Picture
                        </li>
                        <li
                          className={`rounded-xl border px-3 py-2 font-medium ${
                            memberRole
                              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                              : "border-white/15 bg-white/5 text-slate-200"
                          }`}
                        >
                          {memberRole ? "✓" : "2."} Choose Member Type
                        </li>
                        <li
                          className={`rounded-xl border px-3 py-2 font-medium ${
                            memberId.trim().length >= 4
                              ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                              : "border-white/15 bg-white/5 text-slate-200"
                          }`}
                        >
                          {memberId.trim().length >= 4 ? "✓" : "3."} Enter{" "}
                          {memberRole === "Student"
                            ? "Student ID"
                            : memberRole === "Faculty"
                            ? "Faculty ID"
                            : memberRole === "Staff"
                            ? "Staff ID"
                            : "Member ID"}
                        </li>
                      </ul>
                    </div>
                  )}

                  {/* Personal Information & Member Role Card */}
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8">
                    <div
                      id="profile-avatar-section"
                      className={`flex flex-wrap items-center gap-5 rounded-2xl border-b pb-6 ${
                        profileErrors.avatar
                          ? "border-rose-300 bg-rose-50/40 p-3"
                          : "border-slate-100"
                      }`}
                    >
                      {avatarUrl ? (
                        <img
                          src={avatarUrl}
                          alt={student.fullName}
                          className="h-20 w-20 rounded-2xl object-cover shadow-xs"
                        />
                      ) : (
                        <div
                          className={`flex h-20 w-20 items-center justify-center rounded-2xl bg-[#dca03a] text-2xl font-bold text-[#141926] ${
                            profileErrors.avatar ? "ring-2 ring-rose-500" : ""
                          }`}
                        >
                          {getInitials(student.fullName)}
                        </div>
                      )}
                      <div>
                        <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                          Profile Settings
                        </p>
                        <h2 className="text-xl font-bold text-slate-900">
                          {student.fullName}
                        </h2>
                        <p className="text-sm font-medium text-slate-500">
                          {activeMemberLabel}
                          {activeMemberId ? ` · ID: ${activeMemberId}` : ""}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            disabled={isAccountLocked}
                            onChange={handleAvatarPick}
                          />
                          <button
                            type="button"
                            disabled={isAccountLocked}
                            onClick={() => fileInputRef.current?.click()}
                            className="cursor-pointer rounded-xl bg-[#dca03a] px-4 py-1.5 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {avatarUrl ? "Change Photo" : "Add Profile Picture *"}
                          </button>
                          {avatarUrl && (
                            <button
                              type="button"
                              disabled={isAccountLocked}
                              onClick={() => setPendingAvatarCropSrc(avatarUrl)}
                              className="cursor-pointer rounded-xl border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Crop Photo
                            </button>
                          )}
                          {avatarUrl && (
                            <button
                              type="button"
                              disabled={isAccountLocked}
                              onClick={() => {
                                setAvatarUrl(undefined);
                                profileKeyRef.current = null;
                              }}
                              className="cursor-pointer rounded-xl border border-slate-200 px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Remove Photo
                            </button>
                          )}
                        </div>
                        {profileErrors.avatar && (
                          <p className="mt-1.5 text-xs font-medium text-rose-600">
                            {profileErrors.avatar}
                          </p>
                        )}
                      </div>
                    </div>

                    {isAccountLocked && (
                      <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                        Profile editing is locked while your account
                        deactivation or deletion request is pending admin
                        review. Cancel the request below to resume editing.
                      </div>
                    )}

                    <form
                      onSubmit={handleSaveProfile}
                      noValidate
                      className="mt-6 space-y-4"
                    >
                      <fieldset
                        disabled={isAccountLocked}
                        className={`space-y-4 border-0 p-0 ${
                          isAccountLocked
                            ? "pointer-events-none opacity-65"
                            : ""
                        }`}
                      >
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="profile-first-name"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            First Name *
                          </label>
                          <input
                            id="profile-first-name"
                            required
                            value={firstName}
                            onChange={(e) => {
                              setFirstName(
                                e.target.value.replace(/\d/g, "").toUpperCase()
                              );
                              setProfileErrors((prev) => ({
                                ...prev,
                                firstName: "",
                              }));
                              profileKeyRef.current = null;
                            }}
                            aria-invalid={Boolean(profileErrors.firstName)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                              profileErrors.firstName
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {profileErrors.firstName && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {profileErrors.firstName}
                            </p>
                          )}
                        </div>
                        <div>
                          <label
                            htmlFor="profile-last-name"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            Last Name *
                          </label>
                          <input
                            id="profile-last-name"
                            required
                            value={lastName}
                            onChange={(e) => {
                              setLastName(
                                e.target.value.replace(/\d/g, "").toUpperCase()
                              );
                              setProfileErrors((prev) => ({
                                ...prev,
                                lastName: "",
                              }));
                              profileKeyRef.current = null;
                            }}
                            aria-invalid={Boolean(profileErrors.lastName)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                              profileErrors.lastName
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {profileErrors.lastName && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {profileErrors.lastName}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            Middle Name
                          </label>
                          <input
                            value={middleName}
                            placeholder="e.g. MENDOZA"
                            onChange={(e) => {
                              setMiddleName(
                                e.target.value.replace(/\d/g, "").toUpperCase()
                              );
                              profileKeyRef.current = null;
                            }}
                            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-[#dca03a] focus:outline-none"
                          />
                        </div>
                        <CustomDropdown
                          label="Extension Name"
                          value={extension}
                          onChange={(val) => {
                            setExtension(val);
                            profileKeyRef.current = null;
                          }}
                          options={EXTENSION_OPTIONS}
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="profile-email"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            Email Address *
                          </label>
                          <input
                            id="profile-email"
                            type="email"
                            required
                            value={profileEmail}
                            onChange={(e) => {
                              setProfileEmail(e.target.value);
                              setProfileErrors((prev) => ({
                                ...prev,
                                email: "",
                              }));
                              profileKeyRef.current = null;
                            }}
                            aria-invalid={Boolean(profileErrors.email)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                              profileErrors.email
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {profileErrors.email && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {profileErrors.email}
                            </p>
                          )}
                        </div>
                        <div>
                          <label
                            htmlFor="profile-contact"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            Contact Number *
                          </label>
                          {(() => {
                            const activeCountry =
                              COUNTRY_DIAL_OPTIONS.find(
                                (c) => c.code === profileCountryCode
                              ) ?? COUNTRY_DIAL_OPTIONS[0];
                            return (
                              <div
                                className={`flex items-center overflow-hidden rounded-xl border bg-white transition ${
                                  profileErrors.contactNumber
                                    ? "border-rose-500 ring-2 ring-rose-500/25"
                                    : "border-slate-200 focus-within:border-[#dca03a]"
                                }`}
                              >
                                <select
                                  aria-label="Country code"
                                  value={profileCountryCode}
                                  onChange={(e) => {
                                    const nextCode = e.target.value;
                                    setProfileCountryCode(nextCode);
                                    const nextCountry =
                                      COUNTRY_DIAL_OPTIONS.find(
                                        (c) => c.code === nextCode
                                      ) ?? COUNTRY_DIAL_OPTIONS[0];
                                    setContactNumber((prev) =>
                                      prev.slice(0, nextCountry.maxDigits)
                                    );
                                    setProfileErrors((prev) => ({
                                      ...prev,
                                      contactNumber: "",
                                    }));
                                    profileKeyRef.current = null;
                                  }}
                                  className="h-full cursor-pointer border-r border-slate-200 bg-slate-50 py-2.5 pr-2 pl-2.5 text-xs font-semibold text-[#b57917] focus:outline-none"
                                >
                                  {COUNTRY_DIAL_OPTIONS.map((c) => (
                                    <option key={c.code} value={c.code}>
                                      {c.code} ({c.prefix})
                                    </option>
                                  ))}
                                </select>
                                <input
                                  id="profile-contact"
                                  type="tel"
                                  inputMode="numeric"
                                  required
                                  maxLength={activeCountry.maxDigits}
                                  placeholder={
                                    profileCountryCode === "PH"
                                      ? "171234567"
                                      : "Enter mobile number"
                                  }
                                  value={contactNumber}
                                  onChange={(e) => {
                                    let digits = e.target.value.replace(
                                      /\D/g,
                                      ""
                                    );
                                    if (profileCountryCode === "PH") {
                                      if (
                                        digits.startsWith("639") &&
                                        digits.length > 9
                                      ) {
                                        digits = digits.slice(3);
                                      } else if (
                                        digits.startsWith("09") &&
                                        digits.length > 9
                                      ) {
                                        digits = digits.slice(2);
                                      }
                                    }
                                    setContactNumber(
                                      digits.slice(0, activeCountry.maxDigits)
                                    );
                                    setProfileErrors((prev) => ({
                                      ...prev,
                                      contactNumber: "",
                                    }));
                                    profileKeyRef.current = null;
                                  }}
                                  aria-invalid={Boolean(
                                    profileErrors.contactNumber
                                  )}
                                  className="w-full bg-transparent px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                                />
                              </div>
                            );
                          })()}
                          {profileErrors.contactNumber && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {profileErrors.contactNumber}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <CustomDropdown
                            label="Sex *"
                            value={sex}
                            onChange={(val) => {
                              setSex(val);
                              profileKeyRef.current = null;
                            }}
                            options={SEX_OPTIONS}
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div className="sm:col-span-2">
                            <BirthdatePicker
                              id="profile-birthdate"
                              label="Birthdate"
                              theme="light"
                              value={birthdate}
                              error={profileErrors.birthdate}
                              onChange={(iso) => {
                                setBirthdate(iso);
                                setProfileErrors((prev) => ({
                                  ...prev,
                                  birthdate: "",
                                }));
                                profileKeyRef.current = null;
                              }}
                              onInvalidChange={(reason) => {
                                setProfileErrors((prev) => ({
                                  ...prev,
                                  birthdate: reason ?? "",
                                }));
                              }}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="profile-age"
                              className="mb-1.5 block text-xs font-semibold text-slate-700"
                            >
                              Age
                            </label>
                            {(() => {
                              const computedAge = calculateAgeFromIso(birthdate);
                              return (
                                <input
                                  id="profile-age"
                                  type="text"
                                  readOnly
                                  tabIndex={-1}
                                  value={
                                    computedAge !== null
                                      ? `${computedAge} ${computedAge === 1 ? "yr" : "yrs"}`
                                      : "—"
                                  }
                                  aria-label="Calculated age"
                                  className="w-full cursor-default rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-700 focus:outline-none"
                                />
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      <div>
                        <CustomDropdown
                          id="profile-member-role"
                          label="Member Type *"
                          placeholder="Choose Student, Faculty, or Staff"
                          value={memberRole}
                          hasError={Boolean(profileErrors.memberRole)}
                          onChange={(val) => {
                            const nextRole = val as MemberRole;
                            if (
                              (nextRole === "Staff" || nextRole === "Faculty") &&
                              memberRole === "Student" &&
                              catalogCourses.some((c) => c.name === course)
                            ) {
                              setCourse("");
                            }
                            setCustomCourseMode(false);
                            setMemberRole(nextRole);
                            setProfileErrors((prev) => ({
                              ...prev,
                              memberRole: "",
                              course: "",
                            }));
                            profileKeyRef.current = null;
                          }}
                          options={MEMBER_ROLE_OPTIONS}
                        />
                        {profileErrors.memberRole && (
                          <p className="mt-1 text-xs font-medium text-rose-600">
                            {profileErrors.memberRole}
                          </p>
                        )}
                      </div>

                      {/* Dynamic ID Field & Course/Department */}
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="member-id"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            {memberRole === "Student"
                              ? "Enter Student ID *"
                              : memberRole === "Faculty"
                              ? "Enter Faculty ID *"
                              : memberRole === "Staff"
                              ? "Enter Staff ID *"
                              : "University ID * (Select Member Type first)"}
                          </label>
                          <input
                            id="member-id"
                            type="text"
                            inputMode="numeric"
                            pattern="\d*"
                            required
                            disabled={!memberRole && !idCardUrl}
                            placeholder={
                              memberRole === "Student"
                                ? "Auto-filled on ID upload or enter e.g. 20261234"
                                : memberRole === "Faculty"
                                ? "Auto-filled on ID upload or enter e.g. 2026019"
                                : memberRole === "Staff"
                                ? "Auto-filled on ID upload or enter e.g. 2026042"
                                : "Upload your JDJS ID below or choose Member Type"
                            }
                            value={memberId}
                            onChange={(e) => {
                              setMemberId(e.target.value.replace(/\D/g, ""));
                              setProfileErrors((prev) => ({
                                ...prev,
                                memberId: "",
                              }));
                              profileKeyRef.current = null;
                            }}
                            aria-invalid={Boolean(profileErrors.memberId)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
                              profileErrors.memberId
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {profileErrors.memberId && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {profileErrors.memberId}
                            </p>
                          )}
                        </div>

                        {memberRole !== "Student" ? (
                          <div>
                            <label
                              htmlFor="member-course"
                              className="mb-1.5 block text-xs font-semibold text-slate-700"
                            >
                              {memberRole === "Staff"
                                ? "Office / Department *"
                                : memberRole === "Faculty"
                                ? "Faculty Department / College *"
                                : "Course / Department * (Select Member Type first)"}
                            </label>
                            <input
                              id="member-course"
                              type="text"
                              required
                              disabled={!memberRole}
                              placeholder={
                                memberRole === "Staff"
                                  ? "Type your office or department (e.g. Equipment Control Office)"
                                  : memberRole === "Faculty"
                                  ? "Type your department or college (e.g. College of Computing & Engineering)"
                                  : "Select Member Type above first"
                              }
                              value={course}
                              onChange={(e) => {
                                setCourse(e.target.value);
                                setProfileErrors((prev) => ({
                                  ...prev,
                                  course: "",
                                }));
                                profileKeyRef.current = null;
                              }}
                              aria-invalid={Boolean(profileErrors.course)}
                              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 ${
                                profileErrors.course
                                  ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                  : "border-slate-200 focus:border-[#dca03a]"
                              }`}
                            />
                            {profileErrors.course && (
                              <p className="mt-1 text-xs font-medium text-rose-600">
                                {profileErrors.course}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div>
                            {catalogCourses.length > 0 ? (
                              <>
                                <CustomDropdown
                                  id="member-course"
                                  label="Course / Program *"
                                  placeholder="Choose Course / Program"
                                  value={
                                    customCourseMode ||
                                    (course.trim() !== "" &&
                                      !catalogCourses.some(
                                        (c) => c.name === course
                                      ))
                                      ? "__other__"
                                      : course
                                  }
                                  hasError={Boolean(profileErrors.course)}
                                  onChange={(val) => {
                                    if (val === "__other__") {
                                      setCustomCourseMode(true);
                                      if (
                                        catalogCourses.some(
                                          (c) => c.name === course
                                        )
                                      ) {
                                        setCourse("");
                                      }
                                    } else {
                                      setCustomCourseMode(false);
                                      setCourse(val);
                                    }
                                    setProfileErrors((prev) => ({
                                      ...prev,
                                      course: "",
                                    }));
                                    profileKeyRef.current = null;
                                  }}
                                  options={[
                                    ...catalogCourses.map((c) => ({
                                      value: c.name,
                                      label: c.college
                                        ? `${c.name} (${c.college})`
                                        : c.name,
                                    })),
                                    {
                                      value: "__other__",
                                      label: "Other (Enter manually)",
                                    },
                                  ]}
                                />
                                {(customCourseMode ||
                                  (course.trim() !== "" &&
                                    !catalogCourses.some(
                                      (c) => c.name === course
                                    ))) && (
                                  <input
                                    type="text"
                                    required
                                    placeholder="Enter your Course / Program"
                                    value={course}
                                    onChange={(e) => {
                                      setCourse(
                                        e.target.value.replace(/\d/g, "")
                                      );
                                      setProfileErrors((prev) => ({
                                        ...prev,
                                        course: "",
                                      }));
                                      profileKeyRef.current = null;
                                    }}
                                    aria-invalid={Boolean(profileErrors.course)}
                                    className={`mt-2 w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                                      profileErrors.course
                                        ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                        : "border-slate-200 focus:border-[#dca03a]"
                                    }`}
                                  />
                                )}
                              </>
                            ) : (
                              <>
                                <label
                                  htmlFor="member-course"
                                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                                >
                                  Course / Program *
                                </label>
                                <input
                                  id="member-course"
                                  type="text"
                                  required
                                  placeholder="e.g. BS Information Systems"
                                  value={course}
                                  onChange={(e) => {
                                    setCourse(
                                      e.target.value.replace(/\d/g, "")
                                    );
                                    setProfileErrors((prev) => ({
                                      ...prev,
                                      course: "",
                                    }));
                                    profileKeyRef.current = null;
                                  }}
                                  aria-invalid={Boolean(profileErrors.course)}
                                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none ${
                                    profileErrors.course
                                      ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                      : "border-slate-200 focus:border-[#dca03a]"
                                  }`}
                                />
                              </>
                            )}
                            {profileErrors.course && (
                              <p className="mt-1 text-xs font-medium text-rose-600">
                                {profileErrors.course}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* JDJS University ID Verification Card */}
                      <div className="pt-2">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold text-slate-700">
                              JDJS University ID Picture Verification
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Upload a photo of your official JDJS ID card to
                              verify your status as a JDJS student or personnel.
                            </p>
                          </div>
                          {isScanningId ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                              <span
                                aria-hidden="true"
                                className="h-3 w-3 animate-spin rounded-full border-2 border-amber-500/30 border-t-amber-700"
                              />
                              Scanning ID...
                            </span>
                          ) : idCardUrl &&
                            memberRole &&
                            memberId.trim().length >= 4 ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                              ✓ Verified JDJS {memberRole}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                              Not Verified · Upload ID Picture
                            </span>
                          )}
                        </div>

                        <input
                          ref={idCardInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleIdCardPick}
                          className="hidden"
                        />

                        {/* Styled JDJS ID Card */}
                        <div className="overflow-hidden rounded-2xl border border-[#dca03a]/40 bg-gradient-to-br from-[#111c2d] via-[#17253b] to-[#0d1523] p-5 text-white shadow-md">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                            <div className="flex items-center gap-2.5">
                              <img
                                src="/images/jdjs-logo.png"
                                alt="JDJS University"
                                className="h-8 w-8 rounded-lg bg-white/10 object-contain p-0.5"
                              />
                              <div>
                                <p className="text-xs font-extrabold tracking-wider text-white uppercase">
                                  JDJS University
                                </p>
                                <p className="text-[10px] font-semibold tracking-widest text-[#dca03a] uppercase">
                                  Official Member ID Card
                                </p>
                              </div>
                            </div>
                            <span className="rounded-lg bg-[#dca03a] px-2.5 py-1 text-[10px] font-extrabold tracking-wider text-[#141926] uppercase">
                              {memberRole || "Unassigned"}
                            </span>
                          </div>

                          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-5 sm:items-center">
                            {/* Uploaded ID Picture Slot */}
                            <div className="sm:col-span-2">
                              {idCardUrl ? (
                                <div className="flex items-center justify-center overflow-hidden rounded-xl border border-white/20 bg-white/5 p-1">
                                  <img
                                    src={idCardUrl}
                                    alt="Uploaded JDJS ID Card"
                                    className="max-h-48 w-full rounded-lg object-contain"
                                  />
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    idCardInputRef.current?.click()
                                  }
                                  className="flex h-32 w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#dca03a]/50 bg-white/5 px-3 text-center transition hover:bg-white/10"
                                >
                                  <span className="text-xl">🪪</span>
                                  <span className="mt-1 text-xs font-semibold text-[#dca03a]">
                                    Upload ID Picture
                                  </span>
                                  <span className="mt-0.5 text-[10px] text-slate-300">
                                    PNG or JPG of your JDJS ID
                                  </span>
                                </button>
                              )}
                            </div>

                            {/* Card Holder Details */}
                            <div className="space-y-2 sm:col-span-3">
                              <div>
                                <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                                  Cardholder Name
                                </p>
                                <p className="text-sm font-bold text-white">
                                  {[firstName, middleName, lastName]
                                    .filter(Boolean)
                                    .join(" ") || student.fullName}
                                </p>
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                                    ID Number
                                  </p>
                                  <p className="text-xs font-bold text-[#dca03a]">
                                    {memberId.trim() || "Not set"}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                                    Verification
                                  </p>
                                  <p
                                    className={`text-xs font-bold ${
                                      isScanningId
                                        ? "text-[#dca03a]"
                                        : idCardUrl &&
                                          memberRole &&
                                          memberId.trim().length >= 4
                                        ? "text-emerald-400"
                                        : "text-amber-300"
                                    }`}
                                  >
                                    {isScanningId
                                      ? "Reading ID Number..."
                                      : idCardUrl &&
                                        memberRole &&
                                        memberId.trim().length >= 4
                                      ? "Verified JDJS Member"
                                      : "Pending ID Upload"}
                                  </p>
                                </div>
                              </div>

                              {idScanMessage && (
                                <p
                                  className={`text-[11px] font-medium ${
                                    idScanStatus === "verified"
                                      ? "text-emerald-300"
                                      : idScanStatus === "scanning"
                                      ? "text-[#f0b84c]"
                                      : "text-slate-300"
                                  }`}
                                >
                                  {idScanMessage}
                                </p>
                              )}

                              <div className="flex flex-wrap gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={isScanningId}
                                  onClick={() =>
                                    idCardInputRef.current?.click()
                                  }
                                  className="cursor-pointer rounded-lg bg-[#dca03a] px-3 py-1.5 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28] disabled:opacity-60"
                                >
                                  {isScanningId
                                    ? "Scanning ID..."
                                    : idCardUrl
                                    ? "Replace ID Picture"
                                    : "Choose ID Picture"}
                                </button>
                                {idCardUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIdCardUrl(undefined);
                                      setIdScanStatus("idle");
                                      setIdScanMessage("");
                                      profileKeyRef.current = null;
                                    }}
                                    className="cursor-pointer rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      </fieldset>

                      <div className="flex flex-wrap items-center justify-end gap-3 pt-3">
                        {isAccountLocked && (
                          <p className="text-xs font-semibold text-amber-700">
                            Editing locked while account request is pending.
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={
                            isAccountLocked ||
                            isSavingProfile ||
                            isProfileSavedDisabled
                          }
                          className="cursor-pointer rounded-xl bg-[#dca03a] px-6 py-2.5 text-sm font-bold text-[#141926] shadow-sm transition hover:bg-[#c78d28] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isAccountLocked
                            ? "Editing Locked"
                            : isSavingProfile
                            ? "Saving..."
                            : isProfileSavedDisabled
                            ? "Changes Saved"
                            : !isProfileComplete
                            ? "Save & Complete Profile"
                            : "Save Changes"}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Change Password + Forgot Password Card */}
                  <div
                    id="account-settings"
                    className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-8"
                  >
                    <div className="border-b border-slate-100 pb-4">
                      <div>
                        <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                          Security
                        </p>
                        <h3 className="text-lg font-bold text-slate-900">
                          {passwordMode === "change"
                            ? "Change Password"
                            : "Reset Forgotten Password"}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {passwordMode === "change"
                            ? "Update your account password using at least 8 characters."
                            : `Enter the 6-digit verification code sent to ${student.email} to set a new password.`}
                        </p>
                      </div>
                    </div>

                    {passwordMode === "change" ? (
                      <form
                        onSubmit={handleChangePassword}
                        noValidate
                        className="mt-5 space-y-4"
                      >
                        <div>
                          <div className="mb-1.5 flex items-center justify-between">
                            <label
                              htmlFor="current-password"
                              className="block text-xs font-semibold text-slate-700"
                            >
                              Current Password
                            </label>
                            <button
                              type="button"
                              disabled={isSendingProfileReset}
                              onClick={handleSendProfileResetCode}
                              className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline disabled:opacity-50"
                            >
                              {isSendingProfileReset
                                ? "Sending reset code..."
                                : "Forgot Password?"}
                            </button>
                          </div>
                          <PasswordField
                            id="current-password"
                            theme="light"
                            autoComplete="current-password"
                            placeholder="Enter current password"
                            value={currentPassword}
                            error={passwordErrors.currentPassword}
                            onChange={(val) => {
                              setCurrentPassword(val);
                              setPasswordErrors((prev) => ({
                                ...prev,
                                currentPassword: "",
                              }));
                              changePasswordKeyRef.current = null;
                            }}
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <PasswordField
                            id="new-password"
                            label="New Password"
                            theme="light"
                            autoComplete="new-password"
                            placeholder="At least 8 characters"
                            value={newPassword}
                            showStrength
                            hint="8+ chars with uppercase, lowercase, number, and symbol."
                            error={passwordErrors.newPassword}
                            onChange={(val) => {
                              setNewPassword(val);
                              setPasswordErrors((prev) => ({
                                ...prev,
                                newPassword: "",
                              }));
                              changePasswordKeyRef.current = null;
                            }}
                          />

                          <PasswordField
                            id="confirm-new-password"
                            label="Confirm New Password"
                            theme="light"
                            autoComplete="new-password"
                            placeholder="Re-enter new password"
                            value={confirmNewPassword}
                            error={
                              passwordErrors.confirmNewPassword ||
                              (confirmNewPassword.length > 0 &&
                              confirmNewPassword !== newPassword
                                ? "New passwords do not match."
                                : undefined)
                            }
                            onChange={(val) => {
                              setConfirmNewPassword(val);
                              setPasswordErrors((prev) => ({
                                ...prev,
                                confirmNewPassword: "",
                              }));
                              changePasswordKeyRef.current = null;
                            }}
                          />
                        </div>

                        <div className="flex justify-end pt-2">
                          <button
                            type="submit"
                            disabled={isChangingPassword}
                            className="cursor-pointer rounded-xl bg-[#111c2d] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1b2b44] disabled:opacity-60"
                          >
                            {isChangingPassword
                              ? "Updating..."
                              : "Update Password"}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <form
                        onSubmit={handleSubmitProfileReset}
                        noValidate
                        className="mt-5 space-y-4"
                      >
                        <div>
                          <div className="mb-1.5 flex items-center justify-between">
                            <label
                              htmlFor="profile-reset-code"
                              className="block text-xs font-semibold text-slate-700"
                            >
                              6-Digit Verification Code
                            </label>
                            <button
                              type="button"
                              disabled={isSendingProfileReset}
                              onClick={handleSendProfileResetCode}
                              className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                            >
                              Resend Code
                            </button>
                          </div>
                          <input
                            id="profile-reset-code"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            placeholder="000000"
                            value={profileResetCode}
                            onChange={(e) => {
                              setProfileResetCode(
                                e.target.value.replace(/\D/g, "")
                              );
                              setPasswordErrors((prev) => ({
                                ...prev,
                                resetCode: "",
                              }));
                              profileResetKeyRef.current = null;
                            }}
                            aria-invalid={Boolean(passwordErrors.resetCode)}
                            className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm tracking-widest text-slate-800 focus:outline-none ${
                              passwordErrors.resetCode
                                ? "border-rose-500 ring-2 ring-rose-500/25 focus:border-rose-500"
                                : "border-slate-200 focus:border-[#dca03a]"
                            }`}
                          />
                          {passwordErrors.resetCode && (
                            <p className="mt-1 text-xs font-medium text-rose-600">
                              {passwordErrors.resetCode}
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <PasswordField
                            id="forgot-new-password"
                            label="New Password"
                            theme="light"
                            autoComplete="new-password"
                            placeholder="At least 8 characters"
                            value={newPassword}
                            showStrength
                            hint="8+ chars with uppercase, lowercase, number, and symbol."
                            error={passwordErrors.newPassword}
                            onChange={(val) => {
                              setNewPassword(val);
                              setPasswordErrors((prev) => ({
                                ...prev,
                                newPassword: "",
                              }));
                              profileResetKeyRef.current = null;
                            }}
                          />

                          <PasswordField
                            id="forgot-confirm-password"
                            label="Confirm New Password"
                            theme="light"
                            autoComplete="new-password"
                            placeholder="Re-enter new password"
                            value={confirmNewPassword}
                            error={
                              passwordErrors.confirmNewPassword ||
                              (confirmNewPassword.length > 0 &&
                              confirmNewPassword !== newPassword
                                ? "New passwords do not match."
                                : undefined)
                            }
                            onChange={(val) => {
                              setConfirmNewPassword(val);
                              setPasswordErrors((prev) => ({
                                ...prev,
                                confirmNewPassword: "",
                              }));
                              profileResetKeyRef.current = null;
                            }}
                          />
                        </div>

                        <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPasswordMode("change");
                              setProfileResetCode("");
                            }}
                            className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Back to Current Password
                          </button>
                          <button
                            type="submit"
                            disabled={isChangingPassword}
                            className="cursor-pointer rounded-xl bg-[#dca03a] px-6 py-2.5 text-sm font-bold text-[#141926] shadow-sm transition hover:bg-[#c78d28] disabled:opacity-60"
                          >
                            {isChangingPassword
                              ? "Resetting..."
                              : "Reset Password"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* Account Deactivation / Deletion Request Card */}
                  <div className="rounded-2xl border border-rose-200/80 bg-white p-6 shadow-xs sm:p-8">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-bold tracking-wider text-rose-600 uppercase">
                          Account Ownership &amp; Control
                        </p>
                        <h3 className="text-lg font-bold text-slate-900">
                          Request Deactivation or Deletion
                        </h3>
                        <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">
                          Submit a request for account deactivation or permanent
                          deletion. An administrator will review and process
                          your request.
                        </p>
                      </div>

                      {deactivateStep === "idle" &&
                        accountRequest?.status !== "Pending" && (
                          <div className="flex flex-col items-end gap-2">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={activeOrPendingCount > 0}
                                onClick={() => {
                                  setAccountAction("deactivate");
                                  setDeactivateStep("reasons");
                                  setSelectedReasons([]);
                                  setOtherReasonText("");
                                  setDeactivatePassword("");
                                  setDeactivateConfirmed(false);
                                  deactivateKeyRef.current = null;
                                }}
                                className="cursor-pointer rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Request Deactivation
                              </button>
                              <button
                                type="button"
                                disabled={activeOrPendingCount > 0}
                                onClick={() => {
                                  setAccountAction("delete");
                                  setDeactivateStep("reasons");
                                  setSelectedReasons([]);
                                  setOtherReasonText("");
                                  setDeactivatePassword("");
                                  setDeactivateConfirmed(false);
                                  deactivateKeyRef.current = null;
                                }}
                                className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Request Deletion
                              </button>
                            </div>
                            {activeOrPendingCount > 0 && (
                              <p className="max-w-sm text-right text-[11px] font-medium text-rose-700">
                                Blocked: you have {pendingRequests.length}{" "}
                                pending request(s) and{" "}
                                {borrowedRequests.length} unreturned item(s).
                              </p>
                            )}
                          </div>
                        )}
                    </div>

                    {accountRequest && accountRequest.status === "Pending" && (
                      <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50/85 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#b57917]">
                                {accountRequest.requestCode}
                              </span>
                              <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                                Pending Admin Review
                              </span>
                            </div>
                            <p className="text-sm font-bold text-slate-900">
                              {accountRequest.action === "delete"
                                ? "Deletion Request Pending"
                                : "Deactivation Request Pending"}{" "}
                              &mdash; Submitted on{" "}
                              {new Date(
                                accountRequest.createdAt
                              ).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </p>
                            <p className="text-xs text-slate-700">
                              You can still view your past records, but new
                              borrowing is paused until an admin reviews your
                              request.
                            </p>
                            <p className="text-xs text-slate-600">
                              Reasons: {accountRequest.reasons.join(", ")}
                            </p>
                            {accountRequest.reasonNote && (
                              <p className="text-xs text-slate-600">
                                Note: &ldquo;{accountRequest.reasonNote}&rdquo;
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={isCancellingAccountReq}
                            onClick={handleCancelAccountRequest}
                            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            {isCancellingAccountReq
                              ? "Cancelling..."
                              : "Cancel Request"}
                          </button>
                        </div>
                      </div>
                    )}

                    {accountRequest &&
                      accountRequest.status === "Declined" &&
                      deactivateStep === "idle" && (
                        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-xs text-rose-800">
                          Your previous{" "}
                          {accountRequest.action === "delete"
                            ? "deletion"
                            : "deactivation"}{" "}
                          request ({accountRequest.requestCode}) was declined by
                          the administrator.
                        </div>
                      )}

                    {/* Step 1: Reason Checklist */}
                    {deactivateStep === "reasons" && (
                      <div className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <label
                            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                              accountAction === "deactivate"
                                ? "border-[#dca03a] bg-[#fef7e6]/80 text-slate-900"
                                : "border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            <input
                              type="radio"
                              name="account-action"
                              checked={accountAction === "deactivate"}
                              onChange={() => {
                                setAccountAction("deactivate");
                                deactivateKeyRef.current = null;
                              }}
                              className="mt-0.5 accent-[#111c2d]"
                            />
                            <div>
                              <p className="font-bold">
                                Request for Deactivation
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Temporarily disables login and cancels pending
                                requests once approved.
                              </p>
                            </div>
                          </label>
                          <label
                            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                              accountAction === "delete"
                                ? "border-rose-400 bg-rose-50 text-rose-950"
                                : "border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            <input
                              type="radio"
                              name="account-action"
                              checked={accountAction === "delete"}
                              onChange={() => {
                                setAccountAction("delete");
                                setSelectedReasons((prev) =>
                                  prev.filter(
                                    (r) => r !== "This is temporary. I'll be back."
                                  )
                                );
                                deactivateKeyRef.current = null;
                              }}
                              className="mt-0.5 accent-rose-600"
                            />
                            <div>
                              <p className="font-bold">
                                Request for Deletion
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Permanently removes your account and request
                                history once approved.
                              </p>
                            </div>
                          </label>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">
                            {accountAction === "delete"
                              ? "Request Permanent Account Deletion"
                              : "Step 1 of 2 · Why are you requesting account deactivation?"}
                          </p>
                          {accountAction === "delete" ? (
                            <div className="mt-2 space-y-2 rounded-xl border border-rose-200/80 bg-white p-3.5 text-xs leading-relaxed text-slate-600">
                              <p>
                                Submitting this request will ask an
                                administrator to permanently remove your
                                personal profile details from the University
                                Borrowing System.
                              </p>
                              <p className="font-semibold text-slate-800">
                                Before you proceed, please note:
                              </p>
                              <ul className="list-disc space-y-1 pl-4">
                                <li>
                                  <span className="font-semibold text-slate-800">
                                    Clearance Check:
                                  </span>{" "}
                                  Your request can only be approved once all
                                  borrowed items are returned and any pending
                                  penalties or fees are settled.
                                </li>
                                <li>
                                  <span className="font-semibold text-slate-800">
                                    Audit Records:
                                  </span>{" "}
                                  For university inventory accountability, your
                                  past borrowing logs will be anonymized rather
                                  than erased.
                                </li>
                                <li>
                                  <span className="font-semibold text-slate-800">
                                    Permanent Action:
                                  </span>{" "}
                                  Once approved by an admin, this action cannot
                                  be undone. You will need to re-register or
                                  contact IT if you require access again.
                                </li>
                              </ul>
                            </div>
                          ) : (
                            <p className="mt-0.5 text-xs text-slate-500">
                              Select all reasons that apply and share any
                              details in the reason box below.
                            </p>
                          )}
                        </div>

                        {activeOrPendingCount > 0 && (
                          <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
                            <p className="font-bold text-rose-800">
                              Unable to Submit Request
                            </p>
                            <p className="mt-1 leading-relaxed">
                              {accountAction === "delete"
                                ? `You currently have ${pendingRequests.length} pending request(s) and ${borrowedRequests.length} unreturned item(s) on your account. Please cancel pending requests, return all equipment, and settle any balances before requesting account deletion.`
                                : `You cannot request deactivation while you have ${pendingRequests.length} pending request(s) or ${borrowedRequests.length} unreturned item(s). Please resolve all pending requests and return all equipment first.`}
                            </p>
                          </div>
                        )}

                        <div className="space-y-2">
                          {(accountAction === "delete"
                            ? DELETION_REASONS
                            : DEACTIVATION_REASONS
                          ).map((reason) => {
                            const checked = selectedReasons.includes(reason);
                            return (
                              <label
                                key={reason}
                                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                                  checked
                                    ? "border-[#dca03a] bg-[#fef7e6]/70 text-slate-900"
                                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    toggleDeactivationReason(reason)
                                  }
                                  className="mt-0.5 h-4 w-4 accent-[#111c2d]"
                                />
                                <span>
                                  {reason === "Other"
                                    ? "Other reason"
                                    : reason}
                                </span>
                              </label>
                            );
                          })}
                        </div>

                        <div>
                          <label
                            htmlFor="other-deactivation-reason"
                            className="mb-1.5 block text-xs font-semibold text-slate-700"
                          >
                            Reason{" "}
                            {selectedReasons.includes("Other")
                              ? "*"
                              : "(Optional)"}
                          </label>
                          <textarea
                            id="other-deactivation-reason"
                            rows={3}
                            value={otherReasonText}
                            onChange={(e) => {
                              setOtherReasonText(e.target.value);
                              deactivateKeyRef.current = null;
                            }}
                            placeholder={
                              accountAction === "delete"
                                ? "Tell us why you are requesting account deletion..."
                                : "Tell us why you are requesting account deactivation..."
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 focus:border-[#dca03a] focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap justify-end gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setDeactivateStep("idle")}
                            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={activeOrPendingCount > 0}
                            onClick={handleContinueFromReasons}
                            className="cursor-pointer rounded-xl bg-[#111c2d] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#1b2b44] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Continue
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Step 2: Password & Final Confirmation */}
                    {deactivateStep === "confirm" && (
                      <form
                        onSubmit={handleDeactivateAccount}
                        className="mt-5 space-y-4 rounded-2xl border border-rose-200 bg-rose-50/40 p-5"
                      >
                        <div>
                          <p className="text-xs font-bold text-rose-900">
                            Step 2 of 2 · Re-enter Password &amp; Confirm{" "}
                            {accountAction === "delete"
                              ? "Account Deletion"
                              : "Deactivation"}
                          </p>
                          <p className="mt-0.5 text-xs text-rose-700/90">
                            For your security, please re-enter your password and
                            confirm below to submit your request to{" "}
                            {accountAction === "delete"
                              ? "permanently delete your account"
                              : "deactivate your account"}
                            .
                          </p>
                        </div>

                        <div className="rounded-xl border border-rose-200/70 bg-white p-3.5 text-xs text-slate-700">
                          <p className="font-semibold text-slate-900">
                            Selected reason(s):
                          </p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
                            {selectedReasons.map((r) => (
                              <li key={r}>{r}</li>
                            ))}
                          </ul>
                          {otherReasonText.trim() && (
                            <p className="mt-2 border-t border-slate-100 pt-2 text-slate-600">
                              <span className="font-semibold text-slate-800">
                                Reason note:
                              </span>{" "}
                              {otherReasonText.trim()}
                            </p>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor="deactivate-password"
                            className="mb-1.5 block text-xs font-semibold text-rose-900"
                          >
                            Enter your password *
                          </label>
                          <div className="relative">
                            <input
                              id="deactivate-password"
                              type={
                                showDeactivatePassword ? "text" : "password"
                              }
                              required
                              autoComplete="current-password"
                              placeholder="Enter your password"
                              value={deactivatePassword}
                              onChange={(e) => {
                                setDeactivatePassword(e.target.value);
                                deactivateKeyRef.current = null;
                              }}
                              className="w-full rounded-xl border border-rose-200 bg-white py-2.5 pr-16 pl-3.5 text-sm text-slate-800 focus:border-rose-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setShowDeactivatePassword((prev) => !prev)
                              }
                              className="absolute inset-y-0 right-0 cursor-pointer px-3 text-xs font-semibold text-slate-500 hover:text-slate-800"
                            >
                              {showDeactivatePassword ? "Hide" : "Show"}
                            </button>
                          </div>
                        </div>

                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-rose-200 bg-white p-3 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={deactivateConfirmed}
                            onChange={(e) => {
                              setDeactivateConfirmed(e.target.checked);
                              deactivateKeyRef.current = null;
                            }}
                            className="mt-0.5 h-4 w-4 accent-rose-600"
                          />
                          <span>
                            {accountAction === "delete"
                              ? "I understand that my account will be permanently closed once my clearance is verified by an administrator."
                              : "I confirm that I want to request deactivation of my JDJS Equipment account, and I understand new borrowing will be paused until reviewed."}
                          </span>
                        </label>

                        {activeOrPendingCount > 0 && (
                          <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
                            <p className="font-bold text-rose-800">
                              Unable to Submit Request
                            </p>
                            <p className="mt-1 leading-relaxed">
                              {accountAction === "delete"
                                ? `You currently have ${pendingRequests.length} pending request(s) and ${borrowedRequests.length} unreturned item(s) on your account. Please cancel pending requests, return all equipment, and settle any balances before requesting account deletion.`
                                : `You cannot request deactivation while you have ${pendingRequests.length} pending request(s) or ${borrowedRequests.length} unreturned item(s). Please resolve all pending requests and return all equipment first.`}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap justify-between gap-2.5 pt-1">
                          <button
                            type="button"
                            disabled={isDeactivating}
                            onClick={() => setDeactivateStep("reasons")}
                            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            ← Back to Reasons
                          </button>

                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={isDeactivating}
                              onClick={() => {
                                setDeactivateStep("idle");
                                setDeactivatePassword("");
                                setDeactivateConfirmed(false);
                              }}
                              className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                            {activeOrPendingCount === 0 && (
                              <button
                                type="submit"
                                disabled={isDeactivating}
                                className="cursor-pointer rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                              >
                                {isDeactivating
                                  ? "Submitting..."
                                  : accountAction === "delete"
                                  ? "Submit Deletion Request"
                                  : "Submit Deactivation Request"}
                              </button>
                            )}
                          </div>
                        </div>
                      </form>
                    )}
                  </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Notifications Modal */}
      {notificationsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setNotificationsOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-[#111c2d] px-5 py-4 text-white">
              <div>
                <h3 className="text-base font-bold">Notifications</h3>
                <p className="text-xs text-slate-300">
                  {unreadCount} unread alert{unreadCount === 1 ? "" : "s"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setReadIds(new Set(notificationItems.map((n) => n.id)))
                    }
                    className="cursor-pointer text-xs font-semibold text-[#dca03a] hover:underline"
                  >
                    Mark all read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Close notifications"
                  className="cursor-pointer rounded-lg p-1 text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
              {notificationItems.map((item) => {
                const isRead = readIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setReadIds((prev) => new Set(prev).add(item.id));
                      setNotificationsOpen(false);
                      if (item.targetView === "profile") {
                        setProfileTab(
                          isProfileComplete ? "overview" : "settings"
                        );
                      }
                      navigateToView(item.targetView);
                      if (item.kind !== "System" && isProfileComplete) {
                        setHighlightedRequestId(item.id);
                        setTimeout(() => {
                          scrollToFieldById(`request-row-${item.id}`);
                        }, 80);
                      }
                    }}
                    className={`flex w-full cursor-pointer items-start gap-3 px-5 py-4 text-left transition hover:bg-slate-50 ${
                      isRead ? "opacity-75" : "bg-[#fef7e6]/40"
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        isRead ? "bg-slate-300" : "bg-[#dca03a]"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[#fef7e6] px-2 py-0.5 text-[10px] font-bold text-[#b57917]">
                          {item.kind}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {item.status}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-slate-900">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {item.description}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {item.meta}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Logout Confirmation Modal */}
      {pendingNavAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setPendingNavAction(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">
              {view === "profile" ? "Save Changes?" : "Leave Request Form?"}
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              {view === "profile"
                ? "You have unsaved changes in your profile. Would you like to save them before leaving?"
                : "You are currently choosing items and dates for a request. Leaving now will discard your current draft."}
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingNavAction(null)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingNavAction;
                  setPendingNavAction(null);
                  if (view === "profile") {
                    resetProfileDraft();
                  }
                  executeNavAction(action);
                }}
                className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
              >
                {view === "profile" ? "Discard Changes" : "Discard & Leave"}
              </button>
              {view === "profile" && (
                <button
                  type="button"
                  disabled={isSavingProfile}
                  onClick={async () => {
                    const action = pendingNavAction;
                    const saved = await saveProfileChanges();
                    if (saved) {
                      setPendingNavAction(null);
                      executeNavAction(action);
                    } else {
                      setPendingNavAction(null);
                    }
                  }}
                  className="cursor-pointer rounded-xl bg-[#dca03a] px-4 py-2 text-xs font-bold text-[#141926] shadow-sm transition hover:bg-[#c78d28] disabled:opacity-60"
                >
                  {isSavingProfile ? "Saving..." : "Save Changes"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setLogoutConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-slate-900">
              Confirm Log Out
            </h3>
            <p className="mt-1.5 text-sm text-slate-600">
              Are you sure you want to log out of your JDJS Equipment Portal
              account?
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirmOpen(false);
                  onSignOut();
                }}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
      {docPreview && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setDocPreview(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between bg-[#111c2d] px-6 py-4 text-white">
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wider text-[#f0b84c] uppercase">
                  Document Viewer
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-base font-bold">
                    {docPreview.title}
                  </h3>
                  {(docPreview.signatureUrl ||
                    docPreview.title.startsWith("Signed")) && (
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      ✓ Signed
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <a
                  href={docPreview.url}
                  download={docPreview.fileName}
                  className="rounded-lg bg-[#dca03a] px-3 py-1.5 text-xs font-bold text-[#141926] hover:bg-[#c78d28]"
                >
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setDocPreview(null)}
                  aria-label="Close document viewer"
                  className="cursor-pointer rounded-lg px-2 py-1 text-sm font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto bg-slate-100 p-4">
              {docPreview.url.startsWith("data:image/") ? (
                <div className="relative mx-auto w-fit">
                  <img
                    src={docPreview.url}
                    alt={docPreview.fileName}
                    className="mx-auto max-h-[72vh] rounded-xl object-contain shadow-sm"
                  />
                  {docPreview.signatureUrl && (
                    <div className="pointer-events-none absolute right-3 bottom-3 flex flex-col items-end rounded-xl border border-emerald-200 bg-white/95 px-3 py-2 shadow-md">
                      <span className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                        ✓ Approved Signature
                      </span>
                      <img
                        src={docPreview.signatureUrl}
                        alt="Admin signature"
                        className="mt-1 max-h-16 max-w-44 object-contain"
                      />
                    </div>
                  )}
                </div>
              ) : docPreview.url.startsWith("data:application/pdf") ? (
                <div className="relative h-[72vh] w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <iframe
                    src={docPreview.url}
                    title={docPreview.fileName}
                    className="h-full w-full"
                  />
                  {docPreview.signatureUrl && (
                    <div className="pointer-events-none absolute right-4 bottom-4 flex flex-col items-end rounded-xl border border-emerald-200 bg-white/95 px-3 py-2 shadow-md">
                      <span className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                        ✓ Approved Signature
                      </span>
                      <img
                        src={docPreview.signatureUrl}
                        alt="Admin signature"
                        className="mt-1 max-h-16 max-w-44 object-contain"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4 rounded-xl bg-white p-8 text-center text-sm text-slate-600">
                  <p>
                    Preview is not available for this file type. Click{" "}
                    <strong>Download</strong> above to open{" "}
                    <span className="font-semibold">{docPreview.fileName}</span>
                    .
                  </p>
                  {docPreview.signatureUrl && (
                    <div className="mx-auto max-w-sm rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                      <p className="mb-2 text-xs font-bold text-emerald-800">
                        Admin Signature
                      </p>
                      <img
                        src={docPreview.signatureUrl}
                        alt="Admin signature"
                        className="mx-auto max-h-28 object-contain"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {pendingAvatarCropSrc && (
        <AvatarCropModal
          imageSrc={pendingAvatarCropSrc}
          onCancel={() => setPendingAvatarCropSrc(null)}
          onSave={(croppedUrl) => {
            setAvatarUrl(croppedUrl);
            setPendingAvatarCropSrc(null);
            setProfileErrors((prev) => ({ ...prev, avatar: "" }));
            profileKeyRef.current = null;
          }}
        />
      )}
    </div>
  );
}

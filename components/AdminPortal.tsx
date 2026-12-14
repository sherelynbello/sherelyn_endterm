"use client";

import Image from "next/image";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import CustomDropdown from "@/components/CustomDropdown";
import LetterAnnotator from "@/components/LetterAnnotator";
import SignaturePad from "@/components/SignaturePad";
import { createIdempotencyKey, sendIdempotent } from "@/lib/idempotent-fetch";
import {
  getEquipmentPhotoUrl,
  parseEquipmentNumericId,
} from "@/lib/equipment-photos";
import {
  type AccountActionRequest,
  type AuditLogCategory,
  type AuditLogEntry,
  EQUIPMENT_CATEGORIES,
  type EquipmentCondition,
  type EquipmentItem,
  type EquipmentRequestItem,
  type MemberRole,
  type RequestStatus,
} from "@/lib/university-store";

export interface AdminProfile {
  id: string;
  fullName: string;
  email: string;
  department: string;
  adminId: string;
  contactNumber: string;
  roleTitle: string;
  createdAt: string;
}

export interface AdminMemberRecord {
  fullName: string;
  firstName: string;
  lastName: string;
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
  deactivated: boolean;
  deactivationReasons: string[];
  deactivationNote: string;
  createdAt: string;
}

type AdminView =
  | "overview"
  | "requests"
  | "borrowed"
  | "inventory"
  | "members"
  | "audit";

interface AdminPortalProps {
  admin: AdminProfile;
  onSignOut: () => Promise<boolean>;
  onSessionExpired: (message: string) => void;
}

interface OverviewResponse {
  equipment?: EquipmentItem[];
  requests?: EquipmentRequestItem[];
  members?: AdminMemberRecord[];
  accountRequests?: AccountActionRequest[];
  auditLogs?: AuditLogEntry[];
  catalogColleges?: string[];
  catalogCourses?: Array<{ id: string; name: string; college: string | null }>;
  catalogSource?: "jdjs" | "fallback";
  message?: string;
  error?: string;
}

const USER_UI_FACULTY_DEPARTMENTS = [
  "College of Computer Studies",
  "College of Engineering",
  "College of Science",
  "College of Education",
  "College of Business & Accountancy",
  "College of Arts & Humanities",
  "Senior High School Faculty",
  "Physical Education & Sports",
  "Other Faculty Department",
];

const CONDITION_OPTIONS: { value: EquipmentCondition; label: string }[] = [
  { value: "Good", label: "Good" },
  { value: "Under Maintenance", label: "Under Maintenance" },
  { value: "Needs Repair", label: "Needs Repair" },
];

const CATEGORY_OPTIONS = EQUIPMENT_CATEGORIES.map((c) => ({
  value: c,
  label: c,
}));

const ADMIN_DEACTIVATE_REASONS = [
  "Unreturned or overdue equipment",
  "Policy or borrowing rule violation",
  "Graduated / Transferred",
  "Duplicate account",
  "Suspected unauthorized access",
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

function statusBadgeClass(status: RequestStatus): string {
  switch (status) {
    case "Pending":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "Approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "Returned":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "Declined":
      return "border-rose-200 bg-rose-50 text-rose-800";
  }
}

function conditionBadgeClass(condition: EquipmentCondition): string {
  switch (condition) {
    case "Good":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "Under Maintenance":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "Needs Repair":
      return "border-rose-200 bg-rose-50 text-rose-800";
  }
}

const VALID_ADMIN_VIEWS: AdminView[] = [
  "overview",
  "requests",
  "inventory",
  "members",
  "audit",
];

function getAdminViewStorageKey(email: string): string {
  return `jdjs_admin_view_${email.trim().toLowerCase()}`;
}

export default function AdminPortal({ admin, onSignOut, onSessionExpired }: AdminPortalProps) {
  const [view, setView] = useState<AdminView>(() => {
    if (typeof window === "undefined") return "overview";
    try {
      const saved = window.sessionStorage.getItem(
        getAdminViewStorageKey(admin.email)
      );
      if (saved && VALID_ADMIN_VIEWS.includes(saved as AdminView)) {
        return saved as AdminView;
      }
    } catch {
      // Ignore storage errors
    }
    return "overview";
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);

  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [requests, setRequests] = useState<EquipmentRequestItem[]>([]);
  const [members, setMembers] = useState<AdminMemberRecord[]>([]);
  const [accountRequests, setAccountRequests] = useState<AccountActionRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [catalogColleges, setCatalogColleges] = useState<string[]>([]);
  const [catalogCourses, setCatalogCourses] = useState<
    Array<{ id: string; name: string; college: string | null }>
  >([]);
  const [auditSearch, setAuditSearch] = useState("");
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<"All" | AuditLogCategory>("All");
  const [graphMode, setGraphMode] = useState<
    "weekly" | "history" | "category" | "repair"
  >("weekly");
  const [selectedChartDate, setSelectedChartDate] = useState<string | null>(null);
  const [selectedHistoryYear, setSelectedHistoryYear] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Filters: Requests
  const [reqSearch, setReqSearch] = useState("");
  const [reqStatusFilter, setReqStatusFilter] = useState<"All" | RequestStatus>("All");
  const [reqTypeFilter, setReqTypeFilter] = useState<"All" | "Borrow" | "Reserve" | "Request">("All");
  const [reqYearFilter, setReqYearFilter] = useState<string>("All");
  const [borrowedSearch, setBorrowedSearch] = useState("");
  const [borrowedScopeFilter, setBorrowedScopeFilter] = useState<"All" | "Equipment" | "Facilities">("All");

  // Filters: Inventory
  const [invSearch, setInvSearch] = useState("");
  const [invScopeFilter, setInvScopeFilter] = useState<"All" | "Equipment" | "Facilities">("All");
  const [invCategoryFilter, setInvCategoryFilter] = useState<string>("All");
  const [invConditionFilter, setInvConditionFilter] = useState<"All" | EquipmentCondition>("All");

  // Filters: Members
  const [memberSearch, setMemberSearch] = useState("");
  const [memberStatusFilter, setMemberStatusFilter] = useState<"All" | "Active" | "Deactivated">("All");
  const [memberRoleFilter, setMemberRoleFilter] = useState<"All" | MemberRole>("All");
  const [memberCourseFilter, setMemberCourseFilter] = useState<string>("All");

  // Detail Modals
  const [selectedRequest, setSelectedRequest] = useState<EquipmentRequestItem | null>(null);
  const [selectedMember, setSelectedMember] = useState<AdminMemberRecord | null>(null);
  const [selectedEquipment, setSelectedEquipment] = useState<EquipmentItem | null>(null);
  const [selectedAuditLog, setSelectedAuditLog] = useState<AuditLogEntry | null>(null);
  const [deactivatingMember, setDeactivatingMember] =
    useState<AdminMemberRecord | null>(null);
  const [deactivateReasons, setDeactivateReasons] = useState<string[]>([]);
  const [deactivateNote, setDeactivateNote] = useState("");
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [decliningRequest, setDecliningRequest] =
    useState<EquipmentRequestItem | null>(null);
  const [declineReasonText, setDeclineReasonText] = useState("");
  const [declineReasonError, setDeclineReasonError] = useState<string | null>(
    null
  );
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readAdminNotifIds, setReadAdminNotifIds] = useState<Set<string>>(new Set());
  const [seenRequestIds, setSeenRequestIds] = useState<Set<string>>(new Set());
  const [seenEquipmentIds, setSeenEquipmentIds] = useState<Set<string>>(new Set());
  const [seenMemberIds, setSeenMemberIds] = useState<Set<string>>(new Set());
  const [seenAuditLogIds, setSeenAuditLogIds] = useState<Set<string>>(new Set());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const membersListRef = useRef<HTMLDivElement | null>(null);

  // Equipment Modal (Add / Edit)
  const [eqModalOpen, setEqModalOpen] = useState(false);
  const [eqDiscardConfirmOpen, setEqDiscardConfirmOpen] = useState(false);
  const [eqDeleteConfirmItem, setEqDeleteConfirmItem] = useState<EquipmentItem | null>(null);
  const [editingItem, setEditingItem] = useState<EquipmentItem | null>(null);
  const [eqName, setEqName] = useState("");
  const [eqBrandModel, setEqBrandModel] = useState("");
  const [eqSerialCode, setEqSerialCode] = useState("");
  const [eqCategory, setEqCategory] = useState<string>(EQUIPMENT_CATEGORIES[0]);
  const [eqLocation, setEqLocation] = useState("");
  const [eqCondition, setEqCondition] = useState<EquipmentCondition>("Good");
  const [eqTotalUnits, setEqTotalUnits] = useState("1");
  const [eqAvailableUnits, setEqAvailableUnits] = useState("1");
  const [eqImageUrl, setEqImageUrl] = useState("");
  const [eqFormError, setEqFormError] = useState<string | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [previewModal, setPreviewModal] = useState<{
    title: string;
    subtitle?: string;
    url: string;
    isImage: boolean;
    fileName?: string;
    requestId?: string;
  } | null>(null);
  const [previewDrawMode, setPreviewDrawMode] = useState(false);
  const [isDrawingLetter, setIsDrawingLetter] = useState(false);
  const [hasDraftDrawing, setHasDraftDrawing] = useState(false);
  const draftSignedExportRef = useRef<(() => string | null) | null>(null);

  // Signature Modal for approval
  const [signatureModal, setSignatureModal] = useState<{
    requestId: string;
    request: EquipmentRequestItem;
  } | null>(null);
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);

  const applyOverviewData = useCallback(
    (data: OverviewResponse, activeView?: AdminView) => {
      if (Array.isArray(data.catalogColleges) && data.catalogColleges.length > 0) {
        setCatalogColleges((prev) =>
          data.catalogSource === "jdjs" || prev.length === 0
            ? data.catalogColleges!
            : prev
        );
      }
      if (Array.isArray(data.catalogCourses) && data.catalogCourses.length > 0) {
        setCatalogCourses((prev) =>
          data.catalogSource === "jdjs" || prev.length === 0
            ? data.catalogCourses!
            : prev
        );
      }
      if (data.equipment) {
        const nextEq = data.equipment;
        setEquipment(nextEq);
        setSelectedEquipment((prev) =>
          prev ? nextEq.find((e) => e.id === prev.id) ?? null : null
        );
        setSeenEquipmentIds((prev) =>
          prev.size === 0 || activeView === "inventory"
            ? new Set(nextEq.map((e) => e.id))
            : prev
        );
      }
      if (data.requests) {
        setRequests((prev) => {
          const prevById = new Map(prev.map((r) => [r.id, r]));
          const nextReqs = data.requests!.map((r) => {
            const old = prevById.get(r.id);
            return {
              ...r,
              letterFileUrl: r.letterFileUrl ?? old?.letterFileUrl,
              signedLetterFileUrl:
                r.signedLetterFileUrl ?? old?.signedLetterFileUrl,
              adminSignatureUrl:
                r.adminSignatureUrl ?? old?.adminSignatureUrl,
            };
          });
          setSelectedRequest((curr) =>
            curr ? nextReqs.find((r) => r.id === curr.id) ?? null : null
          );
          return nextReqs;
        });
        if (activeView === "requests") {
          setSeenRequestIds(new Set(data.requests.map((r) => r.id)));
        }
      }
      if (data.members) {
        setMembers((prev) => {
          const prevByEmail = new Map(
            prev.map((m) => [m.email.toLowerCase(), m])
          );
          const nextMembers = data.members!.map((m) => ({
            ...m,
            idCardUrl:
              m.idCardUrl ?? prevByEmail.get(m.email.toLowerCase())?.idCardUrl,
          }));
          setSelectedMember((curr) =>
            curr
              ? nextMembers.find(
                  (m) => m.email.toLowerCase() === curr.email.toLowerCase()
                ) ?? null
              : null
          );
          return nextMembers;
        });
        const nextMembers = data.members;
        setSeenMemberIds((prev) => {
          if (prev.size === 0) {
            return new Set(nextMembers.map((m) => m.email));
          }
          if (activeView === "members") {
            const next = new Set(prev);
            for (const m of nextMembers) next.add(m.email);
            for (const a of data.accountRequests ?? []) next.add(a.id);
            return next;
          }
          return prev;
        });
      }
      if (data.accountRequests) {
        const nextAcc = data.accountRequests;
        setAccountRequests(nextAcc);
        if (activeView === "members") {
          setSeenMemberIds((prev) => {
            const next = new Set(prev);
            for (const a of nextAcc) next.add(a.id);
            return next;
          });
        }
      }
      if (data.auditLogs) {
        const nextLogs = data.auditLogs;
        setAuditLogs(nextLogs);
        setSeenAuditLogIds((prev) =>
          prev.size === 0 || activeView === "audit"
            ? new Set(nextLogs.map((l) => l.id))
            : prev
        );
      }
    },
    []
  );

  function switchAdminView(nextView: AdminView) {
    setView(nextView);
    if (nextView === "requests") {
      setSeenRequestIds(new Set(requests.map((r) => r.id)));
    } else if (nextView === "inventory") {
      setSeenEquipmentIds(new Set(equipment.map((e) => e.id)));
    } else if (nextView === "members") {
      setSeenMemberIds(
        new Set([
          ...members.map((m) => m.email),
          ...accountRequests.map((a) => a.id),
        ])
      );
    } else if (nextView === "audit") {
      setSeenAuditLogIds(new Set(auditLogs.map((l) => l.id)));
    }
  }

  useEffect(() => {
    const publicJdjsUrl = (process.env.NEXT_PUBLIC_JDJS_BASE_URL ?? "")
      .trim()
      .replace(/\/+$/, "");
    if (!publicJdjsUrl) return;
    let cancelled = false;
    async function loadDirectCatalog() {
      try {
        const res = await fetch(`${publicJdjsUrl}/api/public/catalog`, {
          headers: { Accept: "application/json" },
          credentials: "omit",
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          colleges?: string[];
          courses?: Array<{ id: string; name: string; college: string | null }>;
        };
        if (!cancelled) {
          if (Array.isArray(data.colleges) && data.colleges.length > 0) {
            setCatalogColleges(data.colleges);
          }
          if (Array.isArray(data.courses) && data.courses.length > 0) {
            setCatalogCourses(data.courses);
          }
        }
      } catch {
        // Keep server catalog when direct fetch is unavailable
      }
    }
    void loadDirectCatalog();
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchingAttachmentIdsRef = useRef<Set<string>>(new Set());

  const ensureRequestAttachment = useCallback(async (requestId: string) => {
    if (!requestId || fetchingAttachmentIdsRef.current.has(requestId)) return;
    fetchingAttachmentIdsRef.current.add(requestId);
    try {
      const res = await fetch(
        `/api/admin/requests?attachmentId=${encodeURIComponent(requestId)}`,
        { cache: "no-store", credentials: "same-origin" }
      );
      if (!res.ok) return;
      const payload = (await res.json()) as {
        attachment?: {
          letterFileUrl?: string;
          signedLetterFileUrl?: string;
          adminSignatureUrl?: string;
        };
      };
      const att = payload.attachment;
      if (!att) return;
      setRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? {
                ...r,
                letterFileUrl: att.letterFileUrl ?? r.letterFileUrl,
                signedLetterFileUrl:
                  att.signedLetterFileUrl ?? r.signedLetterFileUrl,
                adminSignatureUrl: att.adminSignatureUrl ?? r.adminSignatureUrl,
              }
            : r
        )
      );
      setSelectedRequest((curr) =>
        curr && curr.id === requestId
          ? {
              ...curr,
              letterFileUrl: att.letterFileUrl ?? curr.letterFileUrl,
              signedLetterFileUrl:
                att.signedLetterFileUrl ?? curr.signedLetterFileUrl,
              adminSignatureUrl: att.adminSignatureUrl ?? curr.adminSignatureUrl,
            }
          : curr
      );
      setPreviewModal((curr) => {
        if (!curr || curr.requestId !== requestId) return curr;
        const resolvedUrl =
          att.signedLetterFileUrl || att.letterFileUrl || curr.url;
        return resolvedUrl
          ? {
              ...curr,
              url: resolvedUrl,
              isImage: resolvedUrl.startsWith("data:image/"),
            }
          : curr;
      });
    } catch {
      // Ignore transient attachment fetch failure
    } finally {
      fetchingAttachmentIdsRef.current.delete(requestId);
    }
  }, []);

  useEffect(() => {
    if (!selectedRequest) return;
    const hasDoc = Boolean(
      selectedRequest.letterFileUrl || selectedRequest.signedLetterFileUrl
    );
    const mayHaveDoc = Boolean(
      selectedRequest.letterFileName ||
        selectedRequest.signedLetterFileName ||
        selectedRequest.approvedAt
    );
    if (!hasDoc && mayHaveDoc) {
      void ensureRequestAttachment(selectedRequest.id);
    }
  }, [selectedRequest, ensureRequestAttachment]);

  useEffect(() => {
    if (!previewModal?.requestId) return;
    const linked = requests.find((r) => r.id === previewModal.requestId);
    const hasDoc = Boolean(
      previewModal.url ||
        linked?.letterFileUrl ||
        linked?.signedLetterFileUrl
    );
    if (!hasDoc) {
      void ensureRequestAttachment(previewModal.requestId);
    }
  }, [previewModal, requests, ensureRequestAttachment]);

  useEffect(() => {
    if (!selectedMember?.email || selectedMember.idCardUrl) return;
    const memberEmail = selectedMember.email;
    let cancelled = false;
    async function loadIdCard() {
      try {
        const res = await fetch(
          `/api/admin/users?email=${encodeURIComponent(memberEmail)}`,
          { cache: "no-store", credentials: "same-origin" }
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { idCardUrl?: string | null };
        if (!cancelled && data.idCardUrl) {
          const url = data.idCardUrl;
          setMembers((prev) =>
            prev.map((m) =>
              m.email.toLowerCase() === memberEmail.toLowerCase()
                ? { ...m, idCardUrl: url }
                : m
            )
          );
          setSelectedMember((curr) =>
            curr && curr.email.toLowerCase() === memberEmail.toLowerCase()
              ? { ...curr, idCardUrl: url }
              : curr
          );
        }
      } catch {
        // Ignore transient ID card fetch failure
      }
    }
    void loadIdCard();
    return () => {
      cancelled = true;
    };
  }, [selectedMember?.email, selectedMember?.idCardUrl]);

  const hasLoadedOverviewRef = useRef(false);
  const [hasLoadedOverview, setHasLoadedOverview] = useState(false);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const loadOverview = useCallback(
    async (options?: { silent?: boolean }) => {
      const maxAttempts = !hasLoadedOverviewRef.current && !options?.silent ? 3 : 1;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          const res = await fetch("/api/admin/overview", { cache: "no-store" });
          if (res.status === 401 || res.status === 403) {
            const result = (await res.json().catch(() => null)) as { error?: string } | null;
            onSessionExpired(result?.error ?? "Sign in to the Admin Console again.");
            setLoading(false);
            return;
          }
          if (!res.ok) {
            const result = (await res.json().catch(() => null)) as { error?: string } | null;
            throw new Error(result?.error ?? "Unable to load admin overview data.");
          }
          const data = (await res.json()) as OverviewResponse;
          hasLoadedOverviewRef.current = true;
          setHasLoadedOverview(true);
          applyOverviewData(data, viewRef.current);
          setNotice((prev) =>
            prev?.type === "error" &&
            prev.message.toLowerCase().includes("overview")
              ? null
              : prev
          );
          setLoading(false);
          return;
        } catch (err) {
          if (attempt < maxAttempts - 1) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
            continue;
          }
          if (!options?.silent && !hasLoadedOverviewRef.current) {
            setNotice({
              type: "error",
              message:
                err instanceof Error && err.message
                  ? err.message
                  : "Unable to load admin overview data.",
            });
          }
        }
      }
      setLoading(false);
    },
    [applyOverviewData, onSessionExpired]
  );

  useEffect(() => {
    let cancelled = false;
    async function init() {
      if (!cancelled) {
        await loadOverview();
      }
    }
    void init();

    const syncIfVisible = () => {
      if (!cancelled && document.visibilityState === "visible") {
        void loadOverview({ silent: true });
      }
    };
    const interval = setInterval(syncIfVisible, 15000);
    window.addEventListener("focus", syncIfVisible);
    document.addEventListener("visibilitychange", syncIfVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", syncIfVisible);
      document.removeEventListener("visibilitychange", syncIfVisible);
    };
  }, [loadOverview]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(getAdminViewStorageKey(admin.email), view);
    } catch {
      // Ignore storage errors
    }
  }, [admin.email, view]);

  useEffect(() => {
    if (!busyId) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [busyId]);

  useEffect(() => {
    if (!notice) return;
    if (notice.type === "error" && !hasLoadedOverviewRef.current) return;
    const timer = setTimeout(() => {
      setNotice(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function handleRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    await loadOverview();
    setIsRefreshing(false);
  }

  function scrollToMembersList() {
    setTimeout(() => {
      membersListRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 40);
  }

  const adminNotifications = useMemo(() => {
    const borrowNotifs = requests
      .filter((r) => r.status === "Pending")
      .map((r) => ({
        id: `req-${r.id}`,
        title: `${r.type} Request · ${r.equipmentName}`,
        subtitle: `${r.borrowerName} (${r.requestCode}) · ${r.startDate} → ${r.dueDate}`,
        targetView: "requests" as AdminView,
      }));
    const accountNotifs = accountRequests
      .filter((r) => r.status === "Pending")
      .map((r) => ({
        id: `acc-${r.id}`,
        title: `${
          r.action === "delete" ? "Deletion" : "Deactivation"
        } Request · ${r.fullName}`,
        subtitle: `${r.email} (${r.requestCode})`,
        targetView: "members" as AdminView,
      }));
    return [...borrowNotifs, ...accountNotifs];
  }, [requests, accountRequests]);

  const unreadAdminNotifCount = useMemo(
    () => adminNotifications.filter((n) => !readAdminNotifIds.has(n.id)).length,
    [adminNotifications, readAdminNotifIds]
  );

  function toggleSidebar() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileMenuOpen((prev) => !prev);
    } else {
      setSidebarHidden((prev) => !prev);
    }
  }

  function openDeclineRequestModal(req: EquipmentRequestItem) {
    setDecliningRequest(req);
    setDeclineReasonText("");
    setDeclineReasonError(null);
  }

  async function handleUpdateRequestStatus(
    requestId: string,
    status: RequestStatus,
    signedDoc?: {
      fileName?: string;
      dataUrl?: string;
      signatureOverlayUrl?: string;
    },
    declineReason?: string
  ): Promise<boolean> {
    setBusyId(requestId);
    setNotice(null);
    try {
      const res = await sendIdempotent<OverviewResponse>(
        "/api/admin/requests",
        "PATCH",
        {
          requestId,
          status,
          approvedBy: admin.fullName,
          adminEmail: admin.email,
          signedLetterFileName: signedDoc?.fileName,
          signedLetterFileUrl: signedDoc?.dataUrl,
          adminSignatureUrl: signedDoc?.signatureOverlayUrl,
          declineReason,
        },
        createIdempotencyKey()
      );
      if (!res.ok) {
        setNotice({
          type: "error",
          message: res.data.error ?? "Failed to update request status.",
        });
        return false;
      }
      applyOverviewData(res.data);
      if (signedDoc) {
        setRequests((prev) =>
          prev.map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  signedLetterFileName:
                    signedDoc.fileName ?? r.signedLetterFileName,
                  signedLetterFileUrl:
                    signedDoc.dataUrl ?? r.signedLetterFileUrl,
                  adminSignatureUrl:
                    signedDoc.signatureOverlayUrl ?? r.adminSignatureUrl,
                }
              : r
          )
        );
        setSelectedRequest((curr) =>
          curr && curr.id === requestId
            ? {
                ...curr,
                signedLetterFileName:
                  signedDoc.fileName ?? curr.signedLetterFileName,
                signedLetterFileUrl:
                  signedDoc.dataUrl ?? curr.signedLetterFileUrl,
                adminSignatureUrl:
                  signedDoc.signatureOverlayUrl ?? curr.adminSignatureUrl,
              }
            : curr
        );
        if (signedDoc.dataUrl) {
          const nextSignedUrl = signedDoc.dataUrl;
          setPreviewModal((curr) =>
            curr && curr.requestId === requestId
              ? {
                  ...curr,
                  url: nextSignedUrl,
                  isImage: nextSignedUrl.startsWith("data:image/"),
                  fileName: signedDoc.fileName ?? curr.fileName,
                }
              : curr
          );
        }
      }
      setNotice({
        type: "success",
        message:
          signedDoc && status === selectedRequest?.status
            ? "Signed document saved."
            : res.data.message ?? `Request updated to ${status}.`,
      });
      return true;
    } catch {
      setNotice({ type: "error", message: "Network error updating request." });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  function openSignatureModal(requestId: string) {
    const request = requests.find((r) => r.id === requestId);
    if (!request) return;
    if (request.letterFileUrl || request.letterFileName) {
      const url = request.signedLetterFileUrl || request.letterFileUrl || "";
      setPreviewDrawMode(
        !(
          request.signedLetterFileUrl ||
          request.adminSignatureUrl ||
          request.signedLetterFileName
        )
      );
      setPreviewModal({
        title: `Request Letter · ${request.requestCode}`,
        subtitle: `${request.borrowerName} — ${request.equipmentName}`,
        url,
        isImage: url.startsWith("data:image/"),
        fileName: request.signedLetterFileName || request.letterFileName,
        requestId: request.id,
      });
      if (!url) {
        void ensureRequestAttachment(request.id);
      }
      return;
    }
    void handleUpdateRequestStatus(request.id, "Approved");
  }

  async function approveWithSignature() {
    if (!signatureModal || !signatureDataUrl) {
      setNotice({ type: "error", message: "Please sign before approving." });
      return;
    }
    await handleUpdateRequestStatus(
      signatureModal.requestId,
      "Approved",
      { signatureOverlayUrl: signatureDataUrl }
    );
    setSignatureModal(null);
    setSignatureDataUrl(null);
  }

  function openAddEquipmentModal(defaultCategory?: string) {
    const resolvedCategory =
      defaultCategory ??
      (invScopeFilter === "Facilities"
        ? "Campus Facilities"
        : invCategoryFilter !== "All" && invCategoryFilter !== "Campus Facilities"
        ? invCategoryFilter
        : EQUIPMENT_CATEGORIES[0]);
    setEditingItem(null);
    setEqName("");
    setEqBrandModel("");
    setEqSerialCode("");
    setEqCategory(resolvedCategory);
    setEqLocation("");
    setEqCondition("Good");
    setEqTotalUnits("1");
    setEqAvailableUnits("1");
    setEqImageUrl("");
    setEqFormError(null);
    setEqModalOpen(true);
  }

  function openEditEquipmentModal(item: EquipmentItem) {
    setEditingItem(item);
    setEqName(item.name);
    setEqBrandModel(item.brandModel);
    setEqSerialCode(item.serialCode);
    setEqCategory(item.category);
    setEqLocation(item.storageLocation);
    setEqCondition(item.condition);
    setEqTotalUnits(String(item.totalUnits));
    setEqAvailableUnits(String(item.availableUnits));
    setEqImageUrl(item.imageUrl ?? "");
    setEqFormError(null);
    setEqModalOpen(true);
  }

  function handleEquipmentImageUpload(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setEqFormError("Please select a valid image file (PNG, JPG, WebP).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setEqFormError("Image file size must be 2 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setEqImageUrl(reader.result);
        setEqFormError(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveEquipment(e: FormEvent) {
    e.preventDefault();
    setEqFormError(null);

    const totalUnits = Number(eqTotalUnits);
    const availableUnits = Number(eqAvailableUnits);

    if (
      eqName.trim().length < 3 ||
      eqBrandModel.trim().length < 2 ||
      eqSerialCode.trim().length < 2
    ) {
      setEqFormError("Name, brand/model, and serial code are required.");
      return;
    }
    if (eqLocation.trim().length < 3) {
      setEqFormError("Storage location is required.");
      return;
    }
    if (!Number.isFinite(totalUnits) || totalUnits < 1) {
      setEqFormError("Total units must be at least 1.");
      return;
    }
    if (
      !Number.isFinite(availableUnits) ||
      availableUnits < 0 ||
      availableUnits > totalUnits
    ) {
      setEqFormError("Available units must be between 0 and total units.");
      return;
    }

    setBusyId(editingItem ? editingItem.id : "new-equipment");
    try {
      const method = editingItem ? "PATCH" : "POST";
      const payload = editingItem
        ? {
            id: editingItem.id,
            name: eqName.trim(),
            brandModel: eqBrandModel.trim(),
            serialCode: eqSerialCode.trim(),
            category: eqCategory,
            storageLocation: eqLocation.trim(),
            condition: eqCondition,
            totalUnits,
            availableUnits,
            imageUrl: eqImageUrl.trim() || null,
            adminName: admin.fullName,
            adminEmail: admin.email,
          }
        : {
            name: eqName.trim(),
            brandModel: eqBrandModel.trim(),
            serialCode: eqSerialCode.trim(),
            category: eqCategory,
            storageLocation: eqLocation.trim(),
            condition: eqCondition,
            totalUnits,
            availableUnits,
            imageUrl: eqImageUrl.trim() || null,
            adminName: admin.fullName,
            adminEmail: admin.email,
          };

      const res = await sendIdempotent<OverviewResponse>(
        "/api/admin/equipment",
        method,
        payload,
        createIdempotencyKey()
      );

      if (!res.ok) {
        setEqFormError(res.data.error ?? "Unable to save equipment.");
        return;
      }

      applyOverviewData(res.data);
      setEqModalOpen(false);
      setNotice({
        type: "success",
        message: res.data.message ?? "Equipment inventory updated.",
      });
    } catch {
      setEqFormError("Network error saving equipment.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteEquipment(item: EquipmentItem) {
    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await sendIdempotent<OverviewResponse>(
        "/api/admin/equipment",
        "DELETE",
        { id: item.id, adminName: admin.fullName, adminEmail: admin.email },
        createIdempotencyKey()
      );
      if (!res.ok) {
        setNotice({
          type: "error",
          message: res.data.error ?? "Failed to remove equipment.",
        });
        return;
      }
      applyOverviewData(res.data);
      setNotice({
        type: "success",
        message: res.data.message ?? `Removed "${item.name}".`,
      });
    } catch {
      setNotice({ type: "error", message: "Network error deleting equipment." });
    } finally {
      setBusyId(null);
    }
  }

  function openDeactivateMemberModal(member: AdminMemberRecord) {
    setDeactivatingMember(member);
    setDeactivateReasons([]);
    setDeactivateNote("");
    setDeactivateError(null);
  }

  async function handleMemberUpdate(
    email: string,
    updates: {
      deactivated?: boolean;
      memberRole?: MemberRole;
      deactivationReasons?: string[];
      deactivationNote?: string;
    }
  ): Promise<boolean> {
    setBusyId(email);
    setNotice(null);
    try {
      const res = await sendIdempotent<OverviewResponse>(
        "/api/admin/users",
        "PATCH",
        {
          email,
          ...updates,
          adminName: admin.fullName,
          adminEmail: admin.email,
        },
        createIdempotencyKey()
      );
      if (!res.ok) {
        setNotice({
          type: "error",
          message: res.data.error ?? "Failed to update member account.",
        });
        return false;
      }
      applyOverviewData(res.data);
      setNotice({
        type: "success",
        message: res.data.message ?? "Member account updated.",
      });
      return true;
    } catch {
      setNotice({ type: "error", message: "Network error updating member." });
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateAccountRequest(
    requestId: string,
    status: "Approved" | "Declined"
  ) {
    setBusyId(requestId);
    setNotice(null);
    try {
      const res = await sendIdempotent<OverviewResponse>(
        "/api/admin/account-requests",
        "PATCH",
        {
          requestId,
          status,
          adminName: admin.fullName,
          adminEmail: admin.email,
        },
        createIdempotencyKey()
      );
      if (!res.ok) {
        setNotice({
          type: "error",
          message: res.data.error ?? "Failed to update account request.",
        });
        return;
      }
      applyOverviewData(res.data);
      setNotice({
        type: "success",
        message: res.data.message ?? `Account request ${status}.`,
      });
    } catch {
      setNotice({
        type: "error",
        message: "Network error updating account request.",
      });
    } finally {
      setBusyId(null);
    }
  }

  // Derived metrics
  const stats = useMemo(() => {
    const totalUnits = equipment.reduce((sum, i) => sum + i.totalUnits, 0);
    const availableUnits = equipment.reduce(
      (sum, i) => sum + i.availableUnits,
      0
    );
    const pendingRequests = requests.filter((r) => r.status === "Pending");
    const approvedRequests = requests.filter((r) => r.status === "Approved");
    const returnedCount = requests.filter((r) => r.status === "Returned").length;
    const declinedCount = requests.filter((r) => r.status === "Declined").length;
    const approvedEquipmentCount = approvedRequests.filter(
      (r) => r.category !== "Campus Facilities"
    ).length;
    const approvedFacilityCount = approvedRequests.filter(
      (r) => r.category === "Campus Facilities"
    ).length;
    const activeMembers = members.filter((m) => !m.deactivated).length;
    const deactivatedMembers = members.filter((m) => m.deactivated).length;

    const categoryBreakdown = EQUIPMENT_CATEGORIES.map((cat) => {
      const items = equipment.filter((i) => i.category === cat);
      const total = items.reduce((s, i) => s + i.totalUnits, 0);
      const avail = items.reduce((s, i) => s + i.availableUnits, 0);
      return {
        category: cat,
        itemCount: items.length,
        totalUnits: total,
        availableUnits: avail,
        borrowedUnits: Math.max(0, total - avail),
      };
    });

    const conditionCounts = {
      Good: equipment.filter((i) => i.condition === "Good").length,
      "Under Maintenance": equipment.filter(
        (i) => i.condition === "Under Maintenance"
      ).length,
      "Needs Repair": equipment.filter((i) => i.condition === "Needs Repair")
        .length,
    };

    const roleCounts = {
      Student: members.filter((m) => (m.memberRole ?? "Student") === "Student")
        .length,
      Faculty: members.filter((m) => m.memberRole === "Faculty").length,
      Staff: members.filter((m) => m.memberRole === "Staff").length,
    };

    const attentionEquipment = equipment.filter(
      (i) =>
        i.condition !== "Good" ||
        (i.category !== "Campus Facilities" &&
          (i.availableUnits === 0 ||
            (i.totalUnits >= 3 && i.availableUnits <= 2)))
    );

    return {
      totalItems: equipment.length,
      totalUnits,
      availableUnits,
      borrowedUnits: Math.max(0, totalUnits - availableUnits),
      pendingCount: pendingRequests.length,
      approvedCount: approvedRequests.length,
      approvedEquipmentCount,
      approvedFacilityCount,
      returnedCount,
      declinedCount,
      pendingRequests,
      approvedRequests,
      attentionEquipment,
      totalMembers: members.length,
      activeMembers,
      deactivatedMembers,
      categoryBreakdown,
      conditionCounts,
      roleCounts,
    };
  }, [equipment, requests, members]);

  const weeklyChartData = useMemo(() => {
    const days: {
      key: string;
      label: string;
      dateLabel: string;
      fullDateLabel: string;
      count: number;
      approved: number;
      items: EquipmentRequestItem[];
    }[] = [];
    const now = new Date();
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(now);
      d.setDate(now.getDate() - offset);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(d.getDate()).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-US", { weekday: "short" });
      const dateLabel = d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
      const fullDateLabel = d.toLocaleDateString("en-US", {
        weekday: "long",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      const matching = requests.filter(
        (r) => r.startDate === iso || r.createdAt.slice(0, 10) === iso
      );
      days.push({
        key: iso,
        label,
        dateLabel,
        fullDateLabel,
        count: matching.length,
        approved: matching.filter((r) => r.status === "Approved").length,
        items: matching,
      });
    }
    return days;
  }, [requests]);

  const threeYearChartData = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const years: {
      year: string;
      label: string;
      count: number;
      returned: number;
      approved: number;
      declined: number;
      pending: number;
      items: EquipmentRequestItem[];
    }[] = [];

    for (let y = nowYear - 3; y <= nowYear; y++) {
      const yearStr = String(y);
      const matching = requests.filter((r) => {
        const reqYear = (r.startDate || r.createdAt || "").slice(0, 4);
        return reqYear === yearStr;
      });
      years.push({
        year: yearStr,
        label: y === nowYear ? `${yearStr} (Now)` : yearStr,
        count: matching.length,
        returned: matching.filter((r) => r.status === "Returned").length,
        approved: matching.filter((r) => r.status === "Approved").length,
        declined: matching.filter((r) => r.status === "Declined").length,
        pending: matching.filter((r) => r.status === "Pending").length,
        items: matching,
      });
    }
    return years;
  }, [requests]);

  const requestYearOptions = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const years = new Set<string>();
    for (let y = nowYear - 3; y <= nowYear; y++) {
      years.add(String(y));
    }
    for (const r of requests) {
      const y = (r.startDate || r.createdAt || "").slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [requests]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (
        auditCategoryFilter !== "All" &&
        log.category !== auditCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        (log.details ?? "").toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditCategoryFilter]);

  function getRequestPhotoUrl(req: EquipmentRequestItem): string {
    const matched = equipment.find((e) => e.id === req.equipmentId);
    const parsedNumericId = parseEquipmentNumericId(
      req.equipmentId,
      matched?.numericId
    );
    return getEquipmentPhotoUrl({
      numericId: parsedNumericId,
      name: req.equipmentName,
      category: req.category,
      imageUrl: matched?.imageUrl,
    });
  }

  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (reqStatusFilter !== "All" && r.status !== reqStatusFilter)
        return false;
      if (reqTypeFilter !== "All" && r.type !== reqTypeFilter) return false;
      if (reqYearFilter !== "All") {
        const reqYear = (r.startDate || r.createdAt || "").slice(0, 4);
        if (reqYear !== reqYearFilter) return false;
      }
      if (!q) return true;
      return (
        r.requestCode.toLowerCase().includes(q) ||
        r.borrowerName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.equipmentName.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });
  }, [requests, reqSearch, reqStatusFilter, reqTypeFilter, reqYearFilter]);

  function exportFilteredRequestsCsv() {
    const escapeCsv = (val: string | undefined | null) => {
      const str = String(val ?? "");
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const headers = [
      "Request Code",
      "Borrower",
      "Email",
      "Type",
      "Equipment / Facility",
      "Category",
      "Location",
      "Start Date",
      "Due Date",
      "Pickup Time",
      "Due Time",
      "Status",
      "Reason",
      "Created At",
    ];
    const rows = filteredRequests.map((r) =>
      [
        r.requestCode,
        r.borrowerName,
        r.email,
        r.type,
        r.equipmentName,
        r.category,
        r.storageLocation,
        r.startDate,
        r.dueDate,
        r.pickupTime ?? "",
        r.dueTime ?? "",
        r.status,
        r.reason ?? "",
        r.createdAt,
      ]
        .map(escapeCsv)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jdjs-requests-${reqYearFilter === "All" ? "3yr-dataset" : reqYearFilter}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const filteredEquipment = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return equipment.filter((item) => {
      if (
        invScopeFilter === "Equipment" &&
        item.category === "Campus Facilities"
      ) {
        return false;
      }
      if (
        invScopeFilter === "Facilities" &&
        item.category !== "Campus Facilities"
      ) {
        return false;
      }
      if (invCategoryFilter !== "All" && item.category !== invCategoryFilter) {
        return false;
      }
      if (
        invConditionFilter !== "All" &&
        item.condition !== invConditionFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.brandModel.toLowerCase().includes(q) ||
        item.serialCode.toLowerCase().includes(q) ||
        item.storageLocation.toLowerCase().includes(q)
      );
    });
  }, [equipment, invSearch, invScopeFilter, invCategoryFilter, invConditionFilter]);

  const memberCourseOptions = useMemo(() => {
    const courses = new Set<string>();
    for (const c of catalogCourses) {
      const name = (c.name ?? "").trim();
      if (name) courses.add(name);
    }
    for (const col of catalogColleges) {
      const name = col.trim();
      if (name) courses.add(name);
    }
    for (const dept of USER_UI_FACULTY_DEPARTMENTS) {
      courses.add(dept);
    }
    for (const m of members) {
      const c = (m.course ?? "").trim();
      if (c) courses.add(c);
    }
    return Array.from(courses).sort((a, b) => a.localeCompare(b));
  }, [members, catalogCourses, catalogColleges]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (memberStatusFilter === "Active" && m.deactivated) return false;
      if (memberStatusFilter === "Deactivated" && !m.deactivated) return false;
      if (
        memberRoleFilter !== "All" &&
        (m.memberRole ?? "Student") !== memberRoleFilter
      ) {
        return false;
      }
      if (
        memberCourseFilter !== "All" &&
        (m.course ?? "").trim() !== memberCourseFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.memberId ?? "").toLowerCase().includes(q) ||
        (m.memberRole ?? "").toLowerCase().includes(q) ||
        (m.course ?? "").toLowerCase().includes(q)
      );
    });
  }, [
    members,
    memberSearch,
    memberStatusFilter,
    memberRoleFilter,
    memberCourseFilter,
  ]);

  const unseenRequestsCount = useMemo(
    () =>
      requests.filter((r) => r.status === "Pending" && !seenRequestIds.has(r.id))
        .length,
    [requests, seenRequestIds]
  );
  const unseenInventoryCount = useMemo(
    () => equipment.filter((e) => !seenEquipmentIds.has(e.id)).length,
    [equipment, seenEquipmentIds]
  );
  const unseenMembersCount = useMemo(
    () =>
      members.filter((m) => !seenMemberIds.has(m.email)).length +
      accountRequests.filter(
        (a) => a.status === "Pending" && !seenMemberIds.has(a.id)
      ).length,
    [members, accountRequests, seenMemberIds]
  );
  const unseenAuditCount = useMemo(
    () => auditLogs.filter((l) => !seenAuditLogIds.has(l.id)).length,
    [auditLogs, seenAuditLogIds]
  );

  const navItems: { id: AdminView; label: string; badge?: number }[] = [
    { id: "overview", label: "Dashboard" },
    {
      id: "requests",
      label: "Borrow Requests",
      badge: unseenRequestsCount > 0 ? unseenRequestsCount : undefined,
    },
    {
      id: "borrowed",
      label: "Currently Borrowed",
      badge: stats.approvedCount > 0 ? stats.approvedCount : undefined,
    },
    {
      id: "inventory",
      label: "Equipment & Facilities",
      badge: unseenInventoryCount > 0 ? unseenInventoryCount : undefined,
    },
    {
      id: "members",
      label: "Members & Accounts",
      badge: unseenMembersCount > 0 ? unseenMembersCount : undefined,
    },
    {
      id: "audit",
      label: "Audit Logs",
      badge: unseenAuditCount > 0 ? unseenAuditCount : undefined,
    },
  ];

  const headerTitle =
    view === "overview"
      ? "Dashboard"
      : view === "requests"
      ? "Borrow Requests"
      : view === "borrowed"
      ? "Currently Borrowed"
      : view === "inventory"
      ? "Equipment & Facilities"
      : view === "members"
      ? "Members & Accounts"
      : "Audit Logs";

  return (
    <div className="fixed inset-0 z-20 flex h-screen w-full overflow-hidden bg-white text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Deep Navy Sidebar matching User UI */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col justify-between bg-[#111c2d] text-slate-200 transition-all duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarHidden ? "lg:-ml-64" : "lg:ml-0"}`}
      >
        <div>
          <div className="flex items-center gap-3 border-b border-white/8 px-5 py-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#0c1422] p-1">
              <Image
                src="/images/jdjs-logo.png"
                alt="JDJS University Crest"
                width={32}
                height={32}
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wider text-white uppercase">
                JDJS University
              </p>
              <p className="text-[10px] font-semibold leading-tight tracking-[0.14em] text-[#dca03a] uppercase">
                Admin Console
              </p>
            </div>
          </div>

          {/* Admin Identity Block */}
          <div className="border-b border-white/8 px-5 py-4">
            <p className="text-[10px] font-semibold tracking-[0.16em] text-slate-400 uppercase">
              Administrator
            </p>
            <p className="mt-1 truncate text-sm font-bold text-white">
              {admin.fullName}
            </p>
            <p className="mt-0.5 truncate text-xs font-medium text-[#dca03a]">
              {admin.department}
            </p>
          </div>

          <nav aria-label="Admin navigation" className="mt-4 space-y-1.5 px-3">
            {navItems.map((item) => {
              const isActive = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    switchAdminView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-sm transition ${
                    isActive
                      ? "bg-[#dca03a] font-bold text-[#141926] shadow-md shadow-[#dca03a]/20"
                      : "font-medium text-slate-300 hover:bg-white/6 hover:text-white"
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.badge === "number" && item.badge > 0 && (
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold ${
                        isActive
                          ? "bg-[#141926] text-[#dca03a]"
                          : "bg-[#dca03a] text-[#141926]"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Log Out */}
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
        {/* White Translucent Top Bar matching User UI */}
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

            <h1 className="shrink-0 text-base font-bold text-slate-900">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={handleRefresh}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-70"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                />
              </svg>
              <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
            </button>

            {view === "inventory" && (
              <button
                type="button"
                onClick={() => openAddEquipmentModal()}
                className="cursor-pointer rounded-xl bg-[#dca03a] px-3.5 py-1.5 text-xs font-bold text-[#141926] shadow-xs transition hover:bg-[#c78d28]"
              >
                {invScopeFilter === "Facilities"
                  ? "+ Add Facility"
                  : "+ Add Equipment"}
              </button>
            )}

            <button
              type="button"
              aria-label="Admin Notifications"
              aria-expanded={notificationsOpen}
              onClick={() => {
                setReadAdminNotifIds(
                  new Set(adminNotifications.map((n) => n.id))
                );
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
              {unreadAdminNotifCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
                  {unreadAdminNotifCount}
                </span>
              )}
            </button>

            <span className="hidden text-xs font-medium text-slate-700 sm:inline">
              Welcome, {admin.fullName}
            </span>

            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#111c2d] text-xs font-bold text-[#dca03a] ring-1 ring-slate-200">
              {getInitials(admin.fullName)}
            </div>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main
          ref={mainRef}
          className="relative z-10 flex-1 overflow-y-auto scroll-smooth bg-white p-4 sm:p-7"
        >
          {notice && (
            <div
              role="status"
              aria-live="polite"
              className={`mb-5 flex items-center justify-between rounded-xl border px-4 py-3 text-sm shadow-xs ${
                notice.type === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
            >
              <span>{notice.message}</span>
              <div className="ml-4 flex shrink-0 items-center gap-3">
                {notice.type === "error" && !hasLoadedOverview && (
                  <button
                    type="button"
                    onClick={() => {
                      setLoading(true);
                      void loadOverview();
                    }}
                    className="cursor-pointer rounded-lg bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-800"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="cursor-pointer text-xs font-semibold opacity-70 hover:opacity-100"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200/80 bg-white/95 text-sm text-slate-500 shadow-xs">
              Loading JDJS Admin Console...
            </div>
          ) : (
            <div className="mx-auto max-w-6xl space-y-6">
              {/* OVERVIEW VIEW */}
              {view === "overview" && (
                <div className="space-y-6">
                  {/* Deep Navy + Gold Hero Banner matching User UI */}
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-l-4 border-[#dca03a] bg-[#111c2d] px-6 py-5 text-white shadow-md">
                    <div>
                      <p className="text-[11px] font-bold tracking-[0.16em] text-[#dca03a] uppercase">
                        JDJS Equipment Control Console
                      </p>
                      <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
                        Welcome, {admin.fullName}!
                      </h2>
                      <p className="mt-1 text-xs text-slate-300">
                        Review pending borrow requests, manage campus equipment
                        inventory, and oversee member accounts.
                      </p>
                    </div>
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold text-emerald-300">
                      {admin.department}
                    </span>
                  </div>

                  {/* Quick CTA Buttons matching User UI */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setView("requests")}
                      className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#dca03a] px-6 py-4 text-sm font-bold text-[#141926] shadow-md shadow-[#dca03a]/20 transition hover:bg-[#c78d28]"
                    >
                      <span>Review Borrow Requests ({stats.pendingCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setView("inventory");
                        openAddEquipmentModal();
                      }}
                      className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#111c2d] px-6 py-4 text-sm font-bold text-[#dca03a] shadow-md transition hover:bg-[#192840]"
                    >
                      <span>+ Add New Equipment</span>
                    </button>
                  </div>

                  {/* KPI Cards (Clickable) */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => {
                        setReqStatusFilter("Pending");
                        setReqTypeFilter("All");
                        setView("requests");
                      }}
                      className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xs transition hover:border-[#dca03a] hover:shadow-md"
                    >
                      <p className="text-xs font-semibold tracking-wider text-[#b57917] uppercase">
                        Pending Approvals
                      </p>
                      <p className="mt-2 text-3xl font-bold text-slate-900">
                        {stats.pendingCount}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {stats.approvedCount} currently out on borrow
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInvScopeFilter("All");
                        setInvCategoryFilter("All");
                        setInvConditionFilter("All");
                        setView("inventory");
                      }}
                      className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xs transition hover:border-[#dca03a] hover:shadow-md"
                    >
                      <p className="text-xs font-semibold tracking-wider text-[#b57917] uppercase">
                        Available Units
                      </p>
                      <p className="mt-2 text-3xl font-bold text-slate-900">
                        {stats.availableUnits}
                        <span className="text-base font-medium text-slate-400">
                          {" "}
                          / {stats.totalUnits}
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Across {stats.totalItems} cataloged items
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setBorrowedSearch("");
                        setBorrowedScopeFilter("All");
                        setView("borrowed");
                      }}
                      className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xs transition hover:border-[#dca03a] hover:shadow-md"
                    >
                      <p className="text-xs font-semibold tracking-wider text-[#b57917] uppercase">
                        Currently Borrowed
                      </p>
                      <p className="mt-2 text-3xl font-bold text-slate-900">
                        {stats.approvedCount}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {stats.approvedEquipmentCount} equipment &middot;{" "}
                        {stats.approvedFacilityCount} facilities
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInvScopeFilter("All");
                        setInvCategoryFilter("All");
                        setInvConditionFilter(
                          stats.conditionCounts["Under Maintenance"] > 0
                            ? "Under Maintenance"
                            : stats.conditionCounts["Needs Repair"] > 0
                            ? "Needs Repair"
                            : "All"
                        );
                        setView("inventory");
                      }}
                      className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-xs transition hover:border-[#dca03a] hover:shadow-md"
                    >
                      <p className="text-xs font-semibold tracking-wider text-[#b57917] uppercase">
                        Equipment Health
                      </p>
                      <p className="mt-2 text-3xl font-bold text-slate-900">
                        {stats.conditionCounts.Good}
                        <span className="ml-1.5 text-xs font-semibold text-emerald-600">
                          Good
                        </span>
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {stats.conditionCounts["Under Maintenance"]} Maint. &middot;{" "}
                        {stats.conditionCounts["Needs Repair"]} Repair
                      </p>
                    </button>
                  </div>

                  {/* Monitoring Graphs */}
                  {(() => {
                    const maxWeekly = Math.max(
                      1,
                      ...weeklyChartData.map((d) => d.count)
                    );
                    const maxThreeYear = Math.max(
                      1,
                      ...threeYearChartData.map((d) => d.count)
                    );
                    const maxCategory = Math.max(
                      1,
                      ...stats.categoryBreakdown.map((c) => c.totalUnits)
                    );
                    const totalReqs = Math.max(1, requests.length);
                    const pendingPct = (stats.pendingCount / totalReqs) * 100;
                    const approvedPct = (stats.approvedCount / totalReqs) * 100;
                    const returnedPct = (stats.returnedCount / totalReqs) * 100;
                    const declinedPct = (stats.declinedCount / totalReqs) * 100;
                    const utilizationPct =
                      stats.totalUnits > 0
                        ? Math.round(
                            (stats.borrowedUnits / stats.totalUnits) * 100
                          )
                        : 0;
                    const radius = 52;
                    const circumference = 2 * Math.PI * radius;
                    const segPending = (pendingPct / 100) * circumference;
                    const segApproved = (approvedPct / 100) * circumference;
                    const segReturned = (returnedPct / 100) * circumference;
                    const segDeclined = (declinedPct / 100) * circumference;

                    return (
                      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
                        {/* Bar Chart: 7-Day Activity or Category Utilization */}
                        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                            <div>
                              <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                                Monitoring Analytics
                              </p>
                              <h3 className="text-sm font-bold text-slate-900">
                                {graphMode === "weekly"
                                  ? "7-Day Borrow & Facility Activity"
                                  : graphMode === "history"
                                  ? "3-Year Dataset (3 Years Ago to Now)"
                                  : graphMode === "category"
                                  ? "Inventory Units by Category"
                                  : "Needs Repair & Maintenance by Category"}
                              </h3>
                            </div>
                            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-[11px] font-semibold">
                              <button
                                type="button"
                                onClick={() => setGraphMode("weekly")}
                                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                  graphMode === "weekly"
                                    ? "bg-[#111c2d] text-[#dca03a] shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                7-Day Trend
                              </button>
                              <button
                                type="button"
                                onClick={() => setGraphMode("history")}
                                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                  graphMode === "history"
                                    ? "bg-[#111c2d] text-[#dca03a] shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                3-Year Dataset
                              </button>
                              <button
                                type="button"
                                onClick={() => setGraphMode("category")}
                                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                  graphMode === "category"
                                    ? "bg-[#111c2d] text-[#dca03a] shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                By Category
                              </button>
                              <button
                                type="button"
                                onClick={() => setGraphMode("repair")}
                                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                  graphMode === "repair"
                                    ? "bg-rose-600 text-white shadow-xs"
                                    : "text-slate-600 hover:text-slate-900"
                                }`}
                              >
                                Needs Repair ({stats.conditionCounts["Needs Repair"]})
                              </button>
                            </div>
                          </div>

                          {graphMode === "weekly" ? (
                            <div className="mt-2">
                              <div className="flex h-48 items-end justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3 pt-6 pb-3 sm:px-4">
                                {weeklyChartData.map((bar) => {
                                  const heightPct =
                                    bar.count > 0
                                      ? Math.max(
                                          14,
                                          Math.round(
                                            (bar.count / maxWeekly) * 100
                                          )
                                        )
                                      : 6;
                                  const isSelected = selectedChartDate === bar.key;
                                  return (
                                    <button
                                      key={bar.key}
                                      type="button"
                                      onClick={() =>
                                        setSelectedChartDate((prev) =>
                                          prev === bar.key ? null : bar.key
                                        )
                                      }
                                      title={`${bar.fullDateLabel}: ${bar.count} request(s)`}
                                      className={`group relative flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1 rounded-xl px-1 py-1 transition ${
                                        isSelected
                                          ? "bg-[#fef7e6] ring-2 ring-[#dca03a]"
                                          : "hover:bg-white/80"
                                      }`}
                                    >
                                      <span className="text-[10px] font-bold text-slate-700">
                                        {bar.count}
                                      </span>
                                      <div className="flex h-28 w-full max-w-[34px] items-end justify-center rounded-t-lg bg-slate-200/60 p-0.5">
                                        <div
                                          style={{ height: `${heightPct}%` }}
                                          className={`w-full rounded-md transition-all duration-300 ${
                                            bar.count > 0
                                              ? "bg-gradient-to-t from-[#111c2d] to-[#dca03a] group-hover:brightness-110"
                                              : "bg-slate-300/70"
                                          }`}
                                        />
                                      </div>
                                      <span className="text-[11px] font-semibold text-slate-700">
                                        {bar.label}
                                      </span>
                                      <span className="text-[10px] font-medium text-slate-400">
                                        {bar.dateLabel}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              {(() => {
                                const activeDay = selectedChartDate
                                  ? weeklyChartData.find(
                                      (d) => d.key === selectedChartDate
                                    )
                                  : null;
                                if (!activeDay) return null;
                                return (
                                  <div className="mt-3 rounded-xl border border-[#dca03a]/40 bg-[#fef7e6]/45 p-3">
                                    <div className="flex items-center justify-between gap-2 pb-2">
                                      <p className="text-xs font-bold text-slate-900">
                                        {activeDay.fullDateLabel} ({activeDay.count}{" "}
                                        {activeDay.count === 1
                                          ? "request"
                                          : "requests"}
                                        )
                                      </p>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedChartDate(null)}
                                        className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-slate-900"
                                      >
                                        Close
                                      </button>
                                    </div>
                                    {activeDay.items.length === 0 ? (
                                      <p className="text-[11px] text-slate-500">
                                        No borrow or facility requests on this date.
                                      </p>
                                    ) : (
                                      <div className="space-y-1.5">
                                        {activeDay.items.map((r) => (
                                          <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => setSelectedRequest(r)}
                                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs transition hover:border-[#dca03a]"
                                          >
                                            <div className="min-w-0">
                                              <span className="font-mono font-bold text-[#b57917]">
                                                {r.requestCode}
                                              </span>{" "}
                                              <span className="font-semibold text-slate-900">
                                                {r.equipmentName}
                                              </span>{" "}
                                              <span className="text-[11px] text-slate-500">
                                                &middot; {r.borrowerName}
                                              </span>
                                            </div>
                                            <span
                                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                                                r.status
                                              )}`}
                                            >
                                              {r.status}
                                            </span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                                <span>
                                  Total requests logged:{" "}
                                  <strong className="text-slate-800">
                                    {requests.length}
                                  </strong>
                                </span>
                                <span>
                                  Active currently borrowed:{" "}
                                  <strong className="text-emerald-700">
                                    {stats.approvedCount}
                                  </strong>
                                </span>
                              </div>
                            </div>
                          ) : graphMode === "history" ? (
                            <div className="mt-2">
                              <div className="flex h-48 items-end justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-4 pt-6 pb-3 sm:px-6">
                                {threeYearChartData.map((bar) => {
                                  const heightPct =
                                    bar.count > 0
                                      ? Math.max(
                                          14,
                                          Math.round(
                                            (bar.count / maxThreeYear) * 100
                                          )
                                        )
                                      : 6;
                                  const isSelected =
                                    selectedHistoryYear === bar.year;
                                  return (
                                    <button
                                      key={bar.year}
                                      type="button"
                                      onClick={() =>
                                        setSelectedHistoryYear((prev) =>
                                          prev === bar.year ? null : bar.year
                                        )
                                      }
                                      title={`${bar.year}: ${bar.count} request(s)`}
                                      className={`group relative flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1 rounded-xl px-2 py-1 transition ${
                                        isSelected
                                          ? "bg-[#fef7e6] ring-2 ring-[#dca03a]"
                                          : "hover:bg-white/80"
                                      }`}
                                    >
                                      <span className="text-[11px] font-bold text-slate-800">
                                        {bar.count}
                                      </span>
                                      <div className="flex h-28 w-full max-w-[46px] items-end justify-center rounded-t-lg bg-slate-200/60 p-0.5">
                                        <div
                                          style={{ height: `${heightPct}%` }}
                                          className={`w-full rounded-md transition-all duration-300 ${
                                            bar.count > 0
                                              ? "bg-gradient-to-t from-[#111c2d] to-[#dca03a] group-hover:brightness-110"
                                              : "bg-slate-300/70"
                                          }`}
                                        />
                                      </div>
                                      <span className="text-xs font-bold text-slate-800">
                                        {bar.label}
                                      </span>
                                      <span className="text-[10px] font-medium text-slate-500">
                                        {bar.returned} ret · {bar.declined} dec
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              {(() => {
                                const activeYear = selectedHistoryYear
                                  ? threeYearChartData.find(
                                      (d) => d.year === selectedHistoryYear
                                    )
                                  : null;
                                if (!activeYear) return null;
                                return (
                                  <div className="mt-3 rounded-xl border border-[#dca03a]/40 bg-[#fef7e6]/45 p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                                      <p className="text-xs font-bold text-slate-900">
                                        {activeYear.year} Dataset ({activeYear.count}{" "}
                                        {activeYear.count === 1
                                          ? "request"
                                          : "requests"}
                                        )
                                      </p>
                                      <div className="flex items-center gap-3">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setReqYearFilter(activeYear.year);
                                            setReqStatusFilter("All");
                                            setView("requests");
                                          }}
                                          className="cursor-pointer text-[11px] font-bold text-[#b57917] hover:underline"
                                        >
                                          View all in Borrow Requests &rarr;
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSelectedHistoryYear(null)
                                          }
                                          className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-slate-900"
                                        >
                                          Close
                                        </button>
                                      </div>
                                    </div>
                                    {activeYear.items.length === 0 ? (
                                      <p className="text-[11px] text-slate-500">
                                        No borrow or facility requests recorded in{" "}
                                        {activeYear.year}.
                                      </p>
                                    ) : (
                                      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                                        {activeYear.items.slice(0, 12).map((r) => (
                                          <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => setSelectedRequest(r)}
                                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs transition hover:border-[#dca03a]"
                                          >
                                            <div className="min-w-0">
                                              <span className="font-mono font-bold text-[#b57917]">
                                                {r.requestCode}
                                              </span>{" "}
                                              <span className="font-semibold text-slate-900">
                                                {r.equipmentName}
                                              </span>{" "}
                                              <span className="text-[11px] text-slate-500">
                                                &middot; {r.borrowerName} ({r.startDate})
                                              </span>
                                            </div>
                                            <span
                                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                                                r.status
                                              )}`}
                                            >
                                              {r.status}
                                            </span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}

                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                                <span>
                                  3-year records loaded:{" "}
                                  <strong className="text-slate-800">
                                    {threeYearChartData.reduce(
                                      (acc, y) => acc + y.count,
                                      0
                                    )}
                                  </strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={exportFilteredRequestsCsv}
                                  className="cursor-pointer font-semibold text-[#b57917] hover:underline"
                                >
                                  Export CSV Dataset
                                </button>
                              </div>
                            </div>
                          ) : graphMode === "category" ? (
                            <div className="mt-2 space-y-2">
                              {stats.categoryBreakdown.map((cat) => {
                                const totalPct = Math.round(
                                  (cat.totalUnits / maxCategory) * 100
                                );
                                const availPct =
                                  cat.totalUnits > 0
                                    ? Math.round(
                                        (cat.availableUnits / cat.totalUnits) *
                                          100
                                      )
                                    : 0;
                                return (
                                  <button
                                    key={cat.category}
                                    type="button"
                                    onClick={() => {
                                      setInvScopeFilter("All");
                                      setInvCategoryFilter(cat.category);
                                      setInvConditionFilter("All");
                                      setView("inventory");
                                    }}
                                    className="block w-full cursor-pointer space-y-1 rounded-lg px-2 py-1 text-left transition hover:bg-slate-50"
                                  >
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="font-semibold text-slate-700">
                                        {cat.category}
                                      </span>
                                      <span className="text-slate-500">
                                        {cat.availableUnits}/{cat.totalUnits}{" "}
                                        avail. ({cat.borrowedUnits} out)
                                      </span>
                                    </div>
                                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                                      <div
                                        style={{ width: `${totalPct}%` }}
                                        className="flex h-full overflow-hidden rounded-full bg-[#dca03a]"
                                      >
                                        <div
                                          style={{ width: `${availPct}%` }}
                                          className="h-full bg-[#111c2d]"
                                        />
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="mt-2 space-y-2">
                              {EQUIPMENT_CATEGORIES.map((cat) => {
                                const catItems = equipment.filter(
                                  (i) => i.category === cat
                                );
                                const repairCount = catItems.filter(
                                  (i) => i.condition === "Needs Repair"
                                ).length;
                                const maintCount = catItems.filter(
                                  (i) => i.condition === "Under Maintenance"
                                ).length;
                                const flagged = repairCount + maintCount;
                                const pct =
                                  catItems.length > 0
                                    ? Math.round((flagged / catItems.length) * 100)
                                    : 0;
                                return (
                                  <button
                                    key={cat}
                                    type="button"
                                    onClick={() => {
                                      setInvScopeFilter("All");
                                      setInvCategoryFilter(cat);
                                      setInvConditionFilter(
                                        repairCount > 0
                                          ? "Needs Repair"
                                          : maintCount > 0
                                          ? "Under Maintenance"
                                          : "All"
                                      );
                                      setView("inventory");
                                    }}
                                    className="block w-full cursor-pointer space-y-1 rounded-lg px-2 py-1 text-left transition hover:bg-slate-50"
                                  >
                                    <div className="flex items-center justify-between text-[11px]">
                                      <span className="font-semibold text-slate-700">
                                        {cat}
                                      </span>
                                      <span className="text-slate-500">
                                        <strong className="text-rose-600">
                                          {repairCount} repair
                                        </strong>{" "}
                                        &middot;{" "}
                                        <strong className="text-amber-700">
                                          {maintCount} maint.
                                        </strong>{" "}
                                        ({catItems.length} total)
                                      </span>
                                    </div>
                                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                                      <div
                                        style={{
                                          width: `${Math.max(
                                            flagged > 0 ? 8 : 0,
                                            pct
                                          )}%`,
                                        }}
                                        className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-500 transition-all duration-300"
                                      />
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </section>

                        {/* Donut Chart: Request Status Breakdown & Unit Utilization */}
                        <section className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-2">
                          <div>
                            <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                              Status Overview
                            </p>
                            <h3 className="text-sm font-bold text-slate-900">
                              Request Distribution
                            </h3>
                          </div>

                          <div className="my-4 flex flex-wrap items-center justify-center gap-5">
                            <div className="relative flex h-32 w-32 items-center justify-center">
                              <svg
                                viewBox="0 0 130 130"
                                className="h-full w-full -rotate-90"
                              >
                                <circle
                                  cx="65"
                                  cy="65"
                                  r={radius}
                                  fill="transparent"
                                  stroke="#e2e8f0"
                                  strokeWidth="14"
                                />
                                {requests.length > 0 && (
                                  <>
                                    <circle
                                      cx="65"
                                      cy="65"
                                      r={radius}
                                      fill="transparent"
                                      stroke="#f59e0b"
                                      strokeWidth="14"
                                      strokeDasharray={`${segPending} ${circumference}`}
                                      strokeDashoffset={0}
                                    />
                                    <circle
                                      cx="65"
                                      cy="65"
                                      r={radius}
                                      fill="transparent"
                                      stroke="#10b981"
                                      strokeWidth="14"
                                      strokeDasharray={`${segApproved} ${circumference}`}
                                      strokeDashoffset={-segPending}
                                    />
                                    <circle
                                      cx="65"
                                      cy="65"
                                      r={radius}
                                      fill="transparent"
                                      stroke="#0ea5e9"
                                      strokeWidth="14"
                                      strokeDasharray={`${segReturned} ${circumference}`}
                                      strokeDashoffset={-(segPending + segApproved)}
                                    />
                                    <circle
                                      cx="65"
                                      cy="65"
                                      r={radius}
                                      fill="transparent"
                                      stroke="#f43f5e"
                                      strokeWidth="14"
                                      strokeDasharray={`${segDeclined} ${circumference}`}
                                      strokeDashoffset={
                                        -(segPending + segApproved + segReturned)
                                      }
                                    />
                                  </>
                                )}
                              </svg>
                              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                                <span className="text-xl font-bold text-slate-900">
                                  {requests.length}
                                </span>
                                <span className="text-[10px] font-medium text-slate-500">
                                  Total
                                </span>
                              </div>
                            </div>

                            <div className="space-y-1.5 text-xs">
                              <div className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                                <span className="text-slate-600">Pending:</span>
                                <strong className="text-slate-900">
                                  {stats.pendingCount}
                                </strong>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                                <span className="text-slate-600">
                                  Borrowed:
                                </span>
                                <strong className="text-slate-900">
                                  {stats.approvedCount}
                                </strong>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                                <span className="text-slate-600">
                                  Returned:
                                </span>
                                <strong className="text-slate-900">
                                  {stats.returnedCount}
                                </strong>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                                <span className="text-slate-600">
                                  Declined:
                                </span>
                                <strong className="text-slate-900">
                                  {stats.declinedCount}
                                </strong>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                            <div className="flex items-center justify-between font-semibold text-slate-700">
                              <span>Unit Utilization Rate</span>
                              <span className="text-[#b57917]">
                                {utilizationPct}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                style={{ width: `${utilizationPct}%` }}
                                className="h-full rounded-full bg-gradient-to-r from-[#111c2d] to-[#dca03a]"
                              />
                            </div>
                          </div>
                        </section>
                      </div>
                    );
                  })()}

                  {/* Needs Repair & Maintenance Analytics */}
                  {(() => {
                    const totalEq = Math.max(1, equipment.length);
                    const goodCount = stats.conditionCounts.Good;
                    const maintCount = stats.conditionCounts["Under Maintenance"];
                    const repairCount = stats.conditionCounts["Needs Repair"];
                    const goodPct = Math.round((goodCount / totalEq) * 100);
                    const maintPct = Math.round((maintCount / totalEq) * 100);
                    const repairPct = Math.round((repairCount / totalEq) * 100);
                    const flaggedItems = equipment.filter(
                      (i) =>
                        i.condition === "Needs Repair" ||
                        i.condition === "Under Maintenance"
                    );

                    return (
                      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
                        <section className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-2">
                          <div>
                            <p className="text-[11px] font-bold tracking-wider text-rose-600 uppercase">
                              Condition Analytics
                            </p>
                            <h3 className="text-sm font-bold text-slate-900">
                              Needs Repair &amp; Health Breakdown
                            </h3>
                            <p className="mt-1 text-xs text-slate-500">
                              Real-time repair and maintenance status across{" "}
                              {equipment.length} cataloged items.
                            </p>
                          </div>

                          <div className="my-4 space-y-3">
                            <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
                              {goodPct > 0 && (
                                <div
                                  style={{ width: `${goodPct}%` }}
                                  title={`Good: ${goodCount} (${goodPct}%)`}
                                  className="h-full bg-emerald-500"
                                />
                              )}
                              {maintPct > 0 && (
                                <div
                                  style={{ width: `${maintPct}%` }}
                                  title={`Under Maintenance: ${maintCount} (${maintPct}%)`}
                                  className="h-full bg-amber-500"
                                />
                              )}
                              {repairPct > 0 && (
                                <div
                                  style={{ width: `${repairPct}%` }}
                                  title={`Needs Repair: ${repairCount} (${repairPct}%)`}
                                  className="h-full bg-rose-500"
                                />
                              )}
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-center text-xs">
                              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                                <p className="text-[10px] font-bold text-emerald-700 uppercase">
                                  Good
                                </p>
                                <p className="mt-0.5 text-lg font-bold text-slate-900">
                                  {goodCount}
                                </p>
                                <p className="text-[10px] text-emerald-700">
                                  {goodPct}%
                                </p>
                              </div>
                              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
                                <p className="text-[10px] font-bold text-amber-800 uppercase">
                                  Maint.
                                </p>
                                <p className="mt-0.5 text-lg font-bold text-slate-900">
                                  {maintCount}
                                </p>
                                <p className="text-[10px] text-amber-800">
                                  {maintPct}%
                                </p>
                              </div>
                              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-2.5">
                                <p className="text-[10px] font-bold text-rose-700 uppercase">
                                  Needs Repair
                                </p>
                                <p className="mt-0.5 text-lg font-bold text-rose-700">
                                  {repairCount}
                                </p>
                                <p className="text-[10px] text-rose-700">
                                  {repairPct}%
                                </p>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setInvScopeFilter("All");
                              setInvCategoryFilter("All");
                              setInvConditionFilter("Needs Repair");
                              setView("inventory");
                            }}
                            className="w-full cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                          >
                            Filter Needs Repair in Inventory &rarr;
                          </button>
                        </section>

                        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-3">
                          <div className="flex items-center justify-between pb-3">
                            <div>
                              <p className="text-[11px] font-bold tracking-wider text-rose-600 uppercase">
                                Repair Queue
                              </p>
                              <h3 className="text-sm font-bold text-slate-900">
                                Items Needing Repair or Maintenance (
                                {flaggedItems.length})
                              </h3>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setInvScopeFilter("All");
                                setInvCategoryFilter("All");
                                setInvConditionFilter("Needs Repair");
                                setView("inventory");
                              }}
                              className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                            >
                              Manage Inventory
                            </button>
                          </div>

                          {flaggedItems.length === 0 ? (
                            <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 text-center text-xs font-medium text-emerald-800">
                              All equipment and facilities are in Good condition!
                            </div>
                          ) : (
                            <div className="mt-2 space-y-2.5">
                              {flaggedItems.slice(0, 5).map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => setSelectedEquipment(item)}
                                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-[#dca03a] hover:bg-[#fef7e6]/40"
                                >
                                  <div className="flex min-w-0 items-center gap-3">
                                    <img
                                      src={getEquipmentPhotoUrl(item)}
                                      alt={item.name}
                                      className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                                    />
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-bold text-slate-900">
                                        {item.name}{" "}
                                        <span className="font-mono text-[11px] font-semibold text-[#b57917]">
                                          ({item.serialCode})
                                        </span>
                                      </p>
                                      <p className="truncate text-[11px] text-slate-500">
                                        {item.category} &middot;{" "}
                                        {item.storageLocation}
                                      </p>
                                    </div>
                                  </div>
                                  <span
                                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${conditionBadgeClass(
                                      item.condition
                                    )}`}
                                  >
                                    {item.condition}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </section>
                      </div>
                    );
                  })()}

                  {/* Pending Queue + Lab Breakdown */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
                    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-3">
                      <div className="flex items-center justify-between pb-3">
                        <div>
                          <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                            Approval Queue
                          </p>
                          <h3 className="text-sm font-bold text-slate-900">
                            Pending Borrow &amp; Reserve Requests
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setView("requests")}
                          className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                        >
                          View All ({requests.length})
                        </button>
                      </div>

                      {stats.pendingRequests.length === 0 ? (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                          No pending borrow or reserve requests right now.
                        </div>
                      ) : (
                        <div className="mt-2 space-y-3">
                          {stats.pendingRequests.slice(0, 5).map((req) => (
                            <div
                              key={req.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedRequest(req)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedRequest(req);
                                }
                              }}
                              className="flex cursor-pointer flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-[#dca03a] hover:bg-white sm:flex-row sm:items-center"
                            >
                              <div className="flex min-w-0 items-start gap-3">
                                <img
                                  src={getRequestPhotoUrl(req)}
                                  alt={req.equipmentName}
                                  className="h-12 w-16 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                                />
                                <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-bold text-[#b57917]">
                                    {req.requestCode}
                                  </span>
                                  <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                                    {req.type}
                                  </span>
                                  <span className="text-xs font-semibold text-slate-900">
                                    {req.borrowerName}
                                  </span>
                                </div>
                                <p className="mt-1 truncate text-xs font-medium text-slate-700">
                                  {req.equipmentName}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {req.startDate} &rarr; {req.dueDate}
                                  {req.reason ? ` · "${req.reason}"` : ""}
                                </p>
                                {req.letterFileName && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPreviewDrawMode(false);
                                      const url =
                                        req.signedLetterFileUrl ||
                                        req.letterFileUrl ||
                                        "";
                                      setPreviewModal({
                                        title: `Request Letter · ${req.requestCode}`,
                                        subtitle: `${req.borrowerName} — ${req.equipmentName}`,
                                        url,
                                        isImage: url.startsWith("data:image/"),
                                        fileName:
                                          req.signedLetterFileName ||
                                          req.letterFileName,
                                        requestId: req.id,
                                      });
                                    }}
                                    className={`mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                                      req.signedLetterFileUrl ||
                                      req.adminSignatureUrl ||
                                      req.signedLetterFileName
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                        : "border-amber-200 bg-amber-50 text-[#b57917] hover:bg-amber-100"
                                    }`}
                                  >
                                    <span>
                                      View Letter: {req.letterFileName}
                                    </span>
                                    {(req.signedLetterFileUrl ||
                                      req.adminSignatureUrl ||
                                      req.signedLetterFileName) && (
                                      <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[9px] font-bold text-white">
                                        Signed
                                      </span>
                                    )}
                                  </button>
                                )}
                                </div>
                              </div>
                              <div
                                className="flex shrink-0 items-center gap-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => openSignatureModal(req.id)}
                                  className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => openDeclineRequestModal(req)}
                                  className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                                >
                                  Decline
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-2">
                      <div className="flex items-center justify-between pb-3">
                        <div>
                          <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                            Campus Rooms
                          </p>
                          <h3 className="text-sm font-bold text-slate-900">
                            Lab &amp; Room Inventory
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setView("inventory")}
                          className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                        >
                          Manage
                        </button>
                      </div>
                      <div className="mt-2 space-y-3.5">
                        {stats.categoryBreakdown.map((cat) => {
                          const pct =
                            cat.totalUnits > 0
                              ? Math.round(
                                  (cat.availableUnits / cat.totalUnits) * 100
                                )
                              : 0;
                          return (
                            <div key={cat.category}>
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-slate-800">
                                  {cat.category}
                                </span>
                                <span className="text-slate-500">
                                  {cat.availableUnits}/{cat.totalUnits} avail
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-[#dca03a]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  </div>

                  {/* Admin Monitoring Row: Active Borrows/Facilities + Low Stock/Condition Watchlist */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
                      <div className="flex items-center justify-between pb-3">
                        <div>
                          <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                            Live Monitor
                          </p>
                          <h3 className="text-sm font-bold text-slate-900">
                            Currently Borrowed &amp; Reserved Facilities
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReqStatusFilter("Approved");
                            setView("requests");
                          }}
                          className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                        >
                          View All ({stats.approvedCount})
                        </button>
                      </div>

                      {stats.approvedRequests.length === 0 ? (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                          No active borrowed items or reserved facilities right
                          now.
                        </div>
                      ) : (
                        <div className="mt-2 space-y-2.5">
                          {stats.approvedRequests.slice(0, 5).map((req) => (
                            <div
                              key={req.id}
                              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <img
                                  src={getRequestPhotoUrl(req)}
                                  alt={req.equipmentName}
                                  className="h-11 w-14 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-slate-900">
                                    {req.equipmentName}
                                  </p>
                                  <p className="truncate text-[11px] text-slate-500">
                                    {req.borrowerName} &middot; Due{" "}
                                    <span className="font-semibold text-slate-700">
                                      {req.dueDate}
                                    </span>
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleUpdateRequestStatus(
                                    req.id,
                                    "Returned"
                                  );
                                }}
                                className="shrink-0 cursor-pointer rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {busyId === req.id
                                  ? "Returning..."
                                  : "Mark as Returned"}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
                      <div className="flex items-center justify-between pb-3">
                        <div>
                          <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                            Inventory Alerts
                          </p>
                          <h3 className="text-sm font-bold text-slate-900">
                            Low Stock &amp; Condition Watchlist
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setView("inventory")}
                          className="cursor-pointer text-xs font-semibold text-[#b57917] hover:underline"
                        >
                          Open Inventory
                        </button>
                      </div>

                      {stats.attentionEquipment.length === 0 ? (
                        <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                          All items are in Good condition with healthy stock.
                        </div>
                      ) : (
                        <div className="mt-2 space-y-2.5">
                          {stats.attentionEquipment.slice(0, 5).map((item) => (
                            <div
                              key={item.id}
                              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:flex-row sm:items-center"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <img
                                  src={getEquipmentPhotoUrl(item)}
                                  alt={item.name}
                                  className="h-11 w-14 shrink-0 rounded-lg object-cover ring-1 ring-slate-200"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-bold text-slate-900">
                                    {item.name}
                                  </p>
                                  <p className="truncate text-[11px] text-slate-500">
                                    {item.category} &middot;{" "}
                                    <span className="font-semibold text-slate-700">
                                      {item.availableUnits}/{item.totalUnits} avail
                                    </span>{" "}
                                    &middot; {item.condition}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => openEditEquipmentModal(item)}
                                className="shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
                              >
                                Edit
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {/* REQUESTS VIEW */}
              {view === "requests" && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                    <input
                      type="search"
                      value={reqSearch}
                      onChange={(e) => setReqSearch(e.target.value)}
                      placeholder="Search code, borrower, email, or equipment..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#dca03a] focus:bg-white sm:max-w-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {(
                        [
                          "All",
                          "Pending",
                          "Approved",
                          "Returned",
                          "Declined",
                        ] as const
                      ).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setReqStatusFilter(st)}
                          className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                            reqStatusFilter === st
                              ? "bg-[#dca03a] text-[#141926]"
                              : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                      <select
                        value={reqTypeFilter}
                        onChange={(e) =>
                          setReqTypeFilter(
                            e.target.value as
                              | "All"
                              | "Borrow"
                              | "Reserve"
                              | "Request"
                          )
                        }
                        aria-label="Filter by request type"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none"
                      >
                        <option value="All">All Types</option>
                        <option value="Borrow">Borrow</option>
                        <option value="Reserve">Reserve</option>
                        <option value="Request">Facility Request</option>
                      </select>
                      <select
                        value={reqYearFilter}
                        onChange={(e) => setReqYearFilter(e.target.value)}
                        aria-label="Filter by year"
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none"
                      >
                        <option value="All">All Years (3-Yr)</option>
                        {requestYearOptions.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={exportFilteredRequestsCsv}
                        className="cursor-pointer rounded-lg border border-[#dca03a]/60 bg-[#fef7e6] px-2.5 py-1.5 text-xs font-semibold text-[#b57917] transition hover:bg-[#dca03a] hover:text-[#141926]"
                      >
                        Export CSV
                      </button>
                    </div>
                  </div>

                  {filteredRequests.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center text-xs text-slate-500 shadow-xs">
                      No requests match the current filters.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredRequests.map((req) => (
                        <div
                          key={req.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedRequest(req)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedRequest(req);
                            }
                          }}
                          className="flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-[#dca03a] hover:shadow-md sm:flex-row sm:items-center"
                        >
                          <div className="flex min-w-0 items-start gap-3.5">
                            <img
                              src={getRequestPhotoUrl(req)}
                              alt={req.equipmentName}
                              className="h-16 w-20 shrink-0 rounded-xl bg-slate-50 p-1 object-contain ring-1 ring-slate-200"
                            />
                            <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#b57917]">
                                {req.requestCode}
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                                  req.status
                                )}`}
                              >
                                {req.status}
                              </span>
                              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                                {req.type}
                              </span>
                              <span className="text-xs font-semibold text-slate-900">
                                {req.borrowerName}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                ({req.email})
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-slate-900">
                              {req.equipmentName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {req.category} &middot; {req.storageLocation}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Schedule:{" "}
                              <span className="font-medium text-slate-800">
                                {req.startDate}
                              </span>{" "}
                              to{" "}
                              <span className="font-medium text-slate-800">
                                {req.dueDate}
                              </span>
                              {req.pickupTime && req.dueTime
                                ? ` (${(() => {
                                    const fmt = (hm: string) => {
                                      const m = hm
                                        .trim()
                                        .match(/^([01]\d|2[0-3]):([0-5]\d)$/);
                                      if (!m) return hm;
                                      const h24 = Number(m[1]);
                                      const h12 = h24 % 12 || 12;
                                      return `${h12}:${m[2]} ${
                                        h24 >= 12 ? "PM" : "AM"
                                      }`;
                                    };
                                    return `${fmt(req.pickupTime)} – ${fmt(
                                      req.dueTime
                                    )}`;
                                  })()})`
                                : ""}
                              {req.reason ? ` · Reason: "${req.reason}"` : ""}
                            </p>
                            {req.letterFileName && (
                              <div className="pt-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewDrawMode(false);
                                    const url =
                                      req.signedLetterFileUrl ||
                                      req.letterFileUrl ||
                                      "";
                                    setPreviewModal({
                                      title: `Request Letter · ${req.requestCode}`,
                                      subtitle: `${req.borrowerName} — ${req.equipmentName}`,
                                      url,
                                      isImage: url.startsWith("data:image/"),
                                      fileName:
                                        req.signedLetterFileName ||
                                        req.letterFileName,
                                      requestId: req.id,
                                    });
                                  }}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                    req.signedLetterFileUrl ||
                                    req.adminSignatureUrl ||
                                    req.signedLetterFileName
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      : "border-amber-200 bg-amber-50 text-[#b57917] hover:bg-amber-100"
                                  }`}
                                >
                                  <span>
                                    View Attached Letter ({req.letterFileName})
                                  </span>
                                  {(req.signedLetterFileUrl ||
                                    req.adminSignatureUrl ||
                                    req.signedLetterFileName) && (
                                    <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                      Signed
                                    </span>
                                  )}
                                </button>
                              </div>
                            )}
                            </div>
                          </div>

                          <div
                            className="flex shrink-0 flex-wrap items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {req.status === "Pending" && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => openSignatureModal(req.id)}
                                  className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => openDeclineRequestModal(req)}
                                  className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                                >
                                  Decline
                                </button>
                              </>
                            )}
                            {req.status === "Approved" && (
                              <button
                                type="button"
                                disabled={busyId === req.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleUpdateRequestStatus(
                                    req.id,
                                    "Returned"
                                  );
                                }}
                                className="cursor-pointer rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {busyId === req.id
                                  ? "Returning..."
                                  : "Mark as Returned"}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* CURRENTLY BORROWED VIEW */}
              {view === "borrowed" &&
                (() => {
                  const q = borrowedSearch.trim().toLowerCase();
                  const borrowedList = requests.filter((r) => {
                    if (r.status !== "Approved") return false;
                    if (
                      borrowedScopeFilter === "Equipment" &&
                      r.category === "Campus Facilities"
                    ) {
                      return false;
                    }
                    if (
                      borrowedScopeFilter === "Facilities" &&
                      r.category !== "Campus Facilities"
                    ) {
                      return false;
                    }
                    if (!q) return true;
                    return (
                      r.requestCode.toLowerCase().includes(q) ||
                      r.borrowerName.toLowerCase().includes(q) ||
                      r.email.toLowerCase().includes(q) ||
                      r.equipmentName.toLowerCase().includes(q) ||
                      r.category.toLowerCase().includes(q)
                    );
                  });

                  return (
                    <div className="space-y-4">
                      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
                        <input
                          type="search"
                          value={borrowedSearch}
                          onChange={(e) => setBorrowedSearch(e.target.value)}
                          placeholder="Search borrower, code, equipment, or facility..."
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#dca03a] focus:bg-white lg:max-w-xs"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          {(["All", "Equipment", "Facilities"] as const).map(
                            (scope) => (
                              <button
                                key={scope}
                                type="button"
                                onClick={() => setBorrowedScopeFilter(scope)}
                                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                  borrowedScopeFilter === scope
                                    ? "bg-[#dca03a] text-[#141926]"
                                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                                }`}
                              >
                                {scope}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {borrowedList.length === 0 ? (
                        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center text-xs text-slate-500 shadow-xs">
                          No items or facilities are currently borrowed.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {borrowedList.map((req) => (
                            <div
                              key={req.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedRequest(req)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedRequest(req);
                                }
                              }}
                              className="flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-[#dca03a] hover:shadow-md sm:flex-row sm:items-center"
                            >
                              <div className="flex min-w-0 items-start gap-3.5">
                                <img
                                  src={getRequestPhotoUrl(req)}
                                  alt={req.equipmentName}
                                  className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 bg-slate-100 object-cover"
                                />
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-bold text-[#b57917]">
                                      {req.requestCode}
                                    </span>
                                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                      Currently Borrowed
                                    </span>
                                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                                      {req.type}
                                    </span>
                                    <span className="text-xs font-bold text-slate-900">
                                      {req.borrowerName}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      ({req.email})
                                    </span>
                                  </div>
                                  <p className="text-sm font-semibold text-slate-900">
                                    {req.equipmentName}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    {req.category} &middot; {req.storageLocation}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    Schedule:{" "}
                                    <span className="font-medium text-slate-800">
                                      {req.startDate}
                                    </span>{" "}
                                    to{" "}
                                    <span className="font-medium text-slate-800">
                                      {req.dueDate}
                                    </span>
                                    {req.pickupTime && req.dueTime
                                      ? ` (${req.pickupTime} – ${req.dueTime})`
                                      : ""}
                                  </p>
                                  {req.letterFileName && (
                                    <div className="pt-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPreviewDrawMode(false);
                                          const url =
                                            req.signedLetterFileUrl ||
                                            req.letterFileUrl ||
                                            "";
                                          setPreviewModal({
                                            title: `Request Letter · ${req.requestCode}`,
                                            subtitle: `${req.borrowerName} — ${req.equipmentName}`,
                                            url,
                                            isImage:
                                              url.startsWith("data:image/"),
                                            fileName:
                                              req.signedLetterFileName ||
                                              req.letterFileName,
                                            requestId: req.id,
                                          });
                                        }}
                                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                          req.signedLetterFileUrl ||
                                          req.adminSignatureUrl ||
                                          req.signedLetterFileName
                                            ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                            : "border-amber-200 bg-amber-50 text-[#b57917] hover:bg-amber-100"
                                        }`}
                                      >
                                        <span>
                                          View Attached Letter ({req.letterFileName})
                                        </span>
                                        {(req.signedLetterFileUrl ||
                                          req.adminSignatureUrl ||
                                          req.signedLetterFileName) && (
                                          <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                            Signed
                                          </span>
                                        )}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div
                                className="flex shrink-0 items-center gap-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleUpdateRequestStatus(
                                      req.id,
                                      "Returned"
                                    );
                                  }}
                                  className="cursor-pointer rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {busyId === req.id
                                    ? "Returning..."
                                    : "Mark as Returned"}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* INVENTORY VIEW */}
              {view === "inventory" && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
                    <input
                      type="search"
                      value={invSearch}
                      onChange={(e) => setInvSearch(e.target.value)}
                      placeholder={
                        invScopeFilter === "Facilities"
                          ? "Search facility name, capacity, code, or building..."
                          : "Search name, brand, serial code, or rack..."
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#dca03a] focus:bg-white lg:max-w-xs"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {(["All", "Equipment", "Facilities"] as const).map(
                        (scope) => (
                          <button
                            key={scope}
                            type="button"
                            onClick={() => {
                              setInvScopeFilter(scope);
                              if (scope === "Facilities") {
                                setInvCategoryFilter("All");
                              } else if (
                                scope === "Equipment" &&
                                invCategoryFilter === "Campus Facilities"
                              ) {
                                setInvCategoryFilter("All");
                              }
                            }}
                            className={`cursor-pointer rounded-xl px-3 py-2 text-xs font-semibold transition ${
                              invScopeFilter === scope
                                ? "bg-[#dca03a] text-[#141926]"
                                : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {scope}
                          </button>
                        )
                      )}
                      {invScopeFilter !== "Facilities" && (
                        <select
                          value={invCategoryFilter}
                          onChange={(e) => {
                            const val = e.target.value;
                            setInvCategoryFilter(val);
                            if (
                              val === "Campus Facilities" &&
                              invScopeFilter === "Equipment"
                            ) {
                              setInvScopeFilter("All");
                            }
                          }}
                          aria-label="Filter by category"
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none"
                        >
                          <option value="All">All Categories</option>
                          {EQUIPMENT_CATEGORIES.filter(
                            (cat) =>
                              invScopeFilter !== "Equipment" ||
                              cat !== "Campus Facilities"
                          ).map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      )}
                      <select
                        value={invConditionFilter}
                        onChange={(e) =>
                          setInvConditionFilter(
                            e.target.value as "All" | EquipmentCondition
                          )
                        }
                        aria-label="Filter by condition"
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none"
                      >
                        <option value="All">All Conditions</option>
                        <option value="Good">Good</option>
                        <option value="Under Maintenance">Under Maintenance</option>
                        <option value="Needs Repair">Needs Repair</option>
                      </select>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">
                            {invScopeFilter === "Facilities"
                              ? "Facility / Venue"
                              : invScopeFilter === "Equipment"
                              ? "Equipment"
                              : "Equipment / Facility"}
                          </th>
                          <th className="px-4 py-3">Category &amp; Location</th>
                          <th className="px-4 py-3">Condition</th>
                          <th className="px-4 py-3">Units</th>
                          <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredEquipment.map((item) => (
                          <tr
                            key={item.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedEquipment(item)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelectedEquipment(item);
                              }
                            }}
                            className="cursor-pointer transition hover:bg-[#fef7e6]/50"
                          >
                            <td className="px-4 py-3 font-mono font-bold text-[#b57917] whitespace-nowrap">
                              {item.serialCode}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <img
                                  src={getEquipmentPhotoUrl(item)}
                                  alt={item.name}
                                  className="h-12 w-14 shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-1 object-contain"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-900">
                                    {item.name}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    {item.brandModel}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-800">
                                {item.category}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {item.storageLocation}
                              </p>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${conditionBadgeClass(
                                  item.condition
                                )}`}
                              >
                                {item.condition}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className="font-bold text-slate-900">
                                {item.availableUnits}
                              </span>{" "}
                              <span className="text-slate-400">
                                / {item.totalUnits}
                              </span>
                            </td>
                            <td
                              className="px-4 py-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditEquipmentModal(item)}
                                  className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === item.id}
                                  onClick={() => setEqDeleteConfirmItem(item)}
                                  className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                >
                                  Remove
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {filteredEquipment.length === 0 && (
                          <tr>
                            <td
                              colSpan={6}
                              className="px-4 py-10 text-center text-slate-500"
                            >
                              {invScopeFilter === "Facilities"
                                ? "No campus facilities match your filters."
                                : invScopeFilter === "Equipment"
                                ? "No equipment items match your filters."
                                : "No equipment or facility items match your filters."}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* MEMBERS VIEW */}
              {view === "members" && (
                <div className="space-y-4">
                  {/* Big White Summary Card (Clickable like Dashboard) */}
                  <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                      <div>
                        <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                          Account Directory
                        </p>
                        <h2 className="text-base font-bold text-slate-900">
                          Registered &amp; Active Members Overview
                        </h2>
                      </div>
                      <span className="text-xs text-slate-500">
                        Click any card below to filter the member list
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      <button
                        type="button"
                        onClick={() => {
                          setMemberStatusFilter("All");
                          setMemberRoleFilter("All");
                          scrollToMembersList();
                        }}
                        className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                          memberStatusFilter === "All" &&
                          memberRoleFilter === "All"
                            ? "border-[#dca03a] bg-[#fef7e6]/70"
                            : "border-slate-200 bg-slate-50/60 hover:border-[#dca03a]"
                        }`}
                      >
                        <p className="text-[11px] font-semibold text-[#b57917] uppercase">
                          Registered
                        </p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">
                          {stats.totalMembers}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMemberStatusFilter("Active");
                          setMemberRoleFilter("All");
                          scrollToMembersList();
                        }}
                        className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                          memberStatusFilter === "Active" &&
                          memberRoleFilter === "All"
                            ? "border-emerald-400 bg-emerald-50/70"
                            : "border-slate-200 bg-slate-50/60 hover:border-emerald-300"
                        }`}
                      >
                        <p className="text-[11px] font-semibold text-emerald-700 uppercase">
                          Active
                        </p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">
                          {stats.activeMembers}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMemberStatusFilter("Deactivated");
                          setMemberRoleFilter("All");
                          scrollToMembersList();
                        }}
                        className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                          memberStatusFilter === "Deactivated" &&
                          memberRoleFilter === "All"
                            ? "border-rose-400 bg-rose-50/70"
                            : "border-slate-200 bg-slate-50/60 hover:border-rose-300"
                        }`}
                      >
                        <p className="text-[11px] font-semibold text-rose-700 uppercase">
                          Deactivated
                        </p>
                        <p className="mt-1 text-2xl font-bold text-slate-900">
                          {stats.deactivatedMembers}
                        </p>
                      </button>

                      {(["Student", "Faculty", "Staff"] as const).map((role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => {
                            setMemberRoleFilter(role);
                            setMemberStatusFilter("All");
                            scrollToMembersList();
                          }}
                          className={`cursor-pointer rounded-xl border p-3.5 text-left transition ${
                            memberRoleFilter === role
                              ? "border-[#dca03a] bg-[#fef7e6]/70"
                              : "border-slate-200 bg-slate-50/60 hover:border-[#dca03a]"
                          }`}
                        >
                          <p className="text-[11px] font-semibold text-slate-500 uppercase">
                            {role === "Student" ? "Students" : role}
                          </p>
                          <p className="mt-1 text-2xl font-bold text-slate-900">
                            {stats.roleCounts[role]}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Search, Course Category & Status Filter right below Account Directory Overview */}
                  <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-1 flex-wrap items-center gap-2.5">
                        <input
                          type="search"
                          value={memberSearch}
                          onChange={(e) => setMemberSearch(e.target.value)}
                          placeholder="Search member name, email, or ID..."
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#dca03a] focus:bg-white sm:max-w-xs"
                        />
                        <select
                          value={memberCourseFilter}
                          onChange={(e) => {
                            setMemberCourseFilter(e.target.value);
                            scrollToMembersList();
                          }}
                          aria-label="Filter by course or program"
                          className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-[#dca03a] focus:bg-white"
                        >
                          <option value="All">All Courses / Departments</option>
                          {memberCourseOptions.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        {(["All", "Active", "Deactivated"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setMemberStatusFilter(st)}
                            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                              memberStatusFilter === st
                                ? "bg-[#dca03a] text-[#141926]"
                                : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>

                    {memberCourseOptions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                        <span className="mr-1 text-[11px] font-semibold text-slate-400 uppercase">
                          Courses:
                        </span>
                        <button
                          type="button"
                          onClick={() => setMemberCourseFilter("All")}
                          className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                            memberCourseFilter === "All"
                              ? "bg-[#111c2d] text-[#dca03a]"
                              : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-[#dca03a]"
                          }`}
                        >
                          All ({members.length})
                        </button>
                        {memberCourseOptions.map((c) => {
                          const count = members.filter(
                            (m) => (m.course ?? "").trim() === c
                          ).length;
                          return (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setMemberCourseFilter(c)}
                              className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                                memberCourseFilter === c
                                  ? "bg-[#dca03a] text-[#141926]"
                                  : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-[#dca03a]"
                              }`}
                            >
                              {c} ({count})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Two-column layout: Members List (left) + Deactivation & Deletion Requests (right side) */}
                  <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
                    <div ref={membersListRef} className="scroll-mt-4 lg:col-span-2">
                      {filteredMembers.length === 0 ? (
                        <div className="rounded-2xl border border-slate-200/80 bg-white p-10 text-center text-xs text-slate-500 shadow-xs">
                          No member accounts found.
                        </div>
                      ) : (
                        <div className="grid gap-4 md:grid-cols-2">
                      {filteredMembers.map((m) => (
                        <div
                          key={m.email}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedMember(m)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedMember(m);
                            }
                          }}
                          className="cursor-pointer space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#dca03a] hover:shadow-md"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-start gap-3">
                              {m.avatarUrl ? (
                                <img
                                  src={m.avatarUrl}
                                  alt={m.fullName}
                                  className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 object-cover"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#111c2d] text-xs font-bold text-[#dca03a]">
                                  {getInitials(m.fullName)}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-bold text-slate-900">
                                    {m.fullName}
                                  </p>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                      m.deactivated
                                        ? "border-rose-200 bg-rose-50 text-rose-700"
                                        : "border-emerald-200 bg-emerald-50 text-emerald-700"
                                    }`}
                                  >
                                    {m.deactivated ? "Deactivated" : "Active"}
                                  </span>
                                  {m.idVerified && (
                                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                                      ID Verified
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-xs text-slate-500">
                                  {m.email}
                                </p>
                                <p className="mt-1 text-[11px] text-slate-600">
                                  {m.course ? (
                                    <span className="font-semibold text-slate-800">
                                      {m.course}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">
                                      Course/Dept not set
                                    </span>
                                  )}{" "}
                                  &middot; ID: {m.memberId || "Not set"} &middot;{" "}
                                  {m.contactNumber || "—"}
                                </p>
                              </div>
                            </div>
                          </div>

                          {m.deactivated && m.deactivationReasons.length > 0 && (
                            <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800">
                              <span className="font-semibold">
                                Deactivation Reason:
                              </span>{" "}
                              {m.deactivationReasons.join(", ")}
                              {m.deactivationNote
                                ? ` — "${m.deactivationNote}"`
                                : ""}
                            </div>
                          )}

                          <div
                            className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-2">
                              <span className="rounded-full border border-[#dca03a]/40 bg-[#fef7e6] px-3 py-1 text-[11px] font-bold text-[#b57917]">
                                {m.memberRole ?? "Student"}
                              </span>
                              <button
                                type="button"
                                onClick={() => setSelectedMember(m)}
                                className="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-[#b57917] hover:underline"
                              >
                                View Profile &rarr;
                              </button>
                            </div>

                            <button
                              type="button"
                              disabled={busyId === m.email}
                              onClick={() => {
                                if (m.deactivated) {
                                  void handleMemberUpdate(m.email, {
                                    deactivated: false,
                                  });
                                } else {
                                  openDeactivateMemberModal(m);
                                }
                              }}
                              className={`cursor-pointer rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                                m.deactivated
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              }`}
                            >
                              {m.deactivated ? "Reactivate" : "Deactivate"}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                    </div>

                    {/* Side panel: Deactivation & Deletion Requests */}
                    <aside className="rounded-2xl border border-amber-200/90 bg-white p-5 shadow-xs lg:col-span-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                        <div>
                          <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                            Account Requests
                          </p>
                          <h3 className="text-sm font-bold text-slate-900">
                            Deactivation &amp; Deletion
                          </h3>
                        </div>
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          {
                            accountRequests.filter((r) => r.status === "Pending")
                              .length
                          }{" "}
                          Pending
                        </span>
                      </div>

                      {accountRequests.length === 0 ? (
                        <p className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-center text-xs text-slate-500">
                          No deactivation or deletion requests yet.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {accountRequests.map((accReq) => (
                            <div
                              key={accReq.id}
                              className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-[11px] font-bold text-[#b57917]">
                                  {accReq.requestCode}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    accReq.action === "delete"
                                      ? "border-rose-200 bg-rose-50 text-rose-700"
                                      : "border-amber-200 bg-amber-50 text-amber-800"
                                  }`}
                                >
                                  {accReq.action === "delete"
                                    ? "Deletion"
                                    : "Deactivation"}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    accReq.status === "Pending"
                                      ? "border-amber-200 bg-white text-amber-800"
                                      : accReq.status === "Approved"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                      : "border-rose-200 bg-rose-50 text-rose-700"
                                  }`}
                                >
                                  {accReq.status}
                                </span>
                              </div>
                              <div>
                                <p className="text-xs font-bold text-slate-900">
                                  {accReq.fullName}
                                </p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {accReq.email}
                                </p>
                              </div>
                              <p className="text-[11px] text-slate-600">
                                Reasons: {accReq.reasons.join(", ")}
                              </p>
                              {accReq.reasonNote && (
                                <p className="text-[11px] text-slate-600">
                                  Note: &ldquo;{accReq.reasonNote}&rdquo;
                                </p>
                              )}
                              {accReq.status === "Pending" && (
                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    disabled={busyId === accReq.id}
                                    onClick={() =>
                                      handleUpdateAccountRequest(
                                        accReq.id,
                                        "Approved"
                                      )
                                    }
                                    className="flex-1 cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === accReq.id}
                                    onClick={() =>
                                      handleUpdateAccountRequest(
                                        accReq.id,
                                        "Declined"
                                      )
                                    }
                                    className="flex-1 cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                                  >
                                    Decline
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </aside>
                  </div>
                </div>
              )}

              {/* AUDIT LOGS VIEW */}
              {view === "audit" && (
                <div className="space-y-4">
                  <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                        System Accountability
                      </p>
                      <h2 className="text-base font-bold text-slate-900">
                        Audit Logs ({filteredAuditLogs.length})
                      </h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="search"
                        value={auditSearch}
                        onChange={(e) => setAuditSearch(e.target.value)}
                        placeholder="Search actor, action, or target..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#dca03a] focus:bg-white sm:w-64"
                      />
                      {(
                        ["All", "Borrow", "Inventory", "Account", "Auth"] as const
                      ).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setAuditCategoryFilter(cat)}
                          className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            auditCategoryFilter === cat
                              ? "bg-[#dca03a] text-[#141926]"
                              : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                          <th className="px-4 py-3">Timestamp</th>
                          <th className="px-4 py-3">Actor</th>
                          <th className="px-4 py-3">Category</th>
                          <th className="px-4 py-3">Action</th>
                          <th className="px-4 py-3">Target &amp; Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredAuditLogs.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-4 py-10 text-center text-slate-500"
                            >
                              No audit log entries match your filter.
                            </td>
                          </tr>
                        ) : (
                          filteredAuditLogs.map((log) => (
                            <tr
                              key={log.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => setSelectedAuditLog(log)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedAuditLog(log);
                                }
                              }}
                              className="cursor-pointer transition hover:bg-[#fef7e6]/50"
                            >
                              <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                {new Date(log.timestamp).toLocaleString(
                                  "en-US",
                                  {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  }
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-semibold text-slate-900">
                                  {log.actorName}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {log.actorRole} &middot; {log.actorEmail}
                                </p>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                                    log.category === "Borrow"
                                      ? "border-amber-200 bg-amber-50 text-amber-800"
                                      : log.category === "Inventory"
                                      ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                                      : log.category === "Account"
                                      ? "border-rose-200 bg-rose-50 text-rose-700"
                                      : "border-slate-200 bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {log.category}
                                </span>
                              </td>
                              <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                                {log.action}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="font-medium text-slate-900">
                                      {log.target}
                                    </p>
                                    {log.details && (
                                      <p className="truncate text-[11px] text-slate-500 max-w-md">
                                        {log.details}
                                      </p>
                                    )}
                                  </div>
                                  <span className="shrink-0 text-[11px] font-semibold text-slate-400">
                                    View &rarr;
                                  </span>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit Equipment or Facility Modal */}
      {eqModalOpen &&
        (() => {
          const isFacilityModal = eqCategory === "Campus Facilities";
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
              <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="text-base font-bold text-slate-900">
                    {editingItem
                      ? isFacilityModal
                        ? "Edit Campus Facility"
                        : "Edit Equipment Item"
                      : isFacilityModal
                      ? "Add New Campus Facility"
                      : "Add New Equipment"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEqDiscardConfirmOpen(true)}
                    className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-900"
                  >
                    Close
                  </button>
                </div>

                {eqFormError && (
                  <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {eqFormError}
                  </div>
                )}

                <form onSubmit={handleSaveEquipment} className="mt-4 space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {isFacilityModal
                        ? "Facility / Venue Name *"
                        : "Equipment Name *"}
                    </label>
                    <input
                      type="text"
                      required
                      value={eqName}
                      onChange={(e) => setEqName(e.target.value)}
                      placeholder={
                        isFacilityModal
                          ? "e.g. University Amphitheater"
                          : "e.g. Digital Storage Oscilloscope"
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#dca03a] focus:bg-white"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        {isFacilityModal
                          ? "Venue Details / Capacity *"
                          : "Brand / Model *"}
                      </label>
                      <input
                        type="text"
                        required
                        value={eqBrandModel}
                        onChange={(e) => setEqBrandModel(e.target.value)}
                        placeholder={
                          isFacilityModal
                            ? "e.g. Multipurpose Hall (150 Seats)"
                            : "e.g. Rigol DS1104Z"
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#dca03a] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        {isFacilityModal ? "Facility Code *" : "Serial Code *"}
                      </label>
                      <input
                        type="text"
                        required
                        value={eqSerialCode}
                        onChange={(e) => setEqSerialCode(e.target.value)}
                        placeholder={
                          isFacilityModal ? "e.g. CF-807" : "e.g. EL-115"
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 uppercase outline-none focus:border-[#dca03a] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <CustomDropdown
                      label="Category *"
                      value={eqCategory}
                      onChange={setEqCategory}
                      options={CATEGORY_OPTIONS}
                      placeholder="Category"
                      theme="light"
                    />
                    <CustomDropdown
                      label="Condition *"
                      value={eqCondition}
                      onChange={(v) => setEqCondition(v as EquipmentCondition)}
                      options={CONDITION_OPTIONS}
                      placeholder="Condition"
                      theme="light"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {isFacilityModal
                        ? "Campus Building / Location *"
                        : "Storage Location *"}
                    </label>
                    <input
                      type="text"
                      required
                      value={eqLocation}
                      onChange={(e) => setEqLocation(e.target.value)}
                      placeholder={
                        isFacilityModal
                          ? "e.g. Student Center · 2nd Floor"
                          : "e.g. Science Lab · Optics Cabinet S1"
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#dca03a] focus:bg-white"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Total Units *
                      </label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={eqTotalUnits}
                        onChange={(e) => setEqTotalUnits(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#dca03a] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600">
                        Available Units *
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        value={eqAvailableUnits}
                        onChange={(e) => setEqAvailableUnits(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#dca03a] focus:bg-white"
                      />
                    </div>
                  </div>

                  {/* Equipment / Facility Picture Option */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <label className="mb-2 block text-xs font-medium text-slate-700">
                      {isFacilityModal
                        ? "Facility Picture (Optional)"
                        : "Equipment Picture (Optional)"}
                    </label>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      {eqImageUrl || editingItem ? (
                        <img
                          src={
                            eqImageUrl ||
                            (editingItem ? getEquipmentPhotoUrl(editingItem) : "")
                          }
                          alt="Preview"
                          className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-[10px] font-semibold text-slate-400 uppercase">
                          Preview
                        </div>
                      )}

                      <div className="flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100">
                            Upload Photo
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) =>
                                handleEquipmentImageUpload(e.target.files?.[0])
                              }
                            />
                          </label>
                          {eqImageUrl && (
                            <button
                              type="button"
                              onClick={() => setEqImageUrl("")}
                              className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Remove Photo
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={eqImageUrl}
                          onChange={(e) => setEqImageUrl(e.target.value)}
                          placeholder="Or paste image URL / path (e.g. /images/equipment/item-1.jpg)"
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-900 placeholder-slate-400 outline-none focus:border-[#dca03a]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEqDiscardConfirmOpen(true)}
                      className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busyId !== null}
                      className="cursor-pointer rounded-xl bg-[#dca03a] px-4 py-2 text-xs font-bold text-[#141926] hover:bg-[#c78d28] disabled:opacity-50"
                    >
                      {busyId
                        ? "Saving..."
                        : editingItem
                        ? "Save Changes"
                        : isFacilityModal
                        ? "Add Facility"
                        : "Add Equipment"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}

      {/* Document / ID Preview Modal */}
      {previewModal &&
        (() => {
          const linkedReq = previewModal.requestId
            ? requests.find((r) => r.id === previewModal.requestId) ?? null
            : null;
          const isOriginalPdf = Boolean(
            linkedReq?.letterFileUrl?.startsWith("data:application/pdf") ||
              linkedReq?.letterFileName?.toLowerCase().endsWith(".pdf") ||
              previewModal.url.startsWith("data:application/pdf")
          );
          const signedIsPdf = Boolean(
            linkedReq?.signedLetterFileUrl?.startsWith("data:application/pdf")
          );
          const activeUrl = isOriginalPdf
            ? signedIsPdf
              ? linkedReq!.signedLetterFileUrl!
              : linkedReq?.letterFileUrl || previewModal.url
            : linkedReq?.signedLetterFileUrl || previewModal.url;
          const activeIsImage = !isOriginalPdf && activeUrl.startsWith("data:image/");
          const activeSigOverlay = signedIsPdf
            ? undefined
            : linkedReq?.adminSignatureUrl ||
              (isOriginalPdf ? linkedReq?.signedLetterFileUrl : undefined);

          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
              onClick={() => {
                setPreviewDrawMode(false);
                setPreviewModal(null);
              }}
            >
              <div
                className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">
                        {previewModal.title}
                      </h3>
                      {(linkedReq?.signedLetterFileUrl || activeSigOverlay) && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          ✓ Signature Saved
                        </span>
                      )}
                    </div>
                    {previewModal.subtitle && (
                      <p className="text-xs text-slate-500">
                        {previewModal.subtitle}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {linkedReq && (
                      <button
                        type="button"
                        onClick={() => setPreviewDrawMode((prev) => !prev)}
                        title="Draw signature on request letter"
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          previewDrawMode
                            ? "border-[#dca03a] bg-[#fef7e6] text-[#b57917]"
                            : "border-slate-200 bg-white text-slate-700 hover:border-[#dca03a] hover:bg-slate-50"
                        }`}
                      >
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="h-3.5 w-3.5"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487zm0 0L19.5 7.125"
                          />
                        </svg>
                        <span>
                          {previewDrawMode ? "Back to Preview" : "Draw"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDrawMode(false);
                        setPreviewModal(null);
                      }}
                      className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                    >
                      Close
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4">
                  {!activeUrl ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-[#111c2d]" />
                      <p className="mt-2.5 text-xs font-medium text-slate-500">
                        Loading attached letter...
                      </p>
                    </div>
                  ) : previewDrawMode && linkedReq ? (
                    <div className="w-full">
                      <LetterAnnotator
                        key={`preview-${linkedReq.id}`}
                        imageSrc={activeUrl}
                        originalFileName={
                          linkedReq.letterFileName || previewModal.fileName
                        }
                        initialSaved={Boolean(
                          linkedReq.signedLetterFileUrl ||
                            linkedReq.adminSignatureUrl
                        )}
                        onSaveSigned={async (fileName, dataUrl, isOverlay) => {
                          await handleUpdateRequestStatus(
                            linkedReq.id,
                            linkedReq.status,
                            isOverlay
                              ? { signatureOverlayUrl: dataUrl }
                              : { fileName, dataUrl }
                          );
                          setPreviewDrawMode(false);
                        }}
                      />
                    </div>
                  ) : activeIsImage ? (
                    <div className="relative mx-auto w-fit">
                      <img
                        src={activeUrl}
                        alt={previewModal.title}
                        className="max-h-[60vh] w-auto rounded-lg object-contain"
                      />
                      {activeSigOverlay && (
                        <div className="pointer-events-none absolute right-3 bottom-3 flex flex-col items-end rounded-xl border border-emerald-200 bg-white/95 px-3 py-2 shadow-md">
                          <span className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                            ✓ Approved Signature
                          </span>
                          <img
                            src={activeSigOverlay}
                            alt="Admin signature"
                            className="mt-1 max-h-14 max-w-40 object-contain"
                          />
                        </div>
                      )}
                    </div>
                  ) : activeUrl.startsWith("data:application/pdf") ? (
                    <div className="w-full space-y-3">
                      <div className="relative h-[55vh] w-full overflow-hidden rounded-lg border border-slate-200 bg-white">
                        <iframe
                          src={activeUrl}
                          title={previewModal.title}
                          className="h-full w-full"
                        />
                        {activeSigOverlay && (
                          <div className="pointer-events-none absolute right-4 bottom-4 flex flex-col items-end rounded-xl border border-emerald-200 bg-white/95 px-3 py-2 shadow-md">
                            <span className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                              ✓ Approved Signature
                            </span>
                            <img
                              src={activeSigOverlay}
                              alt="Admin signature"
                              className="mt-1 max-h-14 max-w-40 object-contain"
                            />
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <a
                          href={activeUrl}
                          download={
                            previewModal.fileName || "request-letter.pdf"
                          }
                          className="inline-flex rounded-xl bg-[#dca03a] px-4 py-2 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28]"
                        >
                          Download PDF
                        </a>
                        {linkedReq && linkedReq.status === "Pending" && (
                          <button
                            type="button"
                            disabled={busyId === linkedReq.id}
                            onClick={async () => {
                              if (
                                linkedReq.signedLetterFileUrl ||
                                linkedReq.adminSignatureUrl
                              ) {
                                await handleUpdateRequestStatus(
                                  linkedReq.id,
                                  "Approved"
                                );
                                setPreviewModal(null);
                              } else {
                                const reqId = linkedReq.id;
                                setPreviewModal(null);
                                openSignatureModal(reqId);
                              }
                            }}
                            className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {busyId === linkedReq.id
                              ? "Approving..."
                              : "Approve Request"}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 py-6 text-center">
                      <p className="text-xs text-slate-600">
                        Attached file:{" "}
                        <span className="font-semibold text-slate-900">
                          {previewModal.fileName || "Document"}
                        </span>
                      </p>
                      <a
                        href={activeUrl}
                        download={previewModal.fileName || "request-letter"}
                        className="inline-flex rounded-xl bg-[#dca03a] px-4 py-2 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28]"
                      >
                        Download Attachment
                      </a>
                    </div>
                  )}
                </div>

                {linkedReq &&
                  linkedReq.status === "Pending" &&
                  !activeUrl.startsWith("data:application/pdf") &&
                  !previewDrawMode && (
                    <div className="mt-4 flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busyId === linkedReq.id}
                        onClick={async () => {
                          if (
                            linkedReq.signedLetterFileUrl ||
                            linkedReq.adminSignatureUrl
                          ) {
                            await handleUpdateRequestStatus(
                              linkedReq.id,
                              "Approved"
                            );
                            setPreviewModal(null);
                          } else {
                            const reqId = linkedReq.id;
                            setPreviewModal(null);
                            openSignatureModal(reqId);
                          }
                        }}
                        className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {busyId === linkedReq.id
                          ? "Approving..."
                          : "Approve Request"}
                      </button>
                    </div>
                  )}
              </div>
            </div>
          );
        })()}

      {/* Signature Modal for Approval */}
      {signatureModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => {
            setSignatureModal(null);
            setSignatureDataUrl(null);
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Sign Request Approval
                </h3>
                <p className="text-xs text-slate-500">
                  Request: {signatureModal.request.requestCode} ·{" "}
                  {signatureModal.request.equipmentName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSignatureModal(null);
                  setSignatureDataUrl(null);
                }}
                className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Letter preview if available */}
              {signatureModal.request.letterFileUrl && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="mb-2 text-xs font-semibold text-slate-700">
                    Request Letter:
                  </p>
                  {signatureModal.request.letterFileUrl.startsWith("data:image") ? (
                    <img
                      src={signatureModal.request.letterFileUrl}
                      alt="Request letter"
                      className="mx-auto max-h-[40vh] w-auto rounded-lg object-contain"
                    />
                  ) : signatureModal.request.letterFileUrl.startsWith(
                      "data:application/pdf"
                    ) ? (
                    <iframe
                      src={signatureModal.request.letterFileUrl}
                      title={
                        signatureModal.request.letterFileName ||
                        "Request letter PDF"
                      }
                      className="h-[38vh] w-full rounded-lg border border-slate-200 bg-white"
                    />
                  ) : (
                    <a
                      href={signatureModal.request.letterFileUrl}
                      download={signatureModal.request.letterFileName || "letter.pdf"}
                      className="inline-flex rounded-xl bg-[#dca03a] px-4 py-2 text-xs font-bold text-[#141926] transition hover:bg-[#c78d28]"
                    >
                      Download Letter
                    </a>
                  )}
                </div>
              )}

              {/* Signature Pad */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="mb-2 text-xs font-semibold text-slate-700">
                  Draw your signature below:
                </p>
                <SignaturePad
                  width={500}
                  height={150}
                  onComplete={(dataUrl) =>
                    setSignatureDataUrl(dataUrl ? dataUrl : null)
                  }
                />
              </div>

              {/* Signature preview */}
              {signatureDataUrl && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="mb-2 text-xs font-semibold text-emerald-800">
                    ✓ Signature captured
                  </p>
                  <img
                    src={signatureDataUrl}
                    alt="Signature preview"
                    className="h-16 w-auto rounded bg-white p-1 object-contain"
                  />
                </div>
              )}

              {/* Action buttons */}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSignatureModal(null);
                    setSignatureDataUrl(null);
                  }}
                  className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!signatureDataUrl || busyId !== null}
                  onClick={approveWithSignature}
                  className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busyId === signatureModal.requestId
                    ? "Approving..."
                    : "Done & Approve Request"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Request Details Modal (Clickable Borrow/Facility Request) */}
      {selectedRequest &&
        (() => {
          const borrower = members.find(
            (m) => m.email.toLowerCase() === selectedRequest.email.toLowerCase()
          );
          const letterUrl = selectedRequest.letterFileUrl;
          const isImageLetter = Boolean(
            letterUrl && letterUrl.startsWith("data:image/")
          );
          const isPdfLetter = Boolean(
            letterUrl && letterUrl.startsWith("data:application/pdf")
          );
          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
              onClick={() => setSelectedRequest(null)}
            >
              <div
                className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={getRequestPhotoUrl(selectedRequest)}
                      alt={selectedRequest.equipmentName}
                      className="h-14 w-20 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#b57917]">
                          {selectedRequest.requestCode}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                            selectedRequest.status
                          )}`}
                        >
                          {selectedRequest.status}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                          {selectedRequest.type}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900">
                        {selectedRequest.equipmentName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {selectedRequest.category} &middot;{" "}
                        {selectedRequest.storageLocation}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedRequest(null)}
                    className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-900"
                  >
                    Close
                  </button>
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-1.5">
                    <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                      Borrower Information
                    </p>
                    <p className="text-sm font-bold text-slate-900">
                      {selectedRequest.borrowerName}
                    </p>
                    <p className="text-slate-600">{selectedRequest.email}</p>
                    {borrower ? (
                      <>
                        <p className="text-slate-700">
                          <span className="font-semibold">Role:</span>{" "}
                          {borrower.memberRole ?? "Student"} &middot;{" "}
                          <span className="font-semibold">ID:</span>{" "}
                          {borrower.memberId || "—"}
                        </p>
                        <p className="text-slate-700">
                          <span className="font-semibold">Course/Dept:</span>{" "}
                          {borrower.course || "—"}
                        </p>
                        <p className="text-slate-700">
                          <span className="font-semibold">Contact:</span>{" "}
                          {borrower.contactNumber || "—"}
                        </p>
                      </>
                    ) : (
                      <p className="text-slate-400">
                        Member profile details unavailable.
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-1.5">
                    <p className="text-[11px] font-bold tracking-wider text-[#b57917] uppercase">
                      Schedule &amp; Purpose
                    </p>
                    <p className="text-slate-700">
                      <span className="font-semibold">
                        {selectedRequest.type === "Request" ||
                        selectedRequest.category === "Campus Facilities"
                          ? "Start Date & Time:"
                          : selectedRequest.type === "Reserve"
                          ? "Pickup Date & Time:"
                          : "Borrow Date & Time:"}
                      </span>{" "}
                      {selectedRequest.startDate}
                      {selectedRequest.pickupTime
                        ? ` at ${(() => {
                            const m = selectedRequest.pickupTime
                              .trim()
                              .match(/^([01]\d|2[0-3]):([0-5]\d)$/);
                            if (!m) return selectedRequest.pickupTime;
                            const h24 = Number(m[1]);
                            return `${h24 % 12 || 12}:${m[2]} ${
                              h24 >= 12 ? "PM" : "AM"
                            }`;
                          })()}`
                        : ""}
                    </p>
                    <p className="text-slate-700">
                      <span className="font-semibold">
                        {selectedRequest.type === "Request" ||
                        selectedRequest.category === "Campus Facilities"
                          ? "End Date & Time:"
                          : "Return / Due Date & Time:"}
                      </span>{" "}
                      {selectedRequest.dueDate}
                      {selectedRequest.dueTime
                        ? ` at ${(() => {
                            const m = selectedRequest.dueTime
                              .trim()
                              .match(/^([01]\d|2[0-3]):([0-5]\d)$/);
                            if (!m) return selectedRequest.dueTime;
                            const h24 = Number(m[1]);
                            return `${h24 % 12 || 12}:${m[2]} ${
                              h24 >= 12 ? "PM" : "AM"
                            }`;
                          })()}`
                        : ""}
                    </p>
                    <p className="text-slate-700">
                      <span className="font-semibold">Submitted:</span>{" "}
                      {new Date(selectedRequest.createdAt).toLocaleString()}
                    </p>
                    {selectedRequest.reason && (
                      <p className="pt-1 text-slate-700">
                        <span className="font-semibold">Reason:</span> &ldquo;
                        {selectedRequest.reason}&rdquo;
                      </p>
                    )}
                  </div>
                </div>

                {/* Attached Letter / File */}
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-bold text-slate-800">
                        Attached Request Letter / File
                      </p>
                      {(selectedRequest.signedLetterFileUrl ||
                        selectedRequest.adminSignatureUrl) && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          ✓ Signed Document Saved
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setIsDrawingLetter((prev) => !prev)}
                        className={`cursor-pointer rounded-lg border px-3 py-1 text-[11px] font-semibold transition ${
                          isDrawingLetter
                            ? "border-[#dca03a] bg-[#fef7e6] text-[#b57917]"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {isDrawingLetter
                          ? "Back to Preview"
                          : "✍️ Draw / Sign Letter"}
                      </button>
                      {selectedRequest.letterFileName && letterUrl && (
                        <a
                          href={
                            selectedRequest.signedLetterFileUrl || letterUrl
                          }
                          download={
                            selectedRequest.signedLetterFileName ||
                            selectedRequest.letterFileName
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Download (
                          {selectedRequest.signedLetterFileName ||
                            selectedRequest.letterFileName}
                          )
                        </a>
                      )}
                    </div>
                  </div>

                  {isDrawingLetter ? (
                    <LetterAnnotator
                      key={selectedRequest.id}
                      imageSrc={
                        selectedRequest.signedLetterFileUrl || letterUrl
                      }
                      originalFileName={selectedRequest.letterFileName}
                      initialSaved={Boolean(
                        selectedRequest.signedLetterFileUrl ||
                          selectedRequest.adminSignatureUrl
                      )}
                      onDraftChange={(hasDraw, exportFn) => {
                        setHasDraftDrawing(hasDraw);
                        draftSignedExportRef.current = exportFn;
                      }}
                      onSaveSigned={async (fileName, dataUrl, isOverlay) => {
                        await handleUpdateRequestStatus(
                          selectedRequest.id,
                          selectedRequest.status,
                          isOverlay
                            ? { signatureOverlayUrl: dataUrl }
                            : { fileName, dataUrl }
                        );
                        setIsDrawingLetter(false);
                        setHasDraftDrawing(false);
                      }}
                    />
                  ) : !letterUrl && !selectedRequest.signedLetterFileUrl ? (
                    selectedRequest.letterFileName ||
                    selectedRequest.signedLetterFileName ? (
                      <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-[#111c2d]" />
                        <span>Loading attached letter...</span>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        No letter or file was attached to this request.
                      </p>
                    )
                  ) : selectedRequest.signedLetterFileUrl?.startsWith(
                      "data:application/pdf"
                    ) ? (
                    <iframe
                      src={selectedRequest.signedLetterFileUrl}
                      title={
                        selectedRequest.signedLetterFileName ||
                        "Signed request letter"
                      }
                      className="h-[45vh] w-full rounded-lg border border-emerald-200 bg-white"
                    />
                  ) : selectedRequest.signedLetterFileUrl ? (
                    <img
                      src={selectedRequest.signedLetterFileUrl}
                      alt={
                        selectedRequest.signedLetterFileName ||
                        "Signed request letter"
                      }
                      className="mx-auto max-h-[45vh] w-auto rounded-lg border border-emerald-200 bg-white object-contain"
                    />
                  ) : isImageLetter ? (
                    <div className="relative mx-auto w-fit">
                      <img
                        src={letterUrl}
                        alt={selectedRequest.letterFileName || "Request letter"}
                        className="mx-auto max-h-[45vh] w-auto rounded-lg border border-slate-200 bg-white object-contain"
                      />
                      {selectedRequest.adminSignatureUrl && (
                        <div className="pointer-events-none absolute right-3 bottom-3 flex flex-col items-end rounded-xl border border-emerald-200 bg-white/95 px-3 py-2 shadow-md">
                          <span className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                            ✓ Approved Signature
                          </span>
                          <img
                            src={selectedRequest.adminSignatureUrl}
                            alt="Admin signature"
                            className="mt-1 max-h-14 max-w-40 object-contain"
                          />
                        </div>
                      )}
                    </div>
                  ) : isPdfLetter ? (
                    <div className="relative h-[45vh] w-full overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <iframe
                        src={letterUrl}
                        title={selectedRequest.letterFileName || "Request letter"}
                        className="h-full w-full"
                      />
                      {selectedRequest.adminSignatureUrl && (
                        <div className="pointer-events-none absolute right-4 bottom-4 flex flex-col items-end rounded-xl border border-emerald-200 bg-white/95 px-3 py-2 shadow-md">
                          <span className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                            ✓ Approved Signature
                          </span>
                          <img
                            src={selectedRequest.adminSignatureUrl}
                            alt="Admin signature"
                            className="mt-1 max-h-14 max-w-40 object-contain"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600">
                      File ready to download:{" "}
                      <span className="font-semibold text-slate-900">
                        {selectedRequest.letterFileName}
                      </span>
                    </p>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
                  {selectedRequest.status === "Pending" && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === selectedRequest.id}
                        onClick={async () => {
                          let signedDoc:
                            | {
                                fileName?: string;
                                dataUrl?: string;
                                signatureOverlayUrl?: string;
                              }
                            | undefined;
                          if (hasDraftDrawing && draftSignedExportRef.current) {
                            const dataUrl = draftSignedExportRef.current();
                            if (dataUrl) {
                              if (isPdfLetter) {
                                signedDoc = { signatureOverlayUrl: dataUrl };
                              } else {
                                const baseName = (
                                  selectedRequest.letterFileName ||
                                  "request-letter.png"
                                ).replace(/\.[^.]+$/, "");
                                signedDoc = {
                                  fileName: `signed-${baseName}.png`,
                                  dataUrl,
                                };
                              }
                            }
                          }
                          if (
                            !signedDoc &&
                            !selectedRequest.signedLetterFileUrl &&
                            !selectedRequest.adminSignatureUrl
                          ) {
                            const reqId = selectedRequest.id;
                            setIsDrawingLetter(false);
                            setHasDraftDrawing(false);
                            setSelectedRequest(null);
                            openSignatureModal(reqId);
                            return;
                          }
                          await handleUpdateRequestStatus(
                            selectedRequest.id,
                            "Approved",
                            signedDoc
                          );
                          setIsDrawingLetter(false);
                          setHasDraftDrawing(false);
                          setSelectedRequest(null);
                        }}
                        className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        {hasDraftDrawing
                          ? "Save Signed Letter & Approve"
                          : "Approve Request"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === selectedRequest.id}
                        onClick={() => {
                          const target = selectedRequest;
                          setSelectedRequest(null);
                          openDeclineRequestModal(target);
                        }}
                        className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        Decline Request
                      </button>
                    </>
                  )}
                  {selectedRequest.status === "Approved" && (
                    <button
                      type="button"
                      disabled={busyId === selectedRequest.id}
                      onClick={async () => {
                        await handleUpdateRequestStatus(
                          selectedRequest.id,
                          "Returned"
                        );
                        setSelectedRequest(null);
                      }}
                      className="cursor-pointer rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busyId === selectedRequest.id
                        ? "Returning..."
                        : "Mark as Returned"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedRequest(null)}
                    className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Member Details Modal (Clickable Member Card) */}
      {selectedMember &&
        (() => {
          const memberHistory = requests.filter(
            (r) => r.email.toLowerCase() === selectedMember.email.toLowerCase()
          );
          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
              onClick={() => setSelectedMember(null)}
            >
              <div
                className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3.5">
                    {selectedMember.avatarUrl ? (
                      <img
                        src={selectedMember.avatarUrl}
                        alt={selectedMember.fullName}
                        className="h-14 w-14 shrink-0 rounded-2xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#111c2d] text-base font-bold text-[#dca03a]">
                        {getInitials(selectedMember.fullName)}
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {selectedMember.fullName}
                        </h3>
                        <span className="rounded-full border border-[#dca03a]/40 bg-[#fef7e6] px-2.5 py-0.5 text-[10px] font-bold text-[#b57917]">
                          {selectedMember.memberRole ?? "Student"}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            selectedMember.deactivated
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {selectedMember.deactivated ? "Deactivated" : "Active"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {selectedMember.email}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMember(null)}
                    className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-900"
                  >
                    Close
                  </button>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1">
                    <p className="text-[11px] font-bold text-[#b57917] uppercase">
                      Academic &amp; Identity
                    </p>
                    <p>
                      <span className="font-semibold text-slate-700">
                        Member ID:
                      </span>{" "}
                      {selectedMember.memberId || "Not set"}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-700">
                        Course / Dept:
                      </span>{" "}
                      {selectedMember.course || "Not specified"}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-700">Sex:</span>{" "}
                      {selectedMember.sex || "—"} &middot;{" "}
                      <span className="font-semibold text-slate-700">
                        Birthdate:
                      </span>{" "}
                      {selectedMember.birthdate || "—"}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-700">
                        Contact:
                      </span>{" "}
                      {selectedMember.contactNumber || "—"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                    <p className="text-[11px] font-bold text-[#b57917] uppercase">
                      JDJS ID Verification
                    </p>
                    {selectedMember.idCardUrl ? (
                      <img
                        src={selectedMember.idCardUrl}
                        alt="JDJS University ID"
                        className="max-h-28 w-full rounded-lg border border-slate-200 bg-white object-contain"
                      />
                    ) : (
                      <p className="text-slate-400">No ID picture uploaded.</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-xs font-bold text-slate-900">
                    Borrow &amp; Facility Request History ({memberHistory.length})
                  </p>
                  {memberHistory.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-500">
                      This member has not submitted any requests yet.
                    </p>
                  ) : (
                    <div className="mt-2.5 space-y-2">
                      {memberHistory.slice(0, 6).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSelectedMember(null);
                            setSelectedRequest(r);
                          }}
                          className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs transition hover:border-[#dca03a] hover:bg-[#fef7e6]/50"
                        >
                          <div>
                            <span className="font-mono font-bold text-[#b57917]">
                              {r.requestCode}
                            </span>{" "}
                            <span className="font-semibold text-slate-800">
                              {r.equipmentName}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {r.startDate} &rarr; {r.dueDate}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                                r.status
                              )}`}
                            >
                              {r.status}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-400">
                              View &rarr;
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    disabled={busyId === selectedMember.email}
                    onClick={async () => {
                      if (selectedMember.deactivated) {
                        await handleMemberUpdate(selectedMember.email, {
                          deactivated: false,
                        });
                        setSelectedMember(null);
                      } else {
                        const target = selectedMember;
                        setSelectedMember(null);
                        openDeactivateMemberModal(target);
                      }
                    }}
                    className={`cursor-pointer rounded-xl border px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                      selectedMember.deactivated
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    }`}
                  >
                    {selectedMember.deactivated
                      ? "Reactivate Account"
                      : "Deactivate Account"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMember(null)}
                    className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Equipment Details Modal */}
      {selectedEquipment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedEquipment(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs font-bold text-[#b57917]">
                  {selectedEquipment.serialCode}
                </p>
                <h3 className="mt-0.5 text-base font-bold text-slate-900">
                  {selectedEquipment.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedEquipment.brandModel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEquipment(null)}
                className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="flex h-60 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3">
                <img
                  src={getEquipmentPhotoUrl(selectedEquipment)}
                  alt={selectedEquipment.name}
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              </div>

              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">
                    Category
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {selectedEquipment.category}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">
                    Condition
                  </p>
                  <span
                    className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${conditionBadgeClass(
                      selectedEquipment.condition
                    )}`}
                  >
                    {selectedEquipment.condition}
                  </span>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">
                    Storage Location
                  </p>
                  <p className="mt-0.5 font-medium text-slate-800">
                    {selectedEquipment.storageLocation}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">
                    Units Available
                  </p>
                  <p className="mt-0.5 font-bold text-slate-900">
                    {selectedEquipment.availableUnits} /{" "}
                    {selectedEquipment.totalUnits} units
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => {
                  const target = selectedEquipment;
                  setSelectedEquipment(null);
                  setEqDeleteConfirmItem(target);
                }}
                className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                Remove
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = selectedEquipment;
                  setSelectedEquipment(null);
                  openEditEquipmentModal(target);
                }}
                className="cursor-pointer rounded-xl bg-[#dca03a] px-4 py-2 text-xs font-bold text-[#141926] hover:bg-[#c78d28]"
              >
                Edit Equipment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discard Equipment Changes Confirmation Modal */}
      {eqDiscardConfirmOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setEqDiscardConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              Discard Changes?
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              Any unsaved equipment details you entered will be lost if you close
              now.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEqDiscardConfirmOpen(false)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setEqDiscardConfirmOpen(false);
                  setEqModalOpen(false);
                }}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove Equipment Confirmation Modal */}
      {eqDeleteConfirmItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setEqDeleteConfirmItem(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              {eqDeleteConfirmItem.category === "Campus Facilities"
                ? "Remove Facility?"
                : "Remove Equipment?"}
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              Are you sure you want to remove{" "}
              <span className="font-semibold text-slate-900">
                {eqDeleteConfirmItem.name}
              </span>{" "}
              ({eqDeleteConfirmItem.serialCode}) from{" "}
              {eqDeleteConfirmItem.category === "Campus Facilities"
                ? "campus facilities"
                : "the inventory"}
              ?
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEqDeleteConfirmItem(null)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === eqDeleteConfirmItem.id}
                onClick={async () => {
                  const target = eqDeleteConfirmItem;
                  setEqDeleteConfirmItem(null);
                  await handleDeleteEquipment(target);
                }}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Yes, Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Notifications Modal */}
      {notificationsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setNotificationsOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Admin Notifications
                </h3>
                <p className="text-[11px] text-slate-500">
                  Pending borrow, facility, and account requests
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotificationsOpen(false)}
                className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {adminNotifications.length === 0 ? (
                <p className="rounded-xl border border-slate-100 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  All caught up! No pending requests right now.
                </p>
              ) : (
                adminNotifications.map((notif) => (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => {
                      setNotificationsOpen(false);
                      setView(notif.targetView);
                    }}
                    className="w-full cursor-pointer rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-[#dca03a] hover:bg-[#fef7e6]/50"
                  >
                    <p className="text-xs font-bold text-slate-900">
                      {notif.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {notif.subtitle}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Audit Log Details Modal */}
      {selectedAuditLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedAuditLog(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                      selectedAuditLog.category === "Borrow"
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : selectedAuditLog.category === "Inventory"
                        ? "border-indigo-200 bg-indigo-50 text-indigo-800"
                        : selectedAuditLog.category === "Account"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-slate-200 bg-slate-100 text-slate-700"
                    }`}
                  >
                    {selectedAuditLog.category}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {selectedAuditLog.id}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">
                  {selectedAuditLog.action}
                </h3>
                <p className="text-xs text-slate-500">
                  {new Date(selectedAuditLog.timestamp).toLocaleString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAuditLog(null)}
                className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">
                    Performed By
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {selectedAuditLog.actorName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedAuditLog.actorEmail}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase">
                    Actor Role
                  </p>
                  <p className="mt-0.5 font-semibold text-slate-900">
                    {selectedAuditLog.actorRole}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-[11px] font-semibold text-slate-400 uppercase">
                  Target
                </p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {selectedAuditLog.target}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-[11px] font-semibold text-slate-400 uppercase">
                  Full Details
                </p>
                <p className="mt-1 leading-relaxed text-slate-700">
                  {selectedAuditLog.details || "No additional details recorded."}
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setSelectedAuditLog(null)}
                className="cursor-pointer rounded-xl bg-[#111c2d] px-4 py-2 text-xs font-bold text-[#dca03a] hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Deactivate Member Reason Modal */}
      {deactivatingMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setDeactivatingMember(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              Deactivate Member Account
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Select a reason for deactivating{" "}
              <span className="font-semibold text-slate-900">
                {deactivatingMember.fullName}
              </span>{" "}
              ({deactivatingMember.email}). They will not be able to sign in or
              borrow until reactivated.
            </p>

            <div className="mt-4 space-y-2">
              <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                Reason(s) for Deactivation *
              </p>
              {ADMIN_DEACTIVATE_REASONS.map((reason) => {
                const checked = deactivateReasons.includes(reason);
                return (
                  <label
                    key={reason}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition ${
                      checked
                        ? "border-rose-300 bg-rose-50/70 font-semibold text-rose-900"
                        : "border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setDeactivateError(null);
                        setDeactivateReasons((prev) =>
                          prev.includes(reason)
                            ? prev.filter((r) => r !== reason)
                            : [...prev, reason]
                        );
                      }}
                      className="h-3.5 w-3.5 accent-rose-600"
                    />
                    <span>{reason}</span>
                  </label>
                );
              })}
            </div>

            <div className="mt-3">
              <label
                htmlFor="admin-deactivate-note"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Additional Details{" "}
                {deactivateReasons.includes("Other") ? "*" : "(Optional)"}
              </label>
              <textarea
                id="admin-deactivate-note"
                rows={3}
                value={deactivateNote}
                onChange={(e) => {
                  setDeactivateError(null);
                  setDeactivateNote(e.target.value);
                }}
                placeholder="Provide details or instructions for the member..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#dca03a] focus:bg-white"
              />
            </div>

            {deactivateError && (
              <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {deactivateError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setDeactivatingMember(null)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deactivatingMember.email}
                onClick={async () => {
                  const trimmedNote = deactivateNote.trim();
                  if (
                    deactivateReasons.length === 0 &&
                    trimmedNote.length === 0
                  ) {
                    setDeactivateError(
                      "Please select at least one reason or enter details before deactivating."
                    );
                    return;
                  }
                  if (
                    deactivateReasons.includes("Other") &&
                    trimmedNote.length === 0
                  ) {
                    setDeactivateError(
                      "Please enter details for selecting 'Other'."
                    );
                    return;
                  }
                  const ok = await handleMemberUpdate(
                    deactivatingMember.email,
                    {
                      deactivated: true,
                      deactivationReasons:
                        deactivateReasons.length > 0
                          ? deactivateReasons
                          : ["Reason provided in note"],
                      deactivationNote: trimmedNote || undefined,
                    }
                  );
                  if (ok) {
                    setDeactivatingMember(null);
                  }
                }}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {busyId === deactivatingMember.email
                  ? "Deactivating..."
                  : "Confirm Deactivate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Decline Request Confirmation & Reason Modal */}
      {decliningRequest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setDecliningRequest(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">
              Decline Request?
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Are you sure you want to decline{" "}
              <span className="font-mono font-bold text-[#b57917]">
                {decliningRequest.requestCode}
              </span>{" "}
              ({decliningRequest.equipmentName}) for{" "}
              <span className="font-semibold text-slate-900">
                {decliningRequest.borrowerName}
              </span>
              ? Please state a reason below.
            </p>

            <div className="mt-4">
              <label
                htmlFor="decline-reason-box"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Reason for Declining *
              </label>
              <textarea
                id="decline-reason-box"
                rows={3}
                value={declineReasonText}
                onChange={(e) => {
                  setDeclineReasonError(null);
                  setDeclineReasonText(e.target.value);
                }}
                placeholder="e.g. Equipment reserved for scheduled lab exam, or incomplete request letter..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#dca03a] focus:bg-white"
              />
              {declineReasonError && (
                <p className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {declineReasonError}
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setDecliningRequest(null)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === decliningRequest.id}
                onClick={async () => {
                  const trimmed = declineReasonText.trim();
                  if (trimmed.length < 3) {
                    setDeclineReasonError(
                      "Please state a reason before declining this request."
                    );
                    return;
                  }
                  const ok = await handleUpdateRequestStatus(
                    decliningRequest.id,
                    "Declined",
                    undefined,
                    trimmed
                  );
                  if (ok) {
                    setDecliningRequest(null);
                  }
                }}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                {busyId === decliningRequest.id
                  ? "Declining..."
                  : "Confirm Decline"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logout Confirmation Modal */}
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
              Are you sure you want to log out of the JDJS Admin Control Console?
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
                onClick={async () => {
                  setLogoutConfirmOpen(false);
                  if (!(await onSignOut())) {
                    setNotice({ type: "error", message: "Unable to sign out. Try again shortly." });
                  }
                }}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

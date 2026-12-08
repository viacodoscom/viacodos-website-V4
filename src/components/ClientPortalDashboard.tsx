"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Clock,
  CheckCircle2,
  Bot,
  Calendar,
  FileSignature,
  LogOut,
  Plus,
  ExternalLink,
  Video,
  Users,
  MessageSquare,
  ClipboardList,
  Send,
  CreditCard,
  FolderKanban,
  ArrowRight,
  Bell,
  Download,
  Lock,
  Landmark,
  UserCheck,
} from "lucide-react";
import { PortalManagementConnectPanel } from "@/components/PortalManagementConnectPanel";
import { INITIAL_DEPOSIT_CAP_USD, isCappedInitialDeposit } from "@/lib/billing-math";
import {
  MeetingTimeWithAllTimezones,
  TimezoneSlotPicker,
} from "@/components/TimezoneSchedulingTools";
import {
  detectLocalTimezone,
  getExternalMeetingPlatformLabel,
  getLocalSlotInputValue,
  isValidIanaTimezone,
  localSlotToUtcIso,
} from "@/lib/timezone";
import {
  LIVE_MEETING_PLATFORMS,
  type LiveMeetingPlatform,
  canCompleteLiveMeeting,
  formatRemainingDuration,
  getLiveMeetingPlatformLabel,
  normalizeLiveMeetingPlatform,
} from "@/lib/interview-policy";
import { useE2eePortalChannel } from "@/lib/use-e2ee-chat";
import type { DecryptedTextResult } from "@/lib/e2ee-client";

interface BillingPlanItem {
  id: string;
  pipelineRequestId: string;
  profileCode: string;
  roleTitle: string;
  planType?: "MONTHLY" | "WEEKLY" | "TASK_BASED";
  totalDurationCycles?: number;
  priceConfigured?: boolean;
  paymentGateLocked?: boolean;
  fullMonthlyRateUsd: number;
  initialDepositUsd: number;
  firstMonthBalanceUsd: number;
  currentCycleNumber: number;
  nextDueDate: string;
  recurringDayOfMonth: number;
  reminderSentAt: string | null;
  reminderMessage: string | null;
  lastPaidAt: string | null;
  status: string;
  amountDueNowUsd: number;
  cycleLabel: string;
  nextPurpose: "STAFF_ONBOARDING" | "STAFF_MONTH_END";
  activeInvoiceNo?: string | null;
}

interface BillingInvoiceItem {
  id: string;
  invoiceNo: string;
  planId: string;
  pipelineRequestId: string;
  profileCode: string;
  cycleNumber: number;
  cycleLabel: string;
  sowReference: string;
  invoiceDate: string;
  dueDate: string;
  periodLabel: string;
  description: string;
  engineerLabel: string;
  amountUsd: number;
  status: string;
  paidOrderRef: string | null;
}

interface ProjectTaskUnitItem {
  id: string;
  projectName: string;
  title: string;
  description: string | null;
  unitPriceUsd: number;
  taskUnitsCount: number;
  totalAmountUsd: number;
  status: string;
  paymentStatus: string;
  paymentRef: string | null;
  paidAt: string | null;
}

type ManualGatewayId = "BANK_TRANSFER" | "WESTERN_UNION" | "BANK_DEPOSIT";
type PaymentGatewayId = "PAYHERE" | ManualGatewayId;

interface BankTransferInfo {
  beneficiaryName: string;
  bankName: string;
  bankAddress?: string;
  country?: string;
  accountNumber: string;
  swiftCode: string;
  branchCode?: string;
  bankCode?: string;
  branchName: string;
  instructions: string;
}

interface WesternUnionInfo {
  receiverName: string;
  nicNumber?: string;
  country: string;
  city: string;
  contactEmail: string;
  instructions: string;
}

interface PaymentProviderStatus {
  configured: boolean;
  mode: string;
  missingEnv: string[];
}

interface PaymentTxItem {
  id: string;
  orderRef: string;
  purpose: string;
  targetId: string;
  itemLabel: string;
  provider: string;
  amountUsd: number;
  status: string;
  externalRef?: string | null;
  bankSlipPath?: string | null;
  bankSlipName?: string | null;
  bankSlipUploadedAt?: string | null;
  bankSlipExpiresAt?: string | null;
  paidAt: string | null;
}

const PIPELINE_STAGES = [
  "REQUESTED",
  "APPROVED",
  "INTERVIEW",
  "MEETING",
  "CONTRACT",
  "PAYMENT",
  "HIRED",
] as const;

interface PipelineItem {
  id: string;
  stage: string;
  requestNotes: string | null;
  adminApprovalNotes: string | null;
  releasedDossier: {
    profileCode?: string;
    headline?: string;
    executiveSummary?: string;
    yearsExperience?: number;
    architectureStrengths?: string[];
    timezoneOverlap?: string;
    availability?: string;
    industries?: string[];
    vettingScores?: Record<string, string>;
    projects?: Array<{
      title: string;
      scope: string;
      outcome: string;
      stack?: string[];
    }>;
    educationAndCertifications?: string;
    customHighlights?: string;
    projectPlan?: {
      isProjectBased?: boolean;
      planTitle?: string;
      deadline?: string;
      targetCountry?: string;
      costSavingExpectation?: string;
      expertiseLevel?: string;
      planDescription?: string;
    };
    uploadedCustomCvName?: string | null;
    releasedAt?: string;
  } | null;
  talent: {
    id: string;
    profileCode: string;
    domainName: string;
    roleTitle: string;
    yearsExperience: number;
    monthlyRateUsd: number;
    placementStatus: string;
    skills: string[];
  };
  interviews: Array<{
    id: string;
    token: string;
    interviewMode?: "AI" | "LIVE" | "AGENT";
    meetingCode?: string | null;
    meetingUrl?: string | null;
    meetingPlatform?: string | null;
    externalMeetingUrl?: string | null;
    externalMeetingId?: string | null;
    externalMeetingPassword?: string | null;
    targetDriveFolderId?: string | null;
    driveFileUrl?: string | null;
    driveFileName?: string | null;
    driveUploadStatus?: string | null;
    driveUploadError?: string | null;
    scheduledSlot: string;
    timezone: string;
    questionsJson: string;
    status: string;
    recordingUrl: string | null;
    transcriptJson: string | null;
    aiSummary: string | null;
    overallScore: number | null;
  }>;
  meetings: Array<{
    id: string;
    scheduledSlot: string;
    timezone: string;
    meetingLink: string | null;
    meetingPlatform?: string | null;
    externalMeetingUrl?: string | null;
    externalMeetingId?: string | null;
    externalMeetingPassword?: string | null;
    notes: string | null;
    status: string;
  }>;
  signatureRequests: Array<{
    id: string;
    token: string;
    documentTitle: string;
    status: string;
    signedPdfPath: string | null;
  }>;
  engineerContractStatus?: string;
  engineerContractSigned?: boolean;
  engineerContractSignedAt?: string | null;
}

interface ClientInfo {
  id: string;
  name: string;
  email: string;
  companyName: string;
  verificationStatus: string;
  verificationNotes: string | null;
}

async function safeReadJson(res: Response): Promise<Record<string, any>> {
  try {
    const raw = await res.text();
    if (!raw || !raw.trim()) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function Step3LiveMeetingDoneControl({
  scheduledSlot,
  busy,
  onComplete,
}: {
  scheduledSlot: string;
  busy: boolean;
  onComplete: () => void;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const gate = canCompleteLiveMeeting(scheduledSlot, nowMs);

  useEffect(() => {
    setNowMs(Date.now());
  }, [scheduledSlot]);

  useEffect(() => {
    if (gate.allowed) return;
    // Tick smoothly every 10s when far away, or 1s when <= 2 mins remain, without re-rendering parent portal
    const intervalMs = gate.remainingMs <= 120_000 ? 1000 : 15_000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    const exactUnlockTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, Math.min(gate.remainingMs + 50, 2_147_483_647));
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(exactUnlockTimer);
    };
  }, [gate.allowed, gate.remainingMs]);

  return gate.allowed ? (
    <button
      type="button"
      disabled={busy}
      onClick={onComplete}
      className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-600 py-2 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
    >
      <CheckCircle2 className="h-3.5 w-3.5" />
      {busy ? "Proceeding to Step 4..." : "Done Meeting — Proceed to Step 4"}
    </button>
  ) : (
    <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-800 text-center space-y-0.5">
      <div className="inline-flex items-center justify-center gap-1 font-semibold">
        <Clock className="h-3 w-3 shrink-0" />
        Done button appears in {formatRemainingDuration(gate.remainingMs)}
      </div>
      <div className="text-[10px] text-amber-700">
        (30 mins after scheduled start time)
      </div>
    </div>
  );
}

export function ClientPortalDashboard() {
  const router = useRouter();
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [requests, setRequests] = useState<PipelineItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal state for Live / Via Codos Agent Interview Scheduling
  const [interviewModalPipe, setInterviewModalPipe] = useState<PipelineItem | null>(null);
  const [editingInterviewId, setEditingInterviewId] = useState<string | null>(null);
  const [interviewModeChoice, setInterviewModeChoice] = useState<"LIVE" | "AGENT">("AGENT");
  const [liveMeetingPlatform, setLiveMeetingPlatform] =
    useState<LiveMeetingPlatform>("ZOOM");
  const [externalMeetingUrl, setExternalMeetingUrl] = useState("");
  const [externalMeetingId, setExternalMeetingId] = useState("");
  const [externalMeetingPassword, setExternalMeetingPassword] = useState("");
  const [interviewSlot, setInterviewSlot] = useState("");
  const [interviewTz, setInterviewTz] = useState("UTC");
  const [liveInterviewNotes, setLiveInterviewNotes] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const [newQuestion, setNewQuestion] = useState("");
  const [completingInterviewId, setCompletingInterviewId] = useState<string | null>(null);
  const [submittingInterview, setSubmittingInterview] = useState(false);
  const [generatingContractPipeId, setGeneratingContractPipeId] = useState<string | null>(null);
  const [retryingDriveToken, setRetryingDriveToken] = useState<string | null>(null);

  // Modal state for Step 4 Management Meeting (Admin Panel & Client only)
  const [meetingModalPipe, setMeetingModalPipe] = useState<PipelineItem | null>(null);
  const [meetingSlot, setMeetingSlot] = useState("");
  const [meetingTz, setMeetingTz] = useState("UTC");
  const [meetingNotes, setMeetingNotes] = useState("");
  const [step4MeetingPlatform, setStep4MeetingPlatform] = useState<LiveMeetingPlatform>("ZOOM");
  const [meetingExternalUrl, setMeetingExternalUrl] = useState("");
  const [meetingExternalId, setMeetingExternalId] = useState("");
  const [meetingExternalPassword, setMeetingExternalPassword] = useState("");
  const [submittingMeeting, setSubmittingMeeting] = useState(false);
  const [editingNoteMap, setEditingNoteMap] = useState<Record<string, string>>({});

  // Multi-engineer request modal inside Client Portal
  const [requestEngineersModalOpen, setRequestEngineersModalOpen] = useState(false);
  const [benchProfiles, setBenchProfiles] = useState<
    Array<{
      id: string;
      profileCode: string;
      category: string;
      domainName: string;
      roleTitle: string;
      yearsExperience: number;
      monthlyRateUsd: number;
      availability: string;
      placementStatus: string;
      inActivePipeline?: boolean;
      skills: string[];
    }>
  >([]);
  const [loadingBench, setLoadingBench] = useState(false);
  const [loadingMoreBench, setLoadingMoreBench] = useState(false);
  const [benchPage, setBenchPage] = useState(1);
  const [benchHasMore, setBenchHasMore] = useState(false);
  const [benchTotalCount, setBenchTotalCount] = useState(0);
  const [benchSearch, setBenchSearch] = useState("");
  const [selectedRequestTalentIds, setSelectedRequestTalentIds] = useState<string[]>([]);
  const [batchRequestNotes, setBatchRequestNotes] = useState("");
  const [submittingBatchRequest, setSubmittingBatchRequest] = useState(false);

  const e2ee = useE2eePortalChannel("client");
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [messagesByPipe, setMessagesByPipe] = useState<
    Record<
      string,
      Array<{ id: string; senderRole: string; senderName: string; body: string; createdAt: string }>
    >
  >({});
  const [decryptedPipeMsgs, setDecryptedPipeMsgs] = useState<
    Record<string, Record<string, DecryptedTextResult>>
  >({});
  const [tasksByPipe, setTasksByPipe] = useState<
    Record<
      string,
      Array<{
        id: string;
        title: string;
        status: string;
        priority: string;
        progressNotes: string | null;
      }>
    >
  >({});
  const [msgDraftMap, setMsgDraftMap] = useState<Record<string, string>>({});
  const [taskTitleDraftMap, setTaskTitleDraftMap] = useState<Record<string, string>>({});

  // Clear separation: Staff Augmentation | Project-Only Task-Unit | Unified Payments | Via Codos Management
  const [portalTab, setPortalTab] = useState<"staff" | "project" | "payments" | "management">("staff");
  const [highlightedRequestId, setHighlightedRequestId] = useState<string | null>(null);
  const [projectUnits, setProjectUnits] = useState<ProjectTaskUnitItem[]>([]);
  const [billingPlans, setBillingPlans] = useState<BillingPlanItem[]>([]);
  const [sharedRecordings, setSharedRecordings] = useState<
    Array<{
      id: string;
      title: string;
      recordingUrl: string;
      driveFileUrl?: string | null;
      platformLabel?: string | null;
      profileCode?: string | null;
      notes?: string | null;
      sharedAt: string;
    }>
  >([]);
  const [unitForm, setUnitForm] = useState({
    projectName: "",
    title: "",
    description: "",
    unitPriceUsd: "300",
    taskUnitsCount: "1",
  });
  const [creatingUnit, setCreatingUnit] = useState(false);

  // Payment Gateway state (PayHere, Bank Transfer, Western Union)
  const [providerStatuses, setProviderStatuses] = useState<
    Record<PaymentGatewayId, PaymentProviderStatus> | null
  >(null);
  const [bankDetails, setBankDetails] = useState<BankTransferInfo | null>(null);
  const [westernUnionDetails, setWesternUnionDetails] = useState<WesternUnionInfo | null>(null);
  const [supportEmail, setSupportEmail] = useState<string>("info@viacodos.com");
  const [maxManualAttempts, setMaxManualAttempts] = useState<number>(3);
  const [bankTransferSession, setBankTransferSession] = useState<{
    orderRef: string;
    provider: ManualGatewayId;
    amountUsd: number;
    itemLabel: string;
    expiresAt: string;
    attemptNumber: number;
  } | null>(null);
  const [bankCountdownSec, setBankCountdownSec] = useState(0);
  const [bankSlipFile, setBankSlipFile] = useState<File | null>(null);
  const [senderBank, setSenderBank] = useState("");
  const [transferRefInput, setTransferRefInput] = useState("");
  const [bankSuccessMsg, setBankSuccessMsg] = useState<string | null>(null);
  const [paymentTransactions, setPaymentTransactions] = useState<PaymentTxItem[]>([]);
  const [invoices, setInvoices] = useState<BillingInvoiceItem[]>([]);
  const [paymentModal, setPaymentModal] = useState<{
    purpose: "PROJECT_TASK_UNIT" | "STAFF_ONBOARDING" | "STAFF_MONTH_END";
    targetId: string;
    title: string;
    amountUsd: number;
  } | null>(null);
  const [selectedGateway, setSelectedGateway] = useState<PaymentGatewayId>("PAYHERE");
  const [processingGateway, setProcessingGateway] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [cvBusyPipeId, setCvBusyPipeId] = useState<string | null>(null);
  const [cvPreviewModal, setCvPreviewModal] = useState<{
    profileCode: string;
    blobUrl: string;
    filename: string;
  } | null>(null);

  const loadPaymentInfo = async () => {
    try {
      const res = await fetch("/api/portal/payments", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setProviderStatuses(data.providers || null);
        setBankDetails(data.bankDetails || null);
        setWesternUnionDetails(data.westernUnionDetails || null);
        if (typeof data.contactEmail === "string" && data.contactEmail.trim()) {
          setSupportEmail(data.contactEmail.trim());
        }
        if (typeof data.maxManualAttempts === "number" && data.maxManualAttempts > 0) {
          setMaxManualAttempts(data.maxManualAttempts);
        }
        setPaymentTransactions(data.transactions || []);
        setBillingPlans(data.billingPlans || []);
        setInvoices(data.invoices || []);
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  const loadProjectUnits = async () => {
    try {
      const res = await fetch("/api/portal/project-units", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setProjectUnits(data.units || []);
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  const loadCollaboration = async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch("/api/portal/collaboration", { cache: "no-store" });
      if (res.ok) {
        const col = await res.json();
        setMessagesByPipe(col.messagesByPipe || {});
        setTasksByPipe(col.tasksByPipe || {});
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  const refreshPipelineSilent = async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch("/api/portal/requests", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.client) setClient(data.client);
        if (Array.isArray(data.requests)) setRequests(data.requests);
        if (Array.isArray(data.sharedRecordings)) setSharedRecordings(data.sharedRecordings);
      }
      await loadPaymentInfo();
    } catch {
      // Ignore transient poll errors
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [reqResult] = await Promise.all([
        fetch("/api/portal/requests", { cache: "no-store" }),
        loadCollaboration(),
        loadProjectUnits(),
        loadPaymentInfo(),
      ]);
      if (reqResult.status === 401) {
        router.push("/portal/login");
        return;
      }
      const data = await reqResult.json();
      setClient(data.client);
      setRequests(data.requests || []);
      setSharedRecordings(data.sharedRecordings || []);
      if (typeof window !== "undefined") {
        const sp = new URLSearchParams(window.location.search);
        const tabParam = sp.get("tab");
        if (
          tabParam === "staff" ||
          tabParam === "project" ||
          tabParam === "payments" ||
          tabParam === "management"
        ) {
          setPortalTab(tabParam);
        }
        const reqParam = sp.get("request");
        if (reqParam) {
          setPortalTab("staff");
          setHighlightedRequestId(reqParam);
          window.setTimeout(() => {
            const el = document.getElementById(`pipeline-${reqParam}`);
            if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 200);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProjectUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitForm.projectName.trim() || !unitForm.title.trim()) return;
    setCreatingUnit(true);
    try {
      const res = await fetch("/api/portal/project-units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_UNIT",
          projectName: unitForm.projectName,
          title: unitForm.title,
          description: unitForm.description,
          unitPriceUsd: Number(unitForm.unitPriceUsd || 250),
          taskUnitsCount: Number(unitForm.taskUnitsCount || 1),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setUnitForm({
          projectName: "",
          title: "",
          description: "",
          unitPriceUsd: "300",
          taskUnitsCount: "1",
        });
        setActionMsg("Project Task Unit created under Pay-Per-Task-Unit billing.");
        await loadProjectUnits();
      } else {
        alert(data.error || "Unable to create task unit.");
      }
    } finally {
      setCreatingUnit(false);
    }
  };

  useEffect(() => {
    if (!bankTransferSession) {
      setBankCountdownSec(0);
      return;
    }
    const updateTimer = () => {
      const rem = Math.max(
        0,
        Math.floor((new Date(bankTransferSession.expiresAt).getTime() - Date.now()) / 1000)
      );
      setBankCountdownSec(rem);
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [bankTransferSession]);

  const getManualMethodLabel = (provider: ManualGatewayId): string =>
    provider === "WESTERN_UNION"
      ? "Western Union"
      : provider === "BANK_DEPOSIT"
        ? "Bank Deposit"
        : "Bank Transfer";

  const formatCountdownRemaining = (totalSec: number): string => {
    const safe = Math.max(0, Math.floor(totalSec));
    const days = Math.floor(safe / 86400);
    const hrs = String(Math.floor((safe % 86400) / 3600)).padStart(2, "0");
    const mins = String(Math.floor((safe % 3600) / 60)).padStart(2, "0");
    const secs = String(safe % 60).padStart(2, "0");
    if (days > 0) return `${days}d ${hrs}:${mins}:${secs}`;
    if (safe >= 3600) return `${hrs}:${mins}:${secs}`;
    return `${mins}:${secs}`;
  };

  const getManualFailedAttempts = (
    purpose: string,
    targetId: string,
    provider: ManualGatewayId
  ): number => {
    const planLastPaid =
      purpose === "STAFF_MONTH_END"
        ? billingPlans.find((b) => b.pipelineRequestId === targetId)?.lastPaidAt || null
        : null;
    const now = Date.now();
    return paymentTransactions.filter((tx) => {
      if (tx.purpose !== purpose || tx.targetId !== targetId || tx.provider !== provider) {
        return false;
      }
      if (planLastPaid && (tx as unknown as { createdAt?: string }).createdAt) {
        if (String((tx as unknown as { createdAt?: string }).createdAt) <= planLastPaid) {
          return false;
        }
      }
      if (tx.status === "FAILED") return true;
      // Treat an un-uploaded expired pending session as failed even before next poll
      if (
        tx.status === "PENDING" &&
        !tx.bankSlipPath &&
        tx.bankSlipExpiresAt &&
        new Date(tx.bankSlipExpiresAt).getTime() <= now
      ) {
        return true;
      }
      return false;
    }).length;
  };

  const handleStartManualTransfer = async (
    provider: ManualGatewayId,
    retryOrderRef?: string | null
  ) => {
    if (!paymentModal) return;
    setProcessingGateway(true);
    setPaymentError(null);
    setBankSuccessMsg(null);
    const windowDesc = provider === "BANK_DEPOSIT" ? "4-day deposit" : "45-minute transfer";
    try {
      const res = await fetch("/api/portal/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "START_MANUAL_TRANSFER",
          provider,
          purpose: paymentModal.purpose,
          targetId: paymentModal.targetId,
          ...(retryOrderRef ? { retryOrderRef } : {}),
        }),
      });
      const data = await res.json();
      if (data.contactEmail) setSupportEmail(String(data.contactEmail));
      if (!res.ok) {
        if (retryOrderRef) setBankTransferSession(null);
        setPaymentError(data.error || "Unable to start upload session.");
        await loadPaymentInfo();
        return;
      }
      if (data.bankDetails) setBankDetails(data.bankDetails);
      if (data.westernUnionDetails) setWesternUnionDetails(data.westernUnionDetails);
      setBankTransferSession({
        orderRef: String(data.orderRef),
        provider,
        amountUsd: Number(data.amountUsd || paymentModal.amountUsd),
        itemLabel: String(data.itemLabel || paymentModal.title),
        expiresAt: String(data.expiresAt),
        attemptNumber: Number(data.attemptNumber || 1),
      });
      setBankSlipFile(null);
      setSenderBank("");
      setTransferRefInput("");
      await loadPaymentInfo();
    } catch {
      setPaymentError(`Network error starting ${windowDesc} upload window.`);
    } finally {
      setProcessingGateway(false);
    }
  };

  const handleBankSlipUpload = async () => {
    if (!bankTransferSession) return;
    const isWu = bankTransferSession.provider === "WESTERN_UNION";
    const isDeposit = bankTransferSession.provider === "BANK_DEPOSIT";
    const methodLabel = getManualMethodLabel(bankTransferSession.provider);
    const windowLabel = isDeposit ? "4-day" : "45-minute";
    const slipLabel = isWu
      ? "Western Union Receipt"
      : isDeposit
        ? "Bank Deposit Slip"
        : "Bank Payslip / Digital Payslip";
    if (bankCountdownSec <= 0) {
      setPaymentError(
        `The ${windowLabel} upload window has expired. Please try again with a new ${methodLabel} attempt.`
      );
      return;
    }
    if (isWu && transferRefInput.trim().length < 3) {
      setPaymentError("Enter your Western Union MTCN / Receipt Reference (at least 3 characters).");
      return;
    }
    if (!bankSlipFile) {
      setPaymentError(`Select your ${slipLabel} file (PDF, PNG, JPG, or WEBP).`);
      return;
    }
    setProcessingGateway(true);
    setPaymentError(null);
    try {
      const fd = new FormData();
      fd.set("orderRef", bankTransferSession.orderRef);
      if (transferRefInput.trim()) fd.set("bankReference", transferRefInput.trim());
      if (senderBank.trim()) fd.set("senderBank", senderBank.trim());
      fd.set("slipFile", bankSlipFile);

      const res = await fetch("/api/portal/payments/bank-slip", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPaymentError(data.error || `Failed to upload ${methodLabel} slip.`);
        await loadPaymentInfo();
        return;
      }
      setBankSuccessMsg(
        data.message ||
          `${methodLabel} slip uploaded (${bankTransferSession.orderRef}). Please wait for Admin approval & task unlock.`
      );
      setBankTransferSession(null);
      setBankSlipFile(null);
      setSenderBank("");
      setTransferRefInput("");
      await loadPaymentInfo();
    } catch {
      setPaymentError(`Network error while uploading ${methodLabel} slip.`);
    } finally {
      setProcessingGateway(false);
    }
  };

  const handleGatewayCheckout = async () => {
    if (!paymentModal) return;
    if (
      selectedGateway === "BANK_TRANSFER" ||
      selectedGateway === "WESTERN_UNION" ||
      selectedGateway === "BANK_DEPOSIT"
    ) {
      await handleStartManualTransfer(selectedGateway);
      return;
    }
    setProcessingGateway(true);
    setPaymentError(null);
    setBankSuccessMsg(null);
    try {
      const res = await fetch("/api/portal/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "INITIATE",
          provider: selectedGateway,
          purpose: paymentModal.purpose,
          targetId: paymentModal.targetId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPaymentError(data.error || "Unable to start payment checkout.");
        return;
      }

      if (data.mode === "FORM_POST" && data.actionUrl && data.fields) {
        const form = document.createElement("form");
        form.method = "POST";
        form.action = String(data.actionUrl);
        Object.entries(data.fields as Record<string, string>).forEach(([k, v]) => {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = k;
          input.value = String(v);
          form.appendChild(input);
        });
        document.body.appendChild(form);
        form.submit();
        return;
      }

      if (data.checkoutUrl) {
        window.location.href = String(data.checkoutUrl);
      }
    } catch {
      setPaymentError("Network error while connecting to payment gateway.");
    } finally {
      setProcessingGateway(false);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get("payment");
    const vcOrder = params.get("vcOrder");
    const provider = params.get("provider");
    if (paymentState === "success" && vcOrder) {
      setActionMsg(
        `Checkout returned from ${provider || "payment gateway"} (${vcOrder}). Status syncs once webhook confirms.`
      );
      void loadData();
    } else if (paymentState === "cancelled") {
      setActionMsg(`Payment checkout (${vcOrder || provider || ""}) was cancelled.`);
      void loadData();
    } else {
      void loadData();
    }

    const timer = setInterval(() => void loadCollaboration(), 30000);
    const pipelineTimer = setInterval(() => void refreshPipelineSilent(), 45000);
    return () => {
      clearInterval(timer);
      clearInterval(pipelineTimer);
    };
  }, []);

  const { decryptMessages: decryptClientPipeMessages } = e2ee;

  useEffect(() => {
    let cancelled = false;
    const pipeEntries = Object.entries(messagesByPipe);
    if (pipeEntries.length === 0) {
      setDecryptedPipeMsgs({});
      return;
    }
    void Promise.all(
      pipeEntries.map(async ([pid, msgs]) => {
        const map = await decryptClientPipeMessages(msgs, `pipe:${pid}`);
        return [pid, map] as const;
      })
    ).then((pairs) => {
      if (!cancelled) setDecryptedPipeMsgs(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
  }, [decryptClientPipeMessages, messagesByPipe]);

  const closeCvPreviewModal = () => {
    setCvPreviewModal((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  };

  const triggerBlobDownload = (blobUrl: string, filename: string) => {
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const fetchPdfBlobUrl = async (url: string, errorLabel: string): Promise<string | null> => {
    try {
      const res = await fetch(url, { credentials: "include", cache: "no-store" });
      if (!res.ok) {
        const errData = await safeReadJson(res);
        setActionMsg(
          errData.error || `Unable to load ${errorLabel} (${res.status}). Please sign in again and retry.`
        );
        return null;
      }
      const rawBuf = await res.arrayBuffer();
      return URL.createObjectURL(new Blob([rawBuf], { type: "application/pdf" }));
    } catch {
      setActionMsg(`Network error loading ${errorLabel}. Please refresh the page and try again.`);
      return null;
    }
  };

  const handleOpenReleasedCv = async (
    pipeId: string,
    profileCode: string,
    downloadMode: boolean
  ) => {
    setCvBusyPipeId(pipeId);
    try {
      const url = `/api/portal/requests/${encodeURIComponent(pipeId)}/cv${downloadMode ? "?download=1" : ""}`;
      const blobUrl = await fetchPdfBlobUrl(url, "CV PDF");
      if (!blobUrl) return;
      const filename = `${profileCode}-Released-CV.pdf`;

      if (downloadMode) {
        triggerBlobDownload(blobUrl, filename);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      } else {
        setCvPreviewModal((prev) => {
          if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
          return { profileCode, blobUrl, filename };
        });
      }
    } finally {
      setCvBusyPipeId(null);
    }
  };

  const handleDownloadSignedAgreementPdf = async (token: string, documentTitle: string) => {
    const url = `/api/sign/${encodeURIComponent(token)}/pdf?portal=client&download=1`;
    const blobUrl = await fetchPdfBlobUrl(url, "Signed Agreement PDF");
    if (!blobUrl) return;
    const safeName = `${documentTitle.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}-SIGNED.pdf`;
    triggerBlobDownload(blobUrl, safeName);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
  };

  const handleSendClientMessage = async (pipeId: string) => {
    const text = (msgDraftMap[pipeId] || "").trim();
    if (!text) return;
    const targetPipe = requests.find((r) => r.id === pipeId);
    const { body: payloadBody } = targetPipe
      ? await e2ee.encryptOutgoing(text, `engineer:${targetPipe.talent.id}`, `pipe:${pipeId}`)
      : { body: text };
    const res = await fetch("/api/portal/collaboration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pipelineRequestId: pipeId, type: "MESSAGE", body: payloadBody }),
    });
    if (res.ok) {
      setMsgDraftMap({ ...msgDraftMap, [pipeId]: "" });
      await loadCollaboration();
    }
  };

  const handleAssignTaskToEngineer = async (pipeId: string) => {
    const title = (taskTitleDraftMap[pipeId] || "").trim();
    if (!title) return;
    const res = await fetch("/api/portal/collaboration", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pipelineRequestId: pipeId,
        type: "TASK",
        title,
        priority: "HIGH",
      }),
    });
    if (res.ok) {
      setTaskTitleDraftMap({ ...taskTitleDraftMap, [pipeId]: "" });
      setActionMsg("Task assigned directly to the engineer's portal.");
      await loadCollaboration();
    }
  };

  const [removingPipeId, setRemovingPipeId] = useState<string | null>(null);

  const handleRemoveEngineer = async (pipe: PipelineItem) => {
    const lateStage = ["CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);
    const promptMsg = lateStage
      ? `Submit a removal request to Via Codos Management for ${pipe.talent.profileCode} (currently at Stage: ${pipe.stage})?\n\nOptional reason:`
      : `Remove ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) from your active pipeline?`;
    const reason = window.prompt(promptMsg, "");
    if (reason === null) return;
    setRemovingPipeId(pipe.id);
    try {
      const res = await fetch("/api/portal/requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pipelineRequestId: pipe.id,
          reason: reason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setActionMsg(
          data.mode === "REMOVAL_REQUESTED"
            ? `Removal request submitted for ${pipe.talent.profileCode}. Via Codos Management has been notified.`
            : `${pipe.talent.profileCode} has been removed from your active pipeline.`
        );
        await loadData();
      } else {
        setActionMsg(data.error || "Unable to remove engineer.");
      }
    } finally {
      setRemovingPipeId(null);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/portal/auth/logout", { method: "POST" });
    router.push("/portal/login");
    router.refresh();
  };

  const fetchBenchPage = async (pageNum: number, searchText: string, append: boolean) => {
    if (append) setLoadingMoreBench(true);
    else setLoadingBench(true);
    try {
      const params = new URLSearchParams({
        page: String(pageNum),
        limit: "24",
      });
      if (searchText.trim()) params.set("q", searchText.trim());
      const res = await fetch(`/api/talent?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const incoming = Array.isArray(data.profiles) ? data.profiles : [];
        setBenchProfiles((prev) => (append ? [...prev, ...incoming] : incoming));
        setBenchPage(pageNum);
        setBenchHasMore(Boolean(data.hasMore));
        setBenchTotalCount(Number(data.total ?? incoming.length));
      }
    } finally {
      setLoadingBench(false);
      setLoadingMoreBench(false);
    }
  };

  const openMultiRequestModal = async () => {
    setRequestEngineersModalOpen(true);
    setSelectedRequestTalentIds([]);
    setBatchRequestNotes("");
    setBenchSearch("");
    await fetchBenchPage(1, "", false);
  };

  const toggleRequestTalent = (id: string) => {
    setSelectedRequestTalentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmitBatchEngineerRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedRequestTalentIds.length === 0) return;
    setSubmittingBatchRequest(true);
    try {
      const res = await fetch("/api/portal/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          talentIds: selectedRequestTalentIds,
          requestNotes: batchRequestNotes.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const createdCount = Array.isArray(data.requests) ? data.requests.length : 1;
        const skippedMsg =
          Array.isArray(data.skippedProfileCodes) && data.skippedProfileCodes.length > 0
            ? ` (Skipped already active: ${data.skippedProfileCodes.join(", ")})`
            : "";
        setRequestEngineersModalOpen(false);
        setSelectedRequestTalentIds([]);
        setBatchRequestNotes("");
        setActionMsg(
          `Submitted request for ${createdCount} engineer(s)! Now awaiting Admin approval & CV release.${skippedMsg}`
        );
        await loadData();
      } else {
        alert(data.error || "Unable to submit engineer request.");
      }
    } finally {
      setSubmittingBatchRequest(false);
    }
  };

  const openInterviewModal = (pipe: PipelineItem, mode: "LIVE" | "AGENT" = "LIVE") => {
    const detectedTz = detectLocalTimezone();
    const defaultScheduled = new Date(Date.now() + 30 * 60_000);
    setEditingInterviewId(null);
    setInterviewModeChoice(mode);
    setLiveMeetingPlatform("ZOOM");
    setExternalMeetingUrl("");
    setExternalMeetingId("");
    setExternalMeetingPassword("");
    setInterviewTz(detectedTz);
    setInterviewSlot(getLocalSlotInputValue(defaultScheduled, detectedTz));
    setLiveInterviewNotes("");
    setQuestions([]);
    setNewQuestion("");
    setInterviewModalPipe(pipe);
  };

  const openEditInterviewModal = (
    pipe: PipelineItem,
    iv: PipelineItem["interviews"][number]
  ) => {
    if (iv.status === "COMPLETED") return;
    const mode: "LIVE" | "AGENT" = iv.interviewMode === "LIVE" ? "LIVE" : "AGENT";
    const tz = isValidIanaTimezone(iv.timezone) ? iv.timezone : detectLocalTimezone();
    const parsedDate = new Date(iv.scheduledSlot);
    const slotStr = Number.isNaN(parsedDate.getTime())
      ? getLocalSlotInputValue(new Date(Date.now() + 30 * 60_000), tz)
      : getLocalSlotInputValue(parsedDate, tz);
    let parsedQuestions: string[] = [];
    try {
      const q = JSON.parse(iv.questionsJson || "[]");
      if (Array.isArray(q) && q.length > 0) {
        parsedQuestions = q.map((x) => String(x || "").trim()).filter(Boolean);
      }
    } catch {
      parsedQuestions = [];
    }
    setEditingInterviewId(iv.id);
    setInterviewModeChoice(mode);
    setLiveMeetingPlatform(
      mode === "LIVE"
        ? normalizeLiveMeetingPlatform(
            iv.externalMeetingUrl
              ? iv.meetingPlatform || "THIRD_PARTY"
              : iv.meetingPlatform === "VIACODOS"
                ? "ZOOM"
                : iv.meetingPlatform
          )
        : "ZOOM"
    );
    setExternalMeetingUrl(iv.externalMeetingUrl || "");
    setExternalMeetingId(iv.externalMeetingId || "");
    setExternalMeetingPassword(iv.externalMeetingPassword || "");
    setInterviewTz(tz);
    setInterviewSlot(slotStr);
    setLiveInterviewNotes(
      mode === "LIVE" &&
        parsedQuestions[0] &&
        parsedQuestions[0] !== "Real-time Live Client Interview conducted inside Via Codos Meeting Room."
        ? parsedQuestions[0]
        : ""
    );
    setQuestions(mode === "AGENT" ? parsedQuestions : []);
    setNewQuestion("");
    setInterviewModalPipe(pipe);
  };

  const handleCompleteLiveMeeting = async (interviewId: string) => {
    if (completingInterviewId) return;
    setCompletingInterviewId(interviewId);
    try {
      const res = await fetch("/api/portal/interviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "COMPLETE_LIVE_MEETING",
          interviewId,
        }),
      });
      const data = await safeReadJson(res);
      if (res.ok) {
        setActionMsg(
          "Step 3 Live Meeting marked Done! Proceeding to Step 4 (Meet via Codos Management)."
        );
        await loadData();
      } else {
        alert(data.error || "Unable to complete Step 3 Live Meeting yet.");
      }
    } finally {
      setCompletingInterviewId(null);
    }
  };

  const handleScheduleInterview = async (e: React.FormEvent, instantLive = false) => {
    e.preventDefault();
    if (!interviewModalPipe || submittingInterview) return;
    const isExternalLive = !instantLive && interviewModeChoice === "LIVE";
    if (isExternalLive && !externalMeetingUrl.trim()) {
      alert("Please provide the Zoom / Microsoft Teams / Google Classroom / third-party meeting link.");
      return;
    }
    setSubmittingInterview(true);
    try {
      const isEditing = Boolean(editingInterviewId);
      const effectiveStartNow = Boolean(instantLive);
      const res = await fetch("/api/portal/interviews", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEditing
            ? { interviewId: editingInterviewId }
            : { pipelineRequestId: interviewModalPipe.id }),
          interviewMode: effectiveStartNow ? "LIVE" : interviewModeChoice,
          startNow: effectiveStartNow,
          meetingPlatform: effectiveStartNow
            ? "VIACODOS"
            : interviewModeChoice === "LIVE"
              ? liveMeetingPlatform === "VIACODOS"
                ? "ZOOM"
                : liveMeetingPlatform
              : "VIACODOS",
          externalMeetingUrl: isExternalLive ? externalMeetingUrl.trim() : undefined,
          externalMeetingId: isExternalLive ? externalMeetingId.trim() || undefined : undefined,
          externalMeetingPassword: isExternalLive
            ? externalMeetingPassword.trim() || undefined
            : undefined,
          scheduledSlot:
            effectiveStartNow || !interviewSlot
              ? new Date().toISOString()
              : localSlotToUtcIso(interviewSlot, interviewTz),
          timezone: interviewTz || "UTC",
          notes: interviewModeChoice === "LIVE" ? liveInterviewNotes.trim() || undefined : undefined,
          questions:
            interviewModeChoice === "AGENT"
              ? [...questions, ...(newQuestion.trim() ? [newQuestion.trim()] : [])]
              : questions,
        }),
      });
      const data = await safeReadJson(res);
      if (res.ok) {
        setInterviewModalPipe(null);
        setEditingInterviewId(null);
        setLiveInterviewNotes("");
        setExternalMeetingUrl("");
        setExternalMeetingId("");
        setExternalMeetingPassword("");
        setNewQuestion("");
        if ((effectiveStartNow || interviewModeChoice === "LIVE") && data.meetingUrl) {
          if (effectiveStartNow) {
            router.push(data.meetingUrl);
            return;
          }
          setActionMsg(
            isEditing
              ? `Step 3 Live Meeting updated! Details sent to engineer. Link: ${data.meetingUrl}`
              : `Live Meeting scheduled! Link: ${data.meetingUrl}`
          );
        } else {
          setActionMsg(
            isEditing
              ? "Step 3 Via Codos Agent Interview date/time & questions updated and sent to Admin."
              : "Via Codos Agent Interview request sent to Admin! Once completed, the recording link will appear in Step 3."
          );
        }
        await loadData();
      } else {
        alert(data.error || "Failed to save interview.");
      }
    } finally {
      setSubmittingInterview(false);
    }
  };

  const openMeetingModal = (pipe: PipelineItem) => {
    const detectedTz = detectLocalTimezone();
    setMeetingTz(detectedTz);
    setMeetingSlot(getLocalSlotInputValue(new Date(Date.now() + 30 * 60_000), detectedTz));
    setMeetingNotes("");
    setStep4MeetingPlatform("ZOOM");
    setMeetingExternalUrl("");
    setMeetingExternalId("");
    setMeetingExternalPassword("");
    setMeetingModalPipe(pipe);
  };

  const handleBookMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingModalPipe || submittingMeeting) return;
    const trimmedExt = meetingExternalUrl.trim();
    if (!/^https?:\/\/\S+$/i.test(trimmedExt)) {
      alert(
        "Please enter a valid meeting link starting with https:// or http:// (Zoom, Microsoft Teams, Google Classroom, or external platform)."
      );
      return;
    }
    setSubmittingMeeting(true);
    try {
      const res = await fetch("/api/portal/meetings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pipelineRequestId: meetingModalPipe.id,
          scheduledSlot: localSlotToUtcIso(meetingSlot, meetingTz),
          timezone: meetingTz || "UTC",
          notes: meetingNotes,
          meetingPlatform: step4MeetingPlatform,
          externalMeetingUrl: trimmedExt,
          externalMeetingId: meetingExternalId.trim() || undefined,
          externalMeetingPassword: meetingExternalPassword.trim() || undefined,
        }),
      });
      const data = await safeReadJson(res);
      if (res.ok) {
        const platLabel = getLiveMeetingPlatformLabel(step4MeetingPlatform, trimmedExt);
        setMeetingModalPipe(null);
        setMeetingNotes("");
        setMeetingExternalUrl("");
        setMeetingExternalId("");
        setMeetingExternalPassword("");
        setActionMsg(
          `Step 4 ${platLabel} meeting scheduled & shared with Admin Management! Once the session finishes, Management will click Done Meeting so you can proceed to Step 5.`
        );
        await loadData();
      } else {
        alert(data.error || "Failed to schedule meeting.");
      }
    } finally {
      setSubmittingMeeting(false);
    }
  };

  const handleSaveMeetingNotes = async (meetingId: string) => {
    const notes = editingNoteMap[meetingId] ?? "";
    const res = await fetch("/api/portal/meetings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ meetingId, notes }),
    });
    if (res.ok) {
      setActionMsg("Meeting notes saved.");
      loadData();
    }
  };

  const handleGenerateContract = async (pipeId: string, existingToken?: string | null) => {
    if (existingToken) {
      window.location.assign(`/sign/${existingToken}`);
      return;
    }
    if (generatingContractPipeId) return;
    setGeneratingContractPipeId(pipeId);
    try {
      const res = await fetch("/api/portal/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineRequestId: pipeId }),
      });
      const data = await safeReadJson(res);
      if (res.ok && data.signUrl) {
        window.location.assign(String(data.signUrl));
      } else {
        alert(data.error || "Unable to open contract agreement.");
      }
    } catch {
      alert("Network error opening agreement. Please try again.");
    } finally {
      setGeneratingContractPipeId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        Loading Client Pipeline Portal...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Top Client Organization Status Card */}
      {client && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-heading text-xl font-extrabold text-[#0A0F1A]">
                {client.companyName}
              </h2>
              <span
                className={`rounded-full px-3 py-0.5 text-[11px] font-bold uppercase ${
                  client.verificationStatus === "VERIFIED"
                    ? "bg-emerald-100 text-emerald-800"
                    : client.verificationStatus === "REJECTED"
                    ? "bg-red-100 text-red-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {client.verificationStatus === "VERIFIED"
                  ? "✓ Company Verified"
                  : `Verification: ${client.verificationStatus}`}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Signed in as {client.name} ({client.email})
            </p>
            {client.verificationNotes && (
              <p className="text-xs text-slate-600 mt-1">{client.verificationNotes}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setPortalTab("management")}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A192F]"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Connect with Management &amp; Meetings
            </button>
            <Link
              href="/talent"
              className="rounded-full bg-[#0A192F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
            >
              + Browse &amp; Request Profiles
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      )}

      {actionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => setActionMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Clear Engagement, Payments & Management Tab Switcher */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setPortalTab("staff")}
          className={`text-left rounded-2xl border-2 p-4 transition flex items-start justify-between gap-3 ${
            portalTab === "staff"
              ? "border-[#0A192F] bg-white shadow-sm"
              : "border-slate-200 bg-white/70 hover:border-slate-300"
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
              <Users className="h-4 w-4 text-[#0A192F]" />
              Staff Augmentation ({requests.length})
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              Hire &amp; manage dedicated monthly engineers inside the portal.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              portalTab === "staff" ? "bg-[#0A192F] text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            Monthly Hire
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPortalTab("project")}
          className={`text-left rounded-2xl border-2 p-4 transition flex items-start justify-between gap-3 ${
            portalTab === "project"
              ? "border-[#1D4ED8] bg-white shadow-sm"
              : "border-slate-200 bg-white/70 hover:border-slate-300"
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
              <FolderKanban className="h-4 w-4 text-[#1D4ED8]" />
              Project Outsourcing ({projectUnits.length})
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              Projects only (no monthly hire) — pay per completed Task Unit.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              portalTab === "project" ? "bg-[#1D4ED8] text-white" : "bg-sky-50 text-[#1D4ED8]"
            }`}
          >
            Task Unit
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPortalTab("payments")}
          className={`text-left rounded-2xl border-2 p-4 transition flex items-start justify-between gap-3 ${
            portalTab === "payments"
              ? "border-emerald-700 bg-white shadow-sm"
              : "border-slate-200 bg-white/70 hover:border-slate-300"
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
              <CreditCard className="h-4 w-4 text-emerald-700" />
              Payments &amp; Payslips ({billingPlans.length})
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              Recurring payment dates, 1st month balance / monthly full pay &amp; PDF payslips.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              portalTab === "payments"
                ? "bg-emerald-700 text-white"
                : billingPlans.some((b) => b.reminderSentAt)
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-50 text-emerald-800"
            }`}
          >
            {billingPlans.some((b) => b.reminderSentAt) ? "Due Notice" : "Payments"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPortalTab("management")}
          className={`text-left rounded-2xl border-2 p-4 transition flex items-start justify-between gap-3 ${
            portalTab === "management"
              ? "border-[#1D4ED8] bg-white shadow-sm"
              : "border-slate-200 bg-white/70 hover:border-slate-300"
          }`}
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
              <Video className="h-4 w-4 text-[#1D4ED8]" />
              Via Codos Management
            </div>
            <p className="text-[11px] text-slate-600 mt-1">
              Text chat with Via Codos Managers &amp; join or launch online meeting rooms.
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              portalTab === "management" ? "bg-[#1D4ED8] text-white" : "bg-sky-50 text-[#1D4ED8]"
            }`}
          >
            Managers
          </span>
        </button>
      </div>

      {/* Persistent Payment Request / Due Date Alert across Portal */}
      {billingPlans.some((plan) => {
        if (!plan.priceConfigured || plan.amountDueNowUsd <= 0) return false;
        if (plan.paymentGateLocked || plan.reminderSentAt) return true;
        const diffDays = (new Date(plan.nextDueDate).getTime() - Date.now()) / 86400000;
        return Number.isFinite(diffDays) && diffDays <= 7;
      }) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <Bell className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>Payment Due / Action Required:</strong>{" "}
              {billingPlans
                .filter(
                  (p) =>
                    Boolean(p.priceConfigured && p.amountDueNowUsd > 0) &&
                    (Boolean(p.paymentGateLocked) ||
                      Boolean(p.reminderSentAt) ||
                      (new Date(p.nextDueDate).getTime() - Date.now()) / 86400000 <= 7)
                )
                .map(
                  (p) =>
                    `${p.profileCode}: $${p.amountDueNowUsd.toLocaleString()} USD (${p.cycleLabel}) due on ${p.nextDueDate}`
                )
                .join(" · ")}
            </div>
          </div>
          {portalTab !== "payments" && (
            <button
              type="button"
              onClick={() => setPortalTab("payments")}
              className="shrink-0 rounded-full bg-amber-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-800"
            >
              Open Payments Tab →
            </button>
          )}
        </div>
      )}

      {/* Shared Meeting & AI Interview Recordings from Admin */}
      {sharedRecordings.length > 0 && portalTab !== "management" && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-emerald-950">
              <Video className="h-4 w-4 text-emerald-700" />
              Shared Meeting Recordings ({sharedRecordings.length})
            </div>
            <button
              type="button"
              onClick={() => setPortalTab("management")}
              className="text-[11px] font-bold text-emerald-800 hover:underline"
            >
              View All in Management Connect →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {sharedRecordings.slice(0, 4).map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[#0A0F1A] truncate">{rec.title}</div>
                  <div className="text-[10px] text-slate-500">
                    {rec.profileCode ? `${rec.profileCode} · ` : ""}
                    {rec.platformLabel || "Recording"} · Shared{" "}
                    {new Date(rec.sharedAt).toLocaleDateString()}
                  </div>
                </div>
                <a
                  href={rec.driveFileUrl || rec.recordingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 transition"
                >
                  Open Recording
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Track 1: Staff Augmentation Pipeline */}
      {portalTab === "staff" && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-heading text-sm font-extrabold text-[#0A0F1A]">
                Staff Augmentation Requests ({requests.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Request one or multiple anonymized engineers to start Stage 1 (Requested) -&gt; Admin CV Release -&gt; Interview -&gt; Placement.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void openMultiRequestModal()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Request One or More Engineers
              </button>
              <Link
                href="/talent"
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0A0F1A] hover:border-[#0A192F] transition"
              >
                Browse Full Talent Bench →
              </Link>
              <Link
                href="/project-quote"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 transition"
              >
                Let Us Know Your Project &amp; Get Quote →
              </Link>
            </div>
          </div>

          {requests.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-4">
          <Users className="h-10 w-10 text-slate-400 mx-auto" />
          <h3 className="font-heading text-lg font-bold text-[#0A0F1A]">
            No Talent Requests in Your Pipeline Yet
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Click <strong>Request One or More Engineers</strong> above or browse our anonymized bench to initiate your hiring pipeline.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void openMultiRequestModal()}
              className="inline-flex rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1E3A8A]"
            >
              Select &amp; Request Engineers →
            </button>
            <Link
              href="/project-quote"
              className="inline-flex rounded-full bg-amber-600 px-6 py-2.5 text-xs font-bold text-white hover:bg-amber-700 transition"
            >
              Let Us Know Your Project &amp; Get Quote →
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {requests.map((pipe) => {
            const stageIdx = PIPELINE_STAGES.indexOf(
              pipe.stage as (typeof PIPELINE_STAGES)[number]
            );
            const isApprovedOrLater = stageIdx >= 1;
            const latestInterview = pipe.interviews[0];
            const latestMeeting = pipe.meetings[0];
            const latestSig = pipe.signatureRequests[0];

            return (
              <div
                key={pipe.id}
                id={`pipeline-${pipe.id}`}
                className={`rounded-2xl border bg-white shadow-sm overflow-hidden transition ${
                  highlightedRequestId === pipe.id
                    ? "border-[#1D4ED8] ring-2 ring-[#1D4ED8]/30"
                    : "border-slate-200"
                }`}
              >
                {/* Header */}
                <div className="bg-[#0A192F] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold bg-white/15 px-2.5 py-0.5 rounded">
                        {pipe.talent.profileCode}
                      </span>
                      <span className="text-xs text-sky-300">{pipe.talent.domainName}</span>
                    </div>
                    <h3 className="font-heading text-lg font-bold mt-1">
                      {pipe.talent.roleTitle}
                    </h3>
                  </div>

                  <div className="text-right flex flex-col items-end gap-1.5">
                    <span className="inline-block rounded-full bg-sky-400/20 px-3 py-1 text-xs font-bold text-sky-200">
                      Stage: {pipe.stage}
                    </span>
                    {pipe.stage !== "REJECTED" && pipe.stage !== "RELEASED" && (
                      <button
                        type="button"
                        disabled={removingPipeId === pipe.id}
                        onClick={() => void handleRemoveEngineer(pipe)}
                        className="rounded-full border border-rose-300/60 bg-rose-500/20 px-3 py-0.5 text-[11px] font-bold text-rose-100 hover:bg-rose-600/40 disabled:opacity-50 transition"
                      >
                        {removingPipeId === pipe.id
                          ? "Processing..."
                          : ["CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage)
                            ? "Request Removal"
                            : "Remove Engineer"}
                      </button>
                    )}
                    {pipe.talent.placementStatus === "PLACED" && (
                      <div className="mt-1 text-[11px] font-bold text-emerald-300">
                        ✓ Engineer Marked Placed (Payroll/HR managed externally)
                      </div>
                    )}
                  </div>
                </div>

                {/* 7-Stage Pipeline Bar */}
                <div className="px-6 py-4 bg-[#F8FAFC] border-b border-slate-200 overflow-x-auto">
                  <div className="grid grid-cols-7 gap-2 min-w-[700px]">
                    {PIPELINE_STAGES.map((st, idx) => {
                      const done = stageIdx >= idx;
                      const current = pipe.stage === st;
                      return (
                        <div
                          key={st}
                          className={`rounded-lg px-2 py-2 text-center border text-[10px] sm:text-[11px] font-bold ${
                            current
                              ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                              : done
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-white text-slate-400"
                          }`}
                        >
                          {idx + 1}. {st}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Body */}
                <div className="p-6 space-y-6">
                  {pipe.stage === "REQUESTED" && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-amber-900">
                      <div className="flex items-start gap-3 flex-1 min-w-[240px]">
                        <Clock className="h-4 w-4 shrink-0 mt-0.5" />
                        <div>
                          <strong>Stage 1 · Awaiting Admin Approval:</strong> Our team is reviewing your company verification and request before releasing the full engineering dossier. Because all added specialists may not be selected after review, you can explore the Talent Bench and request additional CVs anytime.
                        </div>
                      </div>
                      <Link
                        href="/talent"
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition shadow-sm"
                      >
                        <Users className="h-3.5 w-3.5" />
                        Request More CVs →
                      </Link>
                    </div>
                  )}

                  {pipe.stage === "PAYMENT" && (() => {
                    const plan = billingPlans.find((b) => b.pipelineRequestId === pipe.id);
                    const priceReady = Boolean(plan?.priceConfigured && (plan?.amountDueNowUsd ?? 0) > 0);
                    const dueAmt = priceReady ? (plan?.amountDueNowUsd ?? 0) : 0;
                    const dueLabel = plan?.cycleLabel || "Initial 5% Deposit";
                    const pType = plan?.planType || "MONTHLY";
                    const pTypeLabel = pType === "WEEKLY" ? "Weekly Plan" : pType === "TASK_BASED" ? "Task-Based Plan" : "Monthly Plan";
                    const unitWord = pType === "WEEKLY" ? "week" : pType === "TASK_BASED" ? "task" : "month";
                    const signedCnt = pipe.signatureRequests.filter((s) => s.status === "SIGNED").length;
                    const allClientSigned =
                      pipe.signatureRequests.length >= 3 && signedCnt === pipe.signatureRequests.length;
                    const engineerSigned = Boolean(pipe.engineerContractSigned);

                    if (!allClientSigned) {
                      const nextBannerSig = pipe.signatureRequests.find(
                        (s) => s.status !== "SIGNED"
                      );
                      return (
                        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-start gap-3 text-xs text-amber-950">
                            <FileSignature className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                            <div>
                              <strong>Complete All 3 Agreements Before Payment ({signedCnt}/3 Signed):</strong>{" "}
                              Sign the Mutual NDA, Master Service Agreement (MSA), and Statement of Work (SOW) sequentially to unlock Step 6 Payment.
                            </div>
                          </div>
                          {nextBannerSig?.token ? (
                            <Link
                              href={`/sign/${nextBannerSig.token}`}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
                            >
                              <FileSignature className="h-3.5 w-3.5" />
                              Open Next Agreement ({signedCnt}/3) →
                            </Link>
                          ) : (
                            <button
                              type="button"
                              disabled={generatingContractPipeId === pipe.id}
                              onClick={() => void handleGenerateContract(pipe.id)}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition"
                            >
                              <FileSignature className="h-3.5 w-3.5" />
                              {generatingContractPipeId === pipe.id
                                ? "Opening Agreement..."
                                : `Open Next Agreement (${signedCnt}/3) →`}
                            </button>
                          )}
                        </div>
                      );
                    }

                    if (!engineerSigned) {
                      return (
                        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-start gap-3 text-xs text-amber-950">
                            <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                            <div>
                              <strong>
                                Waiting for Engineer Employment Agreement (
                                {pipe.engineerContractStatus === "PENDING"
                                  ? "Pending Engineer Signature"
                                  : "Awaiting Management Release"}
                                ):
                              </strong>{" "}
                              All 3 client agreements are signed. Once Management releases the Employment Agreement to the engineer and the engineer signs it, Step 6 Payment will unlock automatically.
                            </div>
                          </div>
                        </div>
                      );
                    }

                    if (!priceReady) {
                      return (
                        <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-start gap-3 text-xs text-amber-950">
                            <Clock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                            <div>
                              <strong>Awaiting Admin Price &amp; Plan Setup:</strong>{" "}
                              Agreements are complete. Via Codos Admin is finalizing your agreed pricing plan (Monthly, Weekly, or Task-Based). Once published, your <strong>initial deposit (5% up to $3,600, or $135 above $3,600)</strong> will appear here. Meanwhile, you can communicate with Via Codos Management anytime.
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPortalTab("management")}
                            className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-amber-700 bg-white px-4 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                          >
                            <MessageSquare className="h-3.5 w-3.5" /> Message Management
                          </button>
                        </div>
                      );
                    }

                    const isCapped = isCappedInitialDeposit(plan!.fullMonthlyRateUsd);
                    const initTag = isCapped ? `$${INITIAL_DEPOSIT_CAP_USD} Cap (> $3,600)` : "5%";
                    const balTag = isCapped ? "Remaining Balance" : "95%";

                    return (
                      <div className="rounded-xl border-2 border-[#1D4ED8] bg-sky-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-start gap-3 text-xs text-[#0A192F]">
                          <CreditCard className="h-5 w-5 text-[#1D4ED8] shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <div>
                              <span className="inline-block rounded-full bg-[#0A192F] text-white px-2 py-0.5 text-[10px] font-bold uppercase mr-2">
                                {pTypeLabel}
                              </span>
                              <strong>Step 6 Payment Ready:</strong> Settle{" "}
                              <strong>{dueLabel} (${dueAmt.toLocaleString()} USD)</strong> via{" "}
                              <strong>PayHere, Bank Transfer, or Western Union</strong> to unlock direct engineer chat &amp; task assignment.
                            </div>
                            <div className="text-[11px] text-slate-600">
                              Agreed Price: <strong>${plan!.fullMonthlyRateUsd.toLocaleString()}</strong> · Initial ({initTag}): <strong>${plan!.initialDepositUsd.toLocaleString()}</strong> · After 1st {unitWord} finishes ({balTag}): <strong>${plan!.firstMonthBalanceUsd.toLocaleString()}</strong> · Next {unitWord}s onward: <strong>100% (${plan!.fullMonthlyRateUsd.toLocaleString()})</strong>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentError(null);
                            setPaymentModal({
                              purpose: "STAFF_ONBOARDING",
                              targetId: pipe.id,
                              title: `${dueLabel} — ${pipe.talent.profileCode} (${pipe.talent.roleTitle})`,
                              amountUsd: dueAmt,
                            });
                          }}
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Pay Now (${dueAmt.toLocaleString()}) →
                        </button>
                      </div>
                    );
                  })()}

                  {/* Released Dossier & Custom Anonymized CV */}
                  {isApprovedOrLater && pipe.releasedDossier && (
                    <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                          <ShieldCheck className="h-4 w-4" /> Approved Anonymized Full Dossier &amp; CV
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={cvBusyPipeId === pipe.id}
                            onClick={() => void handleOpenReleasedCv(pipe.id, pipe.talent.profileCode, false)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#0A192F] disabled:opacity-50 transition cursor-pointer"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {cvBusyPipeId === pipe.id ? "Loading..." : "View CV (PDF)"}
                          </button>
                          <button
                            type="button"
                            disabled={cvBusyPipeId === pipe.id}
                            onClick={() => void handleOpenReleasedCv(pipe.id, pipe.talent.profileCode, true)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F] bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#0A192F] hover:bg-[#0A192F] hover:text-white disabled:opacity-50 transition cursor-pointer"
                          >
                            <Download className="h-3 w-3" />
                            Download CV
                          </button>
                        </div>
                      </div>

                      {pipe.releasedDossier.headline && (
                        <div className="text-sm font-bold text-[#0A0F1A]">
                          {pipe.talent.profileCode} — {pipe.releasedDossier.headline}
                          {pipe.releasedDossier.yearsExperience
                            ? ` (${pipe.releasedDossier.yearsExperience}+ years experience)`
                            : ""}
                        </div>
                      )}

                      {pipe.releasedDossier.executiveSummary && (
                        <p className="text-xs text-slate-700 leading-relaxed bg-white border border-slate-200 rounded-lg p-3">
                          {pipe.releasedDossier.executiveSummary}
                        </p>
                      )}

                      {pipe.releasedDossier.architectureStrengths &&
                        pipe.releasedDossier.architectureStrengths.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {pipe.releasedDossier.architectureStrengths.map((skill) => (
                              <span
                                key={skill}
                                className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-[#0A192F]"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}

                      {pipe.releasedDossier.projects &&
                        pipe.releasedDossier.projects.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {pipe.releasedDossier.projects.map((proj, pIdx) => (
                              <div
                                key={pIdx}
                                className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-1"
                              >
                                <div className="font-bold text-[#0A0F1A]">{proj.title}</div>
                                {proj.scope && (
                                  <div className="text-[11px] text-slate-600">{proj.scope}</div>
                                )}
                                {proj.outcome && (
                                  <div className="text-[11px] font-medium text-emerald-700">
                                    Outcome: {proj.outcome}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                      {(pipe.releasedDossier.educationAndCertifications ||
                        pipe.releasedDossier.customHighlights) && (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs space-y-1.5">
                          {pipe.releasedDossier.educationAndCertifications && (
                            <div>
                              <strong>Education &amp; Certifications:</strong>{" "}
                              {pipe.releasedDossier.educationAndCertifications}
                            </div>
                          )}
                          {pipe.releasedDossier.customHighlights && (
                            <div>
                              <strong>Tailored Highlights:</strong>{" "}
                              {pipe.releasedDossier.customHighlights}
                            </div>
                          )}
                        </div>
                      )}

                      {(pipe.releasedDossier.projectPlan?.isProjectBased ||
                        pipe.releasedDossier.projectPlan?.planDescription ||
                        pipe.releasedDossier.projectPlan?.deadline) && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-[#0A0F1A] space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-heading text-xs font-extrabold uppercase tracking-wider text-amber-900">
                              Project Plan &amp; Deadline Interface
                            </span>
                            <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                              Project-Based Delivery Scope
                            </span>
                          </div>
                          {pipe.releasedDossier.projectPlan.planTitle && (
                            <div className="font-bold text-sm text-[#0A0F1A]">
                              {pipe.releasedDossier.projectPlan.planTitle}
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                            {pipe.releasedDossier.projectPlan.deadline && (
                              <div className="rounded-lg bg-white border border-amber-200/80 px-2.5 py-1.5">
                                <span className="text-slate-500 block text-[10px]">Target Deadline</span>
                                <span className="font-bold text-[#0A0F1A]">
                                  {pipe.releasedDossier.projectPlan.deadline}
                                </span>
                              </div>
                            )}
                            {pipe.releasedDossier.projectPlan.targetCountry && (
                              <div className="rounded-lg bg-white border border-amber-200/80 px-2.5 py-1.5">
                                <span className="text-slate-500 block text-[10px]">Country Market</span>
                                <span className="font-bold text-[#0A0F1A]">
                                  {pipe.releasedDossier.projectPlan.targetCountry}
                                </span>
                              </div>
                            )}
                            {pipe.releasedDossier.projectPlan.costSavingExpectation && (
                              <div className="rounded-lg bg-white border border-amber-200/80 px-2.5 py-1.5">
                                <span className="text-slate-500 block text-[10px]">Cost Saving Target</span>
                                <span className="font-bold text-emerald-700">
                                  {pipe.releasedDossier.projectPlan.costSavingExpectation}
                                </span>
                              </div>
                            )}
                            {pipe.releasedDossier.projectPlan.expertiseLevel && (
                              <div className="rounded-lg bg-white border border-amber-200/80 px-2.5 py-1.5">
                                <span className="text-slate-500 block text-[10px]">Expertise Level</span>
                                <span className="font-bold text-[#0A0F1A]">
                                  {pipe.releasedDossier.projectPlan.expertiseLevel}
                                </span>
                              </div>
                            )}
                          </div>
                          {pipe.releasedDossier.projectPlan.planDescription && (
                            <div className="rounded-lg bg-white border border-amber-200/80 p-2.5 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                              <strong className="block text-[#0A0F1A] mb-0.5">
                                Delivery Plan &amp; Milestone Schedule:
                              </strong>
                              {pipe.releasedDossier.projectPlan.planDescription}
                            </div>
                          )}
                        </div>
                      )}

                      {pipe.adminApprovalNotes && (
                        <p className="text-xs text-slate-600">
                          <strong>Via Codos Release Note:</strong> {pipe.adminApprovalNotes}
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                        <div>
                          <strong>Timezone Overlap:</strong>{" "}
                          {pipe.releasedDossier.timezoneOverlap || "4–8 Hours"}
                        </div>
                        <div>
                          <strong>Rate:</strong> ${pipe.talent.monthlyRateUsd.toLocaleString()}/mo
                        </div>
                        <div>
                          <strong>Vetting Scores:</strong>{" "}
                          {pipe.releasedDossier.vettingScores
                            ? Object.entries(pipe.releasedDossier.vettingScores)
                                .map(([k, v]) => `${k}: ${v}`)
                                .join(" · ")
                            : "Passed 4-Stage Vetting"}
                        </div>
                      </div>

                      {(() => {
                        const completedAgentIv = pipe.interviews.find(
                          (iv) =>
                            iv.interviewMode !== "LIVE" &&
                            iv.status === "COMPLETED" &&
                            Boolean(iv.recordingUrl || iv.driveFileUrl)
                        );
                        if (!completedAgentIv) return null;
                        const recHref =
                          completedAgentIv.recordingUrl || completedAgentIv.driveFileUrl || "";
                        return (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-2 font-bold text-emerald-900">
                              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                              Agent Meeting is Done — Meeting Recording Ready &amp; Next Step Unlocked
                            </div>
                            <a
                              href={recHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition shrink-0"
                            >
                              <Video className="h-3.5 w-3.5" />
                              Open Recording Link
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Strict Sequential Action Step Cards: Step 3 (Live / Agent Interview) -> Step 4 (Meeting) -> Step 5 (Contract) -> Step 6 (Payment) */}
                  {isApprovedOrLater && pipe.stage !== "HIRED" && (() => {
                    const step3Done =
                      pipe.interviews.some((i) => i.status === "COMPLETED") || stageIdx >= 3;
                    const step4Unlocked = step3Done;
                    const step4Done =
                      pipe.meetings.some((m) => m.status === "COMPLETED") || stageIdx >= 4;
                    const step5Unlocked = step4Unlocked && step4Done;
                    const totalSigs = pipe.signatureRequests.length;
                    const signedSigs = pipe.signatureRequests.filter((s) => s.status === "SIGNED").length;
                    const allSigsSigned = totalSigs >= 3 && signedSigs === totalSigs;
                    const engineerContractSigned = Boolean(pipe.engineerContractSigned);
                    const step5Done = allSigsSigned && engineerContractSigned;
                    const step6Unlocked = (step5Unlocked && step5Done) || pipe.stage === "HIRED";

                    const plan = billingPlans.find((b) => b.pipelineRequestId === pipe.id);
                    const priceReady = Boolean(plan?.priceConfigured && (plan?.amountDueNowUsd ?? 0) > 0);
                    const dueAmt = priceReady ? (plan?.amountDueNowUsd ?? 0) : 0;
                    const dueLabel = plan?.cycleLabel || "Initial 5% Deposit";
                    const step6ReadyToPay = step6Unlocked && priceReady;

                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        {/* Step 3: Live Interview or Via Codos Agent Interview — Single Assignable Slot */}
                        {(() => {
                          const step3Interview =
                            pipe.interviews.find((i) => i.status === "COMPLETED") ||
                            pipe.interviews.find((i) => i.status === "IN_PROGRESS") ||
                            pipe.interviews[0] ||
                            null;
                          const canEditStep3 =
                            Boolean(step3Interview) &&
                            step3Interview!.status !== "COMPLETED" &&
                            !step3Done;
                          let parsedAgentQuestions: string[] = [];
                          if (step3Interview && step3Interview.interviewMode !== "LIVE") {
                            try {
                              const arr = JSON.parse(step3Interview.questionsJson || "[]");
                              if (Array.isArray(arr)) {
                                parsedAgentQuestions = arr
                                  .map((x) => String(x || "").trim())
                                  .filter(Boolean);
                              }
                            } catch {
                              parsedAgentQuestions = [];
                            }
                          }
                          const agentRecordingHref =
                            step3Interview?.recordingUrl || step3Interview?.driveFileUrl || null;
                          return (
                            <div
                              className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between ${
                                step3Done
                                  ? "border-emerald-300 bg-emerald-50/35"
                                  : "border-[#1D4ED8] bg-sky-50/30"
                              }`}
                            >
                              <div className="space-y-3">
                                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0F1A]">
                                  <span className="inline-flex items-center gap-1.5">
                                    <UserCheck className="h-4 w-4 text-[#1D4ED8]" />
                                    Step 3: Live / Agent Interview
                                  </span>
                                  {step3Done && (
                                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                      Done
                                    </span>
                                  )}
                                </div>
                                {step3Interview ? (
                                  <div className="rounded-lg border border-slate-200 bg-white/95 p-3 text-xs space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                                      <span className="rounded-full bg-[#0A192F] px-2 py-0.5 text-[10px] font-bold text-sky-200">
                                        {step3Interview.interviewMode === "LIVE"
                                          ? step3Interview.externalMeetingUrl
                                            ? getLiveMeetingPlatformLabel(
                                                step3Interview.meetingPlatform,
                                                step3Interview.externalMeetingUrl
                                              ).toUpperCase()
                                            : "LIVE MEETING"
                                          : "VIA CODOS AGENT INTERVIEW"}
                                      </span>
                                      {step3Interview.status === "IN_PROGRESS" ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                          <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-pulse" />
                                          LIVE NOW
                                        </span>
                                      ) : step3Interview.status === "SCHEDULED" ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                                          <Clock className="h-3 w-3" />
                                          REQUESTED
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                          <CheckCircle2 className="h-3 w-3" />
                                          COMPLETED
                                        </span>
                                      )}
                                    </div>
                                    <MeetingTimeWithAllTimezones
                                      scheduledSlot={step3Interview.scheduledSlot}
                                      timezone={step3Interview.timezone}
                                    />
                                    {step3Interview.interviewMode === "LIVE" &&
                                    step3Interview.externalMeetingUrl ? (
                                      <div className="flex flex-col gap-1.5 pt-0.5">
                                        {(step3Interview.externalMeetingId ||
                                          step3Interview.externalMeetingPassword) && (
                                          <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-700 space-y-0.5">
                                            {step3Interview.externalMeetingId && (
                                              <div>
                                                <strong>Meeting ID:</strong>{" "}
                                                <code className="font-mono">
                                                  {step3Interview.externalMeetingId}
                                                </code>
                                              </div>
                                            )}
                                            {step3Interview.externalMeetingPassword && (
                                              <div>
                                                <strong>Password:</strong>{" "}
                                                <code className="font-mono">
                                                  {step3Interview.externalMeetingPassword}
                                                </code>
                                              </div>
                                            )}
                                          </div>
                                        )}
                                        <a
                                          href={step3Interview.externalMeetingUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                                        >
                                          <Video className="h-3.5 w-3.5" />
                                          Join{" "}
                                          {getLiveMeetingPlatformLabel(
                                            step3Interview.meetingPlatform,
                                            step3Interview.externalMeetingUrl
                                          )}{" "}
                                          <ExternalLink className="h-3 w-3" />
                                        </a>
                                      </div>
                                    ) : step3Interview.interviewMode === "LIVE" &&
                                      step3Interview.meetingUrl ? (
                                      <div className="flex flex-col gap-1.5 pt-0.5">
                                        <a
                                          href={step3Interview.meetingUrl}
                                          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1D4ED8] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                                        >
                                          <Video className="h-3.5 w-3.5" />
                                          {step3Interview.status === "COMPLETED"
                                            ? "Open Meeting Room →"
                                            : "Join Meeting Room →"}
                                        </a>
                                      </div>
                                    ) : (
                                      <div className="flex flex-col gap-2 pt-0.5">
                                        {parsedAgentQuestions.length > 0 && (
                                          <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-2 text-[11px] text-slate-700 space-y-1">
                                            <div className="font-bold text-[#0A192F]">
                                              Your Questions ({parsedAgentQuestions.length}):
                                            </div>
                                            <ul className="list-disc pl-4 space-y-0.5">
                                              {parsedAgentQuestions.slice(0, 3).map((q, qi) => (
                                                <li key={qi} className="line-clamp-2">
                                                  {q}
                                                </li>
                                              ))}
                                            </ul>
                                          </div>
                                        )}
                                        {step3Interview.status === "COMPLETED" && agentRecordingHref ? (
                                          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 space-y-2">
                                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                                              Agent Meeting is Done — Recording Link
                                            </div>
                                            <a
                                              href={agentRecordingHref}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition"
                                            >
                                              <Video className="h-3.5 w-3.5" />
                                              Watch Interview Recording
                                              <ExternalLink className="h-3 w-3" />
                                            </a>
                                          </div>
                                        ) : step3Interview.externalMeetingUrl ? (
                                          <div className="rounded-md bg-sky-50/80 border border-sky-200 px-2.5 py-2 text-[11px] text-slate-700">
                                            Via Codos Admin has scheduled the Agent Interview with the specialist. Once the interview finishes, the recording link will appear here and unlock the next step.
                                          </div>
                                        ) : (
                                          <div className="rounded-md bg-sky-50/80 border border-sky-200 px-2.5 py-2 text-[11px] text-slate-700">
                                            Sent date &amp; time to Via Codos Admin (Agent Interviews tab). Once Admin conducts the meeting with the specialist and clicks Done, your recording link will appear here.
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <p className="text-xs text-slate-500">
                                    Choose <strong>one</strong> option for Step 3:{" "}
                                    <strong>Live Meeting</strong> (Zoom, Microsoft Teams, Google Classroom or third-party link) or{" "}
                                    <strong>Via Codos Agent Interview</strong> (send preferred date/time &amp; optional questions to Admin and receive the recording link).
                                  </p>
                                )}
                              </div>

                              {(!step3Interview || canEditStep3) && (
                                <div className="space-y-1.5">
                                  {!step3Interview ? (
                                    <div className="grid grid-cols-2 gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => openInterviewModal(pipe, "LIVE")}
                                        className="rounded-full border border-[#1D4ED8] py-1.5 px-2 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white transition"
                                      >
                                        Schedule Live
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openInterviewModal(pipe, "AGENT")}
                                        className="rounded-full bg-[#0A192F] py-1.5 px-2 text-[11px] font-bold text-white hover:bg-[#1D4ED8] transition"
                                      >
                                        Schedule Agent Interview
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {step3Interview?.interviewMode === "LIVE" && (
                                        <Step3LiveMeetingDoneControl
                                          scheduledSlot={step3Interview.scheduledSlot}
                                          busy={completingInterviewId === step3Interview.id}
                                          onComplete={() =>
                                            void handleCompleteLiveMeeting(step3Interview.id)
                                          }
                                        />
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openEditInterviewModal(pipe, step3Interview!)
                                        }
                                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#1D4ED8] bg-white py-2 px-3 text-xs font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white transition"
                                      >
                                        <Calendar className="h-3.5 w-3.5" />
                                        Edit Date / Time / Meeting Details
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Step 4: Meet via Codos Management (Locked until Step 3 Done) */}
                        <div
                          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between transition ${
                            !step4Unlocked
                              ? "border-slate-200 bg-slate-50/75 opacity-65"
                              : step4Done
                                ? "border-emerald-300 bg-emerald-50/35"
                                : "border-[#1D4ED8] bg-sky-50/30"
                          }`}
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0F1A]">
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="h-4 w-4 text-[#1D4ED8]" />
                                Step 4: Meet via Codos Management
                              </span>
                              {!step4Unlocked ? (
                                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                  Locked
                                </span>
                              ) : step4Done ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Done
                                </span>
                              ) : null}
                            </div>
                            {latestMeeting ? (
                              <div className="text-xs space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span>
                                    Status: <strong>{latestMeeting.status.replace("_", " ")}</strong>
                                  </span>
                                  {latestMeeting.status === "IN_PROGRESS" && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                      <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-pulse" />
                                      LIVE
                                    </span>
                                  )}
                                </div>
                                <MeetingTimeWithAllTimezones
                                  scheduledSlot={latestMeeting.scheduledSlot}
                                  timezone={latestMeeting.timezone}
                                />
                                {latestMeeting.meetingLink && (() => {
                                  const rawLink =
                                    latestMeeting.externalMeetingUrl || latestMeeting.meetingLink;
                                  const extLabel = latestMeeting.meetingPlatform
                                    ? getLiveMeetingPlatformLabel(latestMeeting.meetingPlatform, rawLink)
                                    : getExternalMeetingPlatformLabel(rawLink);
                                  const isExternal =
                                    Boolean(extLabel) || /^https?:\/\//i.test(String(rawLink || ""));
                                  const match = rawLink.match(
                                    /(3way-[a-z0-9-]+|mgmt-[a-z0-9-]+)$/i
                                  );
                                  const roomHref = isExternal
                                    ? rawLink
                                    : match
                                      ? `/meeting/${match[1]}`
                                      : rawLink;
                                  return (
                                    <div className="space-y-1.5">
                                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                                        {extLabel || "Meeting Room"} (Admin Panel Only)
                                      </span>
                                      {(latestMeeting.externalMeetingId ||
                                        latestMeeting.externalMeetingPassword) && (
                                        <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1.5 text-[11px] text-slate-700 space-y-0.5">
                                          {latestMeeting.externalMeetingId && (
                                            <div>
                                              <strong>Meeting ID:</strong>{" "}
                                              <code className="font-mono bg-white px-1 rounded border border-slate-200">
                                                {latestMeeting.externalMeetingId}
                                              </code>
                                            </div>
                                          )}
                                          {latestMeeting.externalMeetingPassword && (
                                            <div>
                                              <strong>Password:</strong>{" "}
                                              <code className="font-mono bg-white px-1 rounded border border-slate-200">
                                                {latestMeeting.externalMeetingPassword}
                                              </code>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      <a
                                        href={roomHref}
                                        target={isExternal ? "_blank" : undefined}
                                        rel={isExternal ? "noopener noreferrer" : undefined}
                                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1D4ED8] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0A192F] transition"
                                      >
                                        <Video className="h-3 w-3" />
                                        {isExternal
                                          ? `Open ${extLabel || "Meeting"} →`
                                          : "Open Meeting Room →"}
                                      </a>
                                    </div>
                                  );
                                })()}
                                {!step4Done && (
                                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                                    Awaiting Via Codos Management to hold the session &amp; click <strong>Done Meeting</strong> before you can proceed to Step 5.
                                  </p>
                                )}
                                <textarea
                                  rows={2}
                                  value={
                                    editingNoteMap[latestMeeting.id] ?? latestMeeting.notes ?? ""
                                  }
                                  onChange={(e) =>
                                    setEditingNoteMap({
                                      ...editingNoteMap,
                                      [latestMeeting.id]: e.target.value,
                                    })
                                  }
                                  placeholder="3-way meeting notes..."
                                  className="w-full rounded-lg border border-slate-200 p-2 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveMeetingNotes(latestMeeting.id)}
                                  className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                                >
                                  Save Meeting Notes
                                </button>
                              </div>
                            ) : (
                              <p className="text-xs text-slate-500">
                                Start or schedule the 3-way session inside the Via Codos platform room with Client, Management &amp; Candidate.
                              </p>
                            )}
                          </div>
                          {!step4Done && (
                            <button
                              type="button"
                              disabled={!step4Unlocked}
                              onClick={() => openMeetingModal(pipe)}
                              className="w-full rounded-full border border-[#0A192F] py-2 text-xs font-semibold text-[#0A192F] hover:bg-[#0A192F] hover:text-white disabled:border-slate-300 disabled:text-slate-400 disabled:hover:bg-transparent disabled:cursor-not-allowed transition"
                            >
                              {!step4Unlocked
                                ? "Complete Step 3 First"
                                : latestMeeting
                                  ? "Schedule New 3-Way Call"
                                  : "Book / Start 3-Way Call"}
                            </button>
                          )}
                        </div>

                        {/* Step 5: Contracts & Sign-Off (Locked until Step 4 Done) */}
                        <div
                          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between transition ${
                            !step5Unlocked
                              ? "border-slate-200 bg-slate-50/75 opacity-65"
                              : step5Done
                                ? "border-emerald-300 bg-emerald-50/35"
                                : "border-[#1D4ED8] bg-sky-50/30"
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0F1A]">
                              <span className="inline-flex items-center gap-1.5">
                                <FileSignature className="h-4 w-4 text-[#1D4ED8]" />
                                Step 5: Agreements (3 Docs)
                              </span>
                              {!step5Unlocked ? (
                                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                  Locked
                                </span>
                              ) : step5Done ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  All Signed ✓
                                </span>
                              ) : allSigsSigned ? (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  Awaiting Engineer
                                </span>
                              ) : totalSigs > 0 ? (
                                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                                  {signedSigs}/{totalSigs} Signed
                                </span>
                              ) : null}
                            </div>
                            <p className="text-xs text-slate-500">
                              Dual-party client execution (NDA, MSA, SOW) + Management-released Engineer Employment Agreement.
                            </p>
                            {step5Unlocked && (
                              <div
                                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                                  engineerContractSigned
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-amber-200 bg-amber-50 text-amber-800"
                                }`}
                              >
                                <span className="truncate font-medium">4. Engineer Employment Agreement</span>
                                <span className="shrink-0 font-bold">
                                  {engineerContractSigned
                                    ? "Signed ✓"
                                    : pipe.engineerContractStatus === "PENDING"
                                      ? "Pending Engineer"
                                      : "Awaiting Mgmt Release"}
                                </span>
                              </div>
                            )}
                            {pipe.signatureRequests.length > 0 && (() => {
                              const firstUnsignedIdx = pipe.signatureRequests.findIndex(
                                (s) => s.status !== "SIGNED"
                              );
                              return (
                                <div className="space-y-1">
                                  {pipe.signatureRequests.map((sr, sIdx) => {
                                    const isLockedDoc =
                                      firstUnsignedIdx !== -1 &&
                                      sIdx > firstUnsignedIdx &&
                                      sr.status !== "SIGNED";
                                    if (isLockedDoc) {
                                      return (
                                        <div
                                          key={sr.id}
                                          title="Sign the previous agreement first to unlock"
                                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-400 cursor-not-allowed"
                                        >
                                          <span className="truncate font-medium">
                                            {sIdx + 1}. {sr.documentTitle}
                                          </span>
                                          <span className="shrink-0 font-bold text-slate-500">Locked</span>
                                        </div>
                                      );
                                    }
                                    return (
                                      <div
                                        key={sr.id}
                                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] hover:border-[#1D4ED8]"
                                      >
                                        <a
                                          href={`/sign/${sr.token}`}
                                          className="truncate font-medium text-slate-800 flex-1 hover:text-[#1D4ED8]"
                                        >
                                          {sIdx + 1}. {sr.documentTitle}
                                        </a>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {sr.status === "SIGNED" && sr.signedPdfPath && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void handleDownloadSignedAgreementPdf(
                                                  sr.token,
                                                  sr.documentTitle
                                                )
                                              }
                                              className="inline-flex items-center gap-0.5 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-800 cursor-pointer"
                                              title="Download Signed Agreement PDF"
                                            >
                                              <Download className="h-2.5 w-2.5" /> PDF
                                            </button>
                                          )}
                                          <a
                                            href={`/sign/${sr.token}`}
                                            className={`font-bold ${
                                              sr.status === "SIGNED" ? "text-emerald-700" : "text-[#1D4ED8]"
                                            }`}
                                          >
                                            {sr.status === "SIGNED" ? "Signed ✓" : "Sign →"}
                                          </a>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                          {allSigsSigned && pipe.signatureRequests.length >= 3 && latestSig ? (
                            <a
                              href={`/sign/${latestSig.token}`}
                              className="w-full block text-center rounded-full bg-[#0A192F] py-2 px-3 text-xs font-bold text-white hover:bg-[#1E3A8A] transition"
                            >
                              View Executed Contracts ({signedSigs}/{totalSigs})
                            </a>
                          ) : step5Unlocked &&
                            pipe.signatureRequests.find((s) => s.status !== "SIGNED")?.token ? (
                            <a
                              href={`/sign/${
                                pipe.signatureRequests.find((s) => s.status !== "SIGNED")!.token
                              }`}
                              className="w-full block text-center rounded-full bg-[#0A192F] py-2 px-3 text-xs font-bold text-white hover:bg-[#1E3A8A] transition"
                            >
                              Open Next Agreement to Sign ({signedSigs}/3) →
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled={!step5Unlocked || generatingContractPipeId === pipe.id}
                              onClick={() => void handleGenerateContract(pipe.id)}
                              className="w-full rounded-full bg-[#0A192F] py-2 px-3 text-xs font-bold text-white hover:bg-[#1E3A8A] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition"
                            >
                              {!step5Unlocked
                                ? "Complete Step 4 First"
                                : generatingContractPipeId === pipe.id
                                  ? "Opening Agreement..."
                                  : pipe.signatureRequests.length > 0
                                    ? `Open Next Agreement to Sign (${signedSigs}/3) →`
                                    : "Proceed to E-Sign 3 Agreements →"}
                            </button>
                          )}
                        </div>

                        {/* Step 6: Pipeline Payment (Locked until Step 5 Contract Signed & Admin Sets Price) */}
                        <div
                          className={`rounded-xl border p-4 space-y-3 flex flex-col justify-between transition ${
                            !step6ReadyToPay
                              ? "border-slate-200 bg-slate-50/75 opacity-75"
                              : "border-[#1D4ED8] bg-sky-50/40"
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0A0F1A]">
                              <span className="inline-flex items-center gap-1.5">
                                <CreditCard className="h-4 w-4 text-[#1D4ED8]" />
                                Step 6: Pipeline Payment
                              </span>
                              {!step6Unlocked ? (
                                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                                  Locked
                                </span>
                              ) : !priceReady ? (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                  Awaiting Price
                                </span>
                              ) : null}
                            </div>
                            {!priceReady ? (
                              <p className="text-xs text-slate-500">
                                After completing your Management Meeting, Admin sets your{" "}
                                <strong>Monthly / Weekly / Task-Based</strong> price. Your initial deposit (5% up to $3,600, or $135 above $3,600) appears here once Admin publishes the price.
                              </p>
                            ) : (
                              <p className="text-xs text-slate-500">
                                <strong>{dueLabel}:</strong> Pay{" "}
                                <strong>${dueAmt.toLocaleString()} USD</strong> (
                                {isCappedInitialDeposit(plan!.fullMonthlyRateUsd)
                                  ? `$${INITIAL_DEPOSIT_CAP_USD} fixed cap for > $3,600 rate`
                                  : `5% initial of $${plan!.fullMonthlyRateUsd.toLocaleString()}`}
                                ). Remaining balance is paid after 1st finish, then 100% onward.
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={!step6ReadyToPay}
                            onClick={() => {
                              setPortalTab("payments");
                              setPaymentError(null);
                              setPaymentModal({
                                purpose: "STAFF_ONBOARDING",
                                targetId: pipe.id,
                                title: `${dueLabel} — ${pipe.talent.profileCode} (${pipe.talent.roleTitle})`,
                                amountUsd: dueAmt,
                              });
                            }}
                            className="w-full rounded-full bg-[#1D4ED8] py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition"
                          >
                            {step6ReadyToPay
                              ? `Pay ${isCappedInitialDeposit(plan!.fullMonthlyRateUsd) ? "$135" : "5%"} Deposit ($${dueAmt.toLocaleString()}) →`
                              : !allSigsSigned
                                ? "Sign Contract First"
                                : !engineerContractSigned
                                  ? "Awaiting Engineer Agreement"
                                  : "Awaiting Admin Pricing Setup"}
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Completed Interview Recording & Transcript Showcase */}
                  {pipe.interviews
                    .filter(
                      (iv) =>
                        iv.status === "COMPLETED" &&
                        Boolean(iv.recordingUrl || iv.driveFileUrl || iv.transcriptJson || iv.aiSummary)
                    )
                    .map((completedInterview) => {
                      const recUrl = completedInterview.recordingUrl || completedInterview.driveFileUrl || "";
                      const isDirectPlayableMedia =
                        recUrl.startsWith("/api/") || /\.(mp4|webm|ogg|mov)(\?|$)/i.test(recUrl);
                      return (
                      <div
                        key={completedInterview.id}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                            <Video className="h-4 w-4" />
                            {completedInterview.interviewMode === "LIVE"
                              ? "Live Interview Recording & Summary"
                              : "Via Codos Agent Meeting is Done — Recording Available"}
                          </div>
                        </div>
                        {completedInterview.aiSummary && (
                          <p className="text-xs text-slate-700">
                            {completedInterview.aiSummary.replace(/\s*\(Score:\s*\d+\/100\)/gi, "")}
                          </p>
                        )}
                        {recUrl && (
                          <div className="space-y-2.5">
                            {isDirectPlayableMedia ? (
                              <video
                                controls
                                src={recUrl}
                                className="w-full max-w-md rounded-xl border border-slate-200 bg-black"
                              />
                            ) : (
                              <div className="rounded-lg border border-emerald-200 bg-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="text-slate-700 truncate max-w-md font-mono text-[11px]">
                                  {recUrl}
                                </span>
                                <a
                                  href={recUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-1.5 font-bold text-white hover:bg-emerald-800 transition shrink-0"
                                >
                                  <Video className="h-3.5 w-3.5" />
                                  Open Meeting Recording
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {completedInterview.driveFileName && (
                                <span className="font-mono text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1">
                                  {completedInterview.driveFileName}
                                </span>
                              )}
                              {isDirectPlayableMedia && completedInterview.driveFileUrl ? (
                                <a
                                  href={completedInterview.driveFileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-bold text-white hover:bg-[#0A192F]"
                                >
                                  <ExternalLink className="h-3 w-3" /> Open in Google Drive
                                </a>
                              ) : isDirectPlayableMedia ? (
                                <button
                                  type="button"
                                  disabled={retryingDriveToken === completedInterview.token}
                                  onClick={async () => {
                                    setRetryingDriveToken(completedInterview.token);
                                    try {
                                      const res = await fetch(
                                        `/api/interview/${completedInterview.token}/retry-drive`,
                                        { method: "POST" }
                                      );
                                      const data = await safeReadJson(res);
                                      if (res.ok) {
                                        setActionMsg("Saved interview recording to Google Drive!");
                                        loadData();
                                      } else {
                                        setActionMsg(
                                          data.error ||
                                            "Google Drive upload pending credentials in Admin Console."
                                        );
                                      }
                                    } finally {
                                      setRetryingDriveToken(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#1D4ED8] bg-white px-3 py-1 font-bold text-[#1D4ED8] hover:bg-sky-50"
                                >
                                  {retryingDriveToken === completedInterview.token
                                    ? "Uploading to Drive..."
                                    : "Sync Video to Google Drive"}
                                </button>
                              ) : null}
                              {isDirectPlayableMedia && (
                                <a
                                  href={`${recUrl}?download=1`}
                                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 font-semibold text-slate-700 hover:border-[#0A192F]"
                                >
                                  <Download className="h-3 w-3" /> Download Video
                                </a>
                              )}
                            </div>
                          </div>
                        )}
                        {completedInterview.transcriptJson && (
                          <div className="space-y-2">
                            {(
                              JSON.parse(completedInterview.transcriptJson) as Array<{
                                question: string;
                                answer: string;
                                aiEvaluation?: string;
                              }>
                            ).map((item, qIdx) => (
                              <div
                                key={qIdx}
                                className="rounded-lg bg-white border border-slate-200 p-3 text-xs space-y-1"
                              >
                                <div className="font-bold text-[#0A192F]">
                                  Q{qIdx + 1}: {item.question}
                                </div>
                                <div className="text-slate-700">{item.answer}</div>
                                {item.aiEvaluation && (
                                  <div className="text-[11px] text-[#1D4ED8] font-medium">
                                    AI Note: {item.aiEvaluation.replace(/\s*\(\d+\/100\)/g, "")}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      );
                    })}

                  {/* Locked notice before full pipeline completion OR when Admin requested cycle payment; Task Assignment & Direct Chat unlock once settled */}
                  {(() => {
                    const activePlan = billingPlans.find((b) => b.pipelineRequestId === pipe.id);
                    const gateLocked = Boolean(activePlan?.paymentGateLocked);
                    const collaborationUnlocked = pipe.stage === "HIRED" && !gateLocked;

                    if (isApprovedOrLater && !collaborationUnlocked) {
                      return (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-4 py-3.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 flex-1">
                            <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                            <div>
                              {gateLocked && activePlan ? (
                                <>
                                  <strong>Payment Required to Assign Tasks &amp; Message Engineer:</strong>{" "}
                                  Admin requested settlement of{" "}
                                  <strong>
                                    ${activePlan.amountDueNowUsd.toLocaleString()} USD ({activePlan.cycleLabel})
                                  </strong>{" "}
                                  due <strong>{activePlan.nextDueDate}</strong>. Until this payment is completed, you can only communicate with <strong>Via Codos Management</strong>.
                                </>
                              ) : (
                                <>
                                  <strong>Complete Payment to Assign Tasks &amp; Message Engineer Directly:</strong>{" "}
                                  Until your Initial Step 6 Deposit Payment is completed (<strong>HIRED</strong>), you can only communicate with <strong>Via Codos Management</strong>. Direct engineer chat and task assignment unlock right after payment.
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {gateLocked && activePlan && activePlan.priceConfigured && activePlan.amountDueNowUsd > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPortalTab("payments");
                                  setPaymentError(null);
                                  setPaymentModal({
                                    purpose: activePlan.nextPurpose,
                                    targetId: activePlan.pipelineRequestId,
                                    title: `${activePlan.cycleLabel} — ${activePlan.profileCode} (Due ${activePlan.nextDueDate})`,
                                    amountUsd: activePlan.amountDueNowUsd,
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0A192F]"
                              >
                                <CreditCard className="h-3.5 w-3.5" /> Pay Now (${activePlan.amountDueNowUsd.toLocaleString()}) →
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPortalTab("management")}
                              className="inline-flex items-center gap-1 rounded-full border border-amber-700 bg-white px-3.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                            >
                              <MessageSquare className="h-3.5 w-3.5" /> Message Management
                            </button>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {/* Engineer Tasks & Live Client-Engineer Messaging (Only after Payment Complete & Not Payment-Gated) */}
                  {pipe.stage === "HIRED" &&
                    !billingPlans.find((b) => b.pipelineRequestId === pipe.id)?.paymentGateLocked && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                      {/* Tasks Assigned to Engineer */}
                      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs font-bold text-[#0A192F]">
                          <span className="inline-flex items-center gap-1.5">
                            <ClipboardList className="h-4 w-4 text-[#1D4ED8]" />
                            Engineer Tasks ({(tasksByPipe[pipe.id] || []).length})
                          </span>
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {(tasksByPipe[pipe.id] || []).length === 0 ? (
                            <div className="text-[11px] text-slate-500">
                              No tasks assigned yet. Add an onboarding or technical task below.
                            </div>
                          ) : (
                            (tasksByPipe[pipe.id] || []).map((t) => (
                              <div
                                key={t.id}
                                className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs flex items-start justify-between gap-2"
                              >
                                <div>
                                  <div className="font-semibold text-[#0A0F1A]">{t.title}</div>
                                  {t.progressNotes && (
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      Note: {t.progressNotes}
                                    </div>
                                  )}
                                </div>
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-[#0A192F] shrink-0">
                                  {t.status.replace("_", " ")}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={taskTitleDraftMap[pipe.id] || ""}
                            onChange={(e) =>
                              setTaskTitleDraftMap({
                                ...taskTitleDraftMap,
                                [pipe.id]: e.target.value,
                              })
                            }
                            placeholder="Assign a new task to engineer..."
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleAssignTaskToEngineer(pipe.id)}
                            className="rounded-lg bg-[#0A192F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                          >
                            Assign
                          </button>
                        </div>
                      </div>

                      {/* Direct Message Engineer */}
                      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs font-bold text-[#0A192F]">
                          <span className="inline-flex items-center gap-1.5">
                            <MessageSquare className="h-4 w-4 text-[#1D4ED8]" />
                            Communicate with {pipe.talent.profileCode}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              e2ee.getRecipientsForTarget(`engineer:${pipe.talent.id}`).length > 0
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            <Lock className="h-2.5 w-2.5" />
                            {e2ee.getRecipientsForTarget(`engineer:${pipe.talent.id}`).length > 0
                              ? "E2EE Verified"
                              : `Key ${e2ee.safetyCode}`}
                          </span>
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {(messagesByPipe[pipe.id] || []).length === 0 ? (
                            <div className="text-[11px] text-slate-500">
                              Start an end-to-end encrypted direct message thread with {pipe.talent.profileCode}.
                            </div>
                          ) : (
                            (messagesByPipe[pipe.id] || []).map((m) => {
                              const dec = decryptedPipeMsgs[pipe.id]?.[m.id];
                              return (
                                <div
                                  key={m.id}
                                  className={`rounded-lg px-3 py-2 text-xs ${
                                    m.senderRole === "client"
                                      ? "bg-[#0A192F] text-white ml-6"
                                      : "bg-white border border-slate-200 text-[#0A0F1A] mr-6"
                                  }`}
                                >
                                  <div className="text-[10px] opacity-75 mb-0.5 flex items-center justify-between gap-2">
                                    <span>{m.senderName}</span>
                                    {dec?.isEncrypted && <Lock className="h-2.5 w-2.5 opacity-80" />}
                                  </div>
                                  <div>{dec ? dec.text : m.body}</div>
                                </div>
                              );
                            })
                          )}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={msgDraftMap[pipe.id] || ""}
                            onChange={(e) =>
                              setMsgDraftMap({
                                ...msgDraftMap,
                                [pipe.id]: e.target.value,
                              })
                            }
                            placeholder={`Message ${pipe.talent.profileCode}...`}
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSendClientMessage(pipe.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0A192F]"
                          >
                            <Send className="h-3 w-3" /> Send
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {pipe.stage === "HIRED" && (
                    <div className="rounded-xl border border-emerald-300 bg-gradient-to-r from-emerald-50 via-white to-sky-50 p-5 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <CheckCircle2 className="h-6 w-6 text-emerald-700 shrink-0 mt-0.5" />
                        <div className="space-y-1 text-xs text-emerald-950">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold">
                            <span>Placement &amp; Initial Payment Complete</span>
                            <ArrowRight className="h-3.5 w-3.5 text-emerald-700" />
                            <span className="text-[#1D4ED8]">
                              Manage Your Engineer Right Here in Your Client Portal
                            </span>
                          </div>
                          <p className="text-slate-700 leading-relaxed">
                            Use the <strong>Engineer Tasks</strong> and <strong>Direct Message</strong> panels above to assign sprint tasks and collaborate daily. Remaining monthly retainer settlements occur at the <strong>end of each month</strong> (payroll &amp; local HR managed by Via Codos).
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openInterviewModal(pipe, "LIVE")}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F] bg-white px-4 py-2 text-xs font-bold text-[#0A192F] hover:bg-[#0A192F] hover:text-white transition"
                        >
                          <Bot className="h-3.5 w-3.5" />
                          Schedule Follow-Up Interview
                        </button>
                        <button
                          type="button"
                          onClick={() => setPortalTab("payments")}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          Manage Monthly Payments &amp; Payslips →
                        </button>
                        {pipe.signatureRequests
                          .filter((s) => s.status === "SIGNED" && Boolean(s.signedPdfPath))
                          .map((sr, sIdx) => (
                            <a
                              key={sr.id}
                              href={`/api/sign/${sr.token}/pdf?portal=client&download=1`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 transition"
                              title={`Download ${sr.documentTitle}`}
                            >
                              <Download className="h-3.5 w-3.5" />
                              {sIdx === 0 ? "NDA PDF" : sIdx === 1 ? "MSA PDF" : "SOW PDF"}
                            </a>
                          ))}
                      </div>
                    </div>
                  )}

                  {pipe.stage === "HIRED" && (() => {
                    const activeFollowUps = pipe.interviews.filter((iv) => iv.status !== "COMPLETED");
                    if (activeFollowUps.length === 0) return null;
                    return (
                      <div className="space-y-2">
                        {activeFollowUps.map((activeFollowUp) => (
                          <div
                            key={activeFollowUp.id}
                            className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                          >
                            <div className="space-y-1">
                              <strong className="text-[#0A192F]">
                                {activeFollowUp.interviewMode === "LIVE"
                                  ? "Scheduled Live Meeting"
                                  : "Via Codos Agent Interview"}{" "}
                                ({activeFollowUp.status})
                              </strong>
                              <MeetingTimeWithAllTimezones
                                scheduledSlot={activeFollowUp.scheduledSlot}
                                timezone={activeFollowUp.timezone}
                              />
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {activeFollowUp.interviewMode === "LIVE" &&
                              activeFollowUp.externalMeetingUrl ? (
                                <a
                                  href={activeFollowUp.externalMeetingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-1.5 font-bold text-white hover:bg-[#0A192F]"
                                >
                                  <Video className="h-3.5 w-3.5" />
                                  Join{" "}
                                  {getLiveMeetingPlatformLabel(
                                    activeFollowUp.meetingPlatform,
                                    activeFollowUp.externalMeetingUrl
                                  )}
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              ) : activeFollowUp.interviewMode === "LIVE" &&
                                activeFollowUp.meetingUrl ? (
                                <a
                                  href={activeFollowUp.meetingUrl}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-1.5 font-bold text-white hover:bg-[#0A192F]"
                                >
                                  <Video className="h-3.5 w-3.5" />
                                  Join Meeting Room →
                                </a>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-white px-3 py-1 font-semibold text-[#1D4ED8]">
                                  Sent to Via Codos Admin
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </div>
      )}

      {/* Track 2: Project-Only Outsourcing (Pay Per Task Unit — Completely Separate from Monthly Staff Augmentation) */}
      {portalTab === "project" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-sky-200 bg-gradient-to-r from-[#0A192F] to-[#1E3A8A] text-white p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                <CreditCard className="h-3.5 w-3.5" /> Project-Only Delivery · Pay Per Task Unit
              </div>
              <h3 className="font-heading text-xl font-bold">
                Outsource Project Deliverables Without Monthly Staff Commitments
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed">
                Want a scoped deliverable built instead of hiring an ongoing dedicated engineer? Define modular Project Task Units below and pay strictly per completed Task Unit — completely separate from monthly Staff Augmentation.
              </p>
            </div>
            <Link
              href="/contact"
              className="shrink-0 rounded-full bg-white text-[#0A192F] px-4 py-2 text-xs font-bold hover:bg-sky-50 transition"
            >
              Contact Delivery Desk →
            </Link>
          </div>

          {/* Add Scoped Project Task Unit */}
          <form
            onSubmit={handleCreateProjectUnit}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-heading text-sm font-bold text-[#0A0F1A]">
                Add Scoped Project Task Unit
              </h4>
              <span className="rounded-full bg-sky-50 px-3 py-0.5 text-[11px] font-semibold text-[#1D4ED8]">
                Billing: Fixed USD × Task Units
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Project Name *
                </label>
                <input
                  required
                  type="text"
                  value={unitForm.projectName}
                  onChange={(e) => setUnitForm({ ...unitForm, projectName: e.target.value })}
                  placeholder="e.g. ERP Integration"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Task Unit Deliverable Title *
                </label>
                <input
                  required
                  type="text"
                  value={unitForm.title}
                  onChange={(e) => setUnitForm({ ...unitForm, title: e.target.value })}
                  placeholder="e.g. Payment Gateway Webhook & Reconciliation Unit"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Units
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={unitForm.taskUnitsCount}
                    onChange={(e) => setUnitForm({ ...unitForm, taskUnitsCount: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    $/Unit
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={25000}
                    value={unitForm.unitPriceUsd}
                    onChange={(e) => setUnitForm({ ...unitForm, unitPriceUsd: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={unitForm.description}
                onChange={(e) => setUnitForm({ ...unitForm, description: e.target.value })}
                placeholder="Acceptance criteria / module notes (optional)..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={creatingUnit}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {creatingUnit ? "Adding Task Unit..." : "Create Task Unit"}
              </button>
            </div>
          </form>

          {/* Task Units List with Per-Unit Payment Action */}
          <div className="space-y-3">
            {projectUnits.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                No project task units added yet. Create a scoped unit above to track and pay per task unit.
              </div>
            ) : (
              projectUnits.map((unit) => {
                const isPaid = unit.paymentStatus === "PAID";
                return (
                  <div
                    key={unit.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-[#0A192F]">
                          {unit.projectName}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            isPaid
                              ? "bg-emerald-100 text-emerald-800"
                              : unit.status === "DELIVERED"
                                ? "bg-sky-100 text-[#1D4ED8]"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {isPaid ? "PAID" : unit.status}
                        </span>
                        {unit.paymentRef && (
                          <span className="font-mono text-[10px] text-emerald-700 font-bold">
                            Ref: {unit.paymentRef}
                          </span>
                        )}
                      </div>
                      <h5 className="font-heading text-sm font-bold text-[#0A0F1A]">
                        {unit.title}
                      </h5>
                      {unit.description && (
                        <p className="text-xs text-slate-600">{unit.description}</p>
                      )}
                      <div className="text-[11px] text-slate-500">
                        {unit.taskUnitsCount} Task Unit(s) × ${unit.unitPriceUsd.toLocaleString()} USD/unit ={" "}
                        <strong className="text-[#0A0F1A]">${unit.totalAmountUsd.toLocaleString()} USD</strong>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isPaid ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-4 py-2 text-xs font-bold text-emerald-800">
                          <CheckCircle2 className="h-4 w-4" />
                          Task Unit Settled (${unit.totalAmountUsd.toLocaleString()})
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentError(null);
                            setPaymentModal({
                              purpose: "PROJECT_TASK_UNIT",
                              targetId: unit.id,
                              title: `${unit.projectName}: ${unit.title}`,
                              amountUsd: unit.totalAmountUsd,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          {`Pay Per Task Unit ($${unit.totalAmountUsd.toLocaleString()})`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Track 3: Client Portal Dedicated Payments Tab (Recurring Dates, 1st Mo Balance -> Monthly Full, Task Units, PDF Payslips) */}
      {portalTab === "payments" && (
        <div className="space-y-6">
          {/* Header Banner */}
          <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-[#0A192F] to-[#1E3A8A] text-white p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                <CreditCard className="h-3.5 w-3.5" /> Client Portal Payments · PayHere · Bank Transfer · Western Union
              </div>
              <h3 className="font-heading text-xl font-bold">
                Monthly Retainers, Recurring Due Dates &amp; Official Monthly Payslips
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed">
                <strong>Staff Augmentation Billing Rule:</strong> Complete your initial onboarding payment during hiring; settle your <strong>1st month remaining balance</strong> on the first recurring date, then settle the <strong>full monthly price</strong> every recurring month onward. Download each monthly PDF payslip immediately once paid.
              </p>
            </div>
          </div>

          {/* Monthly, Weekly & Task-Based Payment Schedules */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-heading text-base font-bold text-[#0A0F1A]">
                Monthly, Weekly &amp; Task-Based Payment Schedules ({billingPlans.length})
              </h4>
              <span className="text-[11px] text-slate-500">
                Admin-configured pricing: 5% (≤ $3,600) or $135 (&gt; $3,600) Initial → Remaining Balance → 100% Onward
              </span>
            </div>

            {billingPlans.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active engagement payment schedules yet. Once a specialist finishes the Client Management Meeting and enters Contracts / Payment / Hired, their schedule appears here.
              </p>
            ) : (
              <div className="space-y-4">
                {billingPlans.map((plan) => {
                  const pType = plan.planType || "MONTHLY";
                  const pTypeLabel =
                    pType === "WEEKLY" ? "Weekly" : pType === "TASK_BASED" ? "Task-Based" : "Monthly";
                  const unitWord =
                    pType === "WEEKLY" ? "week" : pType === "TASK_BASED" ? "task" : "month";
                  const priceReady = Boolean(plan.priceConfigured && plan.fullMonthlyRateUsd > 0);
                  const isUpcomingOrNotified =
                    Boolean(plan.paymentGateLocked) ||
                    Boolean(plan.reminderSentAt) ||
                    (new Date(plan.nextDueDate).getTime() - Date.now()) / 86400000 <= 7;
                  return (
                    <div
                      key={plan.id}
                      className={`rounded-xl border-2 p-5 space-y-3 ${
                        plan.paymentGateLocked
                          ? "border-rose-300 bg-rose-50/40"
                          : isUpcomingOrNotified
                            ? "border-amber-300 bg-amber-50/40"
                            : "border-slate-200 bg-[#F8FAFC]"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold bg-[#0A192F] text-white px-2.5 py-0.5 rounded">
                              {plan.profileCode}
                            </span>
                            <span className="rounded-full bg-[#0A192F] text-sky-200 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                              {pTypeLabel} Plan
                              {pType !== "TASK_BASED" && Number(plan.totalDurationCycles ?? 0) > 0
                                ? ` · ${plan.totalDurationCycles} ${pType === "WEEKLY" ? "Wks" : "Mos"}`
                                : pType !== "TASK_BASED"
                                  ? " · Auto Ongoing"
                                  : " · Manual"}
                            </span>
                            <span className="rounded-full bg-sky-100 text-[#1D4ED8] px-2.5 py-0.5 text-[10px] font-bold">
                              {plan.cycleLabel}
                            </span>
                            {plan.paymentGateLocked && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                                <Lock className="h-3 w-3" /> Tasks &amp; Engineer Chat Paused Until Paid
                              </span>
                            )}
                            {isUpcomingOrNotified && priceReady && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                                <Bell className="h-3 w-3" /> Due Date: {plan.nextDueDate}
                              </span>
                            )}
                          </div>
                          <h5 className="font-heading text-sm font-bold text-[#0A0F1A]">
                            {plan.roleTitle}
                          </h5>
                          {!priceReady ? (
                            <p className="text-xs text-amber-800 font-medium pt-1">
                              Admin has not finalized and published the agreed price yet. Once published after your Management Meeting, full breakdown &amp; initial deposit appear here.
                            </p>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-[11px] text-slate-600">
                              <div>
                                Agreed {pTypeLabel} Price: <strong className="text-[#0A0F1A]">${plan.fullMonthlyRateUsd.toLocaleString()}/{unitWord}</strong>
                              </div>
                              <div>
                                Initial Deposit ({isCappedInitialDeposit(plan.fullMonthlyRateUsd) ? "$135 > $3,600" : "5%"}): <strong className="text-[#0A0F1A]">${plan.initialDepositUsd.toLocaleString()}</strong>
                              </div>
                              <div>
                                After 1st {unitWord} ({isCappedInitialDeposit(plan.fullMonthlyRateUsd) ? "Balance" : "95%"}): <strong className="text-[#0A0F1A]">${plan.firstMonthBalanceUsd.toLocaleString()}</strong>
                              </div>
                              <div>
                                Due Date (Next {unitWord}s 100%): <strong className="text-[#1D4ED8]">{plan.nextDueDate}</strong>
                              </div>
                            </div>
                          )}
                          {plan.reminderMessage && (
                            <p className="text-[11px] text-amber-900 bg-white border border-amber-200 rounded-lg px-3 py-1.5 mt-2">
                              <strong>Admin Notice:</strong> {plan.reminderMessage}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 flex flex-col items-end gap-1.5">
                          <div className="text-right text-[11px] text-slate-500">
                            {priceReady ? "Amount Due For Current Cycle" : "Awaiting Admin Price"}
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {plan.activeInvoiceNo && priceReady && (
                              <a
                                href={`/api/portal/payments/invoice/${encodeURIComponent(plan.activeInvoiceNo)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-[#0A192F] bg-white px-3.5 py-2 text-[11px] font-bold text-[#0A192F] hover:bg-slate-50 transition"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Invoice ({plan.activeInvoiceNo})
                              </a>
                            )}
                            {(() => {
                              if (plan.status === "COMPLETED") {
                                return (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-4 py-2 text-xs font-bold text-emerald-800">
                                    <CheckCircle2 className="h-3.5 w-3.5" /> All Scheduled Cycles Paid ✓
                                  </span>
                                );
                              }
                              if (!priceReady) {
                                return (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 px-4 py-2 text-xs font-bold text-slate-600">
                                    <Clock className="h-3.5 w-3.5" /> Awaiting Admin Price
                                  </span>
                                );
                              }
                              const linkedReq = requests.find((r) => r.id === plan.pipelineRequestId);
                              const contractsComplete =
                                linkedReq?.stage === "HIRED" ||
                                (linkedReq &&
                                  linkedReq.signatureRequests.length >= 3 &&
                                  linkedReq.signatureRequests.every((s) => s.status === "SIGNED") &&
                                  Boolean(linkedReq.engineerContractSigned));
                              if (!contractsComplete) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setPortalTab("staff")}
                                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-amber-700 transition"
                                  >
                                    <FileSignature className="h-3.5 w-3.5" />
                                    Sign All Agreements First →
                                  </button>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPaymentError(null);
                                    setPaymentModal({
                                      purpose: plan.nextPurpose,
                                      targetId: plan.pipelineRequestId,
                                      title: `${plan.cycleLabel} — ${plan.profileCode} (Due ${plan.nextDueDate})`,
                                      amountUsd: plan.amountDueNowUsd,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                                >
                                  <CreditCard className="h-3.5 w-3.5" />
                                  Pay Now (${plan.amountDueNowUsd.toLocaleString()}) →
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unpaid Project Task-Unit Invoices (also payable from Payments Tab) */}
          {projectUnits.some((u) => u.paymentStatus !== "PAID") && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
              <h4 className="font-heading text-base font-bold text-[#0A0F1A]">
                Pending Project Task-Unit Invoices ({projectUnits.filter((u) => u.paymentStatus !== "PAID").length})
              </h4>
              <div className="space-y-2.5">
                {projectUnits
                  .filter((u) => u.paymentStatus !== "PAID")
                  .map((unit) => (
                    <div
                      key={unit.id}
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <span className="font-bold text-[#0A0F1A]">{unit.projectName}</span> — {unit.title}
                        <div className="text-slate-500 mt-0.5">
                          {unit.taskUnitsCount} Task Unit(s) × ${unit.unitPriceUsd} ={" "}
                          <strong>${unit.totalAmountUsd.toLocaleString()} USD</strong>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentError(null);
                          setPaymentModal({
                            purpose: "PROJECT_TASK_UNIT",
                            targetId: unit.id,
                            title: `${unit.projectName}: ${unit.title}`,
                            amountUsd: unit.totalAmountUsd,
                          });
                        }}
                        className="rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F]"
                      >
                        Pay Task Unit (${unit.totalAmountUsd.toLocaleString()}) →
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Auto-Generated Monthly Invoices (04_Invoice_Template) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-heading text-base font-bold text-[#0A0F1A]">
                Auto-Generated Engagement Invoices ({invoices.length})
              </h4>
              <span className="text-[11px] text-slate-500">
                Auto-filled at payment opening &amp; every recurring monthly cycle
              </span>
            </div>

            {invoices.length === 0 ? (
              <p className="text-xs text-slate-500">
                Invoices auto-generate here when hiring payment opens and at each monthly cycle.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#0A192F]">{inv.invoiceNo}</span>
                        <span className="font-semibold text-slate-800">{inv.description}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-mono text-slate-600">
                          {inv.sowReference}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {inv.engineerLabel} · Invoice Date: <strong>{inv.invoiceDate}</strong> · Due Date:{" "}
                        <strong className="text-[#1D4ED8]">{inv.dueDate}</strong>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <strong className="text-[#0A0F1A]">
                        ${inv.amountUsd.toLocaleString()}.00 USD
                      </strong>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          inv.status === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {inv.status}
                      </span>
                      <a
                        href={`/api/portal/payments/invoice/${encodeURIComponent(inv.invoiceNo)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#1E3A8A]"
                      >
                        <Download className="h-3 w-3" />
                        Invoice PDF
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Completed Settlements & Official Monthly Payslips */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-heading text-base font-bold text-[#0A0F1A]">
                Payment History &amp; Official Monthly Payslips ({paymentTransactions.length})
              </h4>
              <span className="text-[11px] text-slate-500">
                Payslip PDF auto-emailed upon settlement
              </span>
            </div>

            {paymentTransactions.length === 0 ? (
              <p className="text-xs text-slate-500">No gateway payments recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {paymentTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#0A192F] mr-2">
                        {tx.orderRef}
                      </span>
                      <span className="font-semibold text-slate-800">{tx.itemLabel}</span>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Method:{" "}
                        {tx.provider === "BANK_TRANSFER"
                          ? "Bank Transfer"
                          : tx.provider === "WESTERN_UNION"
                            ? "Western Union"
                            : tx.provider === "BANK_DEPOSIT"
                              ? "Bank Deposit"
                              : tx.provider}
                        {tx.externalRef ? ` · Ref: ${tx.externalRef}` : ""} ·{" "}
                        {tx.status === "PAID" && tx.paidAt
                          ? `Approved & Paid: ${new Date(tx.paidAt).toLocaleString()}`
                          : tx.status === "PENDING_APPROVAL"
                            ? `${tx.provider === "WESTERN_UNION" ? "Receipt" : tx.provider === "BANK_DEPOSIT" ? "Deposit Slip" : "Payslip"} Uploaded — Awaiting Admin Approval`
                            : tx.status === "FAILED"
                              ? "Expired / Declined"
                              : "Awaiting Confirmation"}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <strong className="text-[#0A0F1A]">
                        ${tx.amountUsd.toLocaleString()} USD
                      </strong>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          tx.status === "PAID"
                            ? "bg-emerald-100 text-emerald-800"
                            : tx.status === "FAILED"
                              ? "bg-red-100 text-red-700"
                              : tx.status === "PENDING_APPROVAL"
                                ? "bg-sky-100 text-[#1D4ED8]"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {tx.status === "PENDING_APPROVAL" ? "AWAITING ADMIN APPROVAL" : tx.status}
                      </span>
                      {(tx.provider === "BANK_TRANSFER" ||
                        tx.provider === "WESTERN_UNION" ||
                        tx.provider === "BANK_DEPOSIT") &&
                        tx.status === "PENDING" &&
                        tx.bankSlipExpiresAt &&
                        new Date(tx.bankSlipExpiresAt).getTime() > Date.now() && (
                          <button
                            type="button"
                            onClick={() => {
                              const manualProv = tx.provider as ManualGatewayId;
                              const prevFailed = getManualFailedAttempts(
                                tx.purpose,
                                tx.targetId,
                                manualProv
                              );
                              setPaymentError(null);
                              setBankSuccessMsg(null);
                              setSelectedGateway(manualProv);
                              setPaymentModal({
                                purpose: tx.purpose as "PROJECT_TASK_UNIT" | "STAFF_ONBOARDING" | "STAFF_MONTH_END",
                                targetId: tx.targetId,
                                title: tx.itemLabel,
                                amountUsd: tx.amountUsd,
                              });
                              setBankTransferSession({
                                orderRef: tx.orderRef,
                                provider: manualProv,
                                amountUsd: tx.amountUsd,
                                itemLabel: tx.itemLabel,
                                expiresAt: tx.bankSlipExpiresAt!,
                                attemptNumber: Math.min(maxManualAttempts, prevFailed + 1),
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0A192F]"
                          >
                            <Clock className="h-3 w-3" />
                            {tx.provider === "WESTERN_UNION"
                              ? "Upload Receipt (Active Timer) →"
                              : tx.provider === "BANK_DEPOSIT"
                                ? "Upload Deposit Slip (Active Timer) →"
                                : "Upload Payslip (Active Timer) →"}
                          </button>
                        )}
                      {tx.bankSlipPath && (
                        <a
                          href={`/api/portal/payments/bank-slip/${encodeURIComponent(tx.orderRef)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-[#0A192F] bg-white px-3 py-1.5 text-[11px] font-bold text-[#0A192F] hover:bg-slate-50"
                        >
                          <ExternalLink className="h-3 w-3" />
                          View Uploaded Payslip
                        </a>
                      )}
                      {tx.status === "PAID" && (
                        <a
                          href={`/api/portal/payments/payslip/${tx.orderRef}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"
                        >
                          <Download className="h-3 w-3" />
                          Monthly Payslip PDF
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Track 4: Connect with Via Codos Management & Online Meeting Rooms directly inside Client Portal */}
      {portalTab === "management" && (
        <PortalManagementConnectPanel
          apiEndpoint="/api/portal/management"
          viewerRole="client"
          portalLabel="Client Portal"
        />
      )}

      {/* Modal: Request One or More Engineers */}
      {requestEngineersModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitBatchEngineerRequest}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-heading text-lg font-bold text-[#0A0F1A]">
                  Request One or More Engineers
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Select one or multiple specialists from our anonymized bench to initiate Stage 1 (Requested). Admin will review and release tailored CVs for each.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRequestEngineersModalOpen(false)}
                className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>

            <input
              type="text"
              value={benchSearch}
              onChange={(e) => {
                const nextVal = e.target.value;
                setBenchSearch(nextVal);
                void fetchBenchPage(1, nextVal, false);
              }}
              placeholder="Search by Profile ID (VC-IT-104), role title, domain, or tech stack..."
              className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3.5 py-2 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />

            {selectedRequestTalentIds.length > 0 && (
              <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-[#0A192F] mr-1">
                  Selected ({selectedRequestTalentIds.length}):
                </span>
                {benchProfiles
                  .filter((bp) => selectedRequestTalentIds.includes(bp.id))
                  .map((bp) => (
                    <span
                      key={bp.id}
                      className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] text-white px-2.5 py-0.5 text-[10px] font-bold"
                    >
                      {bp.profileCode}
                      <button
                        type="button"
                        onClick={() => toggleRequestTalent(bp.id)}
                        className="text-sky-300 hover:text-white ml-0.5"
                      >
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {loadingBench ? (
                <div className="py-8 text-center text-slate-500">Loading available specialists...</div>
              ) : (
                benchProfiles
                  .filter((bp) => {
                    const q = benchSearch.trim().toLowerCase();
                    if (!q) return true;
                    const hay = `${bp.profileCode} ${bp.roleTitle} ${bp.domainName} ${bp.skills.join(" ")}`.toLowerCase();
                    return hay.includes(q);
                  })
                  .map((bp) => {
                    const checked = selectedRequestTalentIds.includes(bp.id);
                    const isAlreadyAssigned =
                      bp.placementStatus === "PLACED" || Boolean(bp.inActivePipeline);
                    const hasOpenRequest = requests.some(
                      (r) =>
                        r.talent.id === bp.id &&
                        !["REJECTED", "RELEASED"].includes(r.stage)
                    );
                    return (
                      <label
                        key={bp.id}
                        className={`flex items-start gap-3 rounded-xl border p-3 transition ${
                          isAlreadyAssigned
                            ? "border-amber-200 bg-amber-50/50 opacity-75 cursor-not-allowed"
                            : checked
                              ? "border-[#1D4ED8] bg-sky-50/60 cursor-pointer"
                              : "border-slate-200 bg-[#F8FAFC] hover:border-slate-300 cursor-pointer"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isAlreadyAssigned}
                          checked={checked}
                          onChange={() => {
                            if (!isAlreadyAssigned) toggleRequestTalent(bp.id);
                          }}
                          className="mt-1 rounded border-slate-300 text-[#1D4ED8] disabled:opacity-50"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded text-[10px]">
                              {bp.profileCode}
                            </span>
                            <span className="font-bold text-[#0A0F1A]">{bp.roleTitle}</span>
                            <span className="text-[11px] text-slate-500">({bp.domainName})</span>
                            {isAlreadyAssigned ? (
                              <span className="text-[10px] font-bold text-red-600">
                                Already Assigned · Until Released
                              </span>
                            ) : hasOpenRequest ? (
                              <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                                Already Requested
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {bp.yearsExperience}+ yrs exp · ${bp.monthlyRateUsd.toLocaleString()}/mo ·{" "}
                            {bp.skills.slice(0, 5).join(", ")}
                          </div>
                        </div>
                      </label>
                    );
                  })
              )}
              {!loadingBench && benchHasMore && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={loadingMoreBench}
                    onClick={() => void fetchBenchPage(benchPage + 1, benchSearch, true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#1D4ED8] bg-white px-4 py-1.5 text-[11px] font-bold text-[#1D4ED8] hover:bg-sky-50 disabled:opacity-50"
                  >
                    {loadingMoreBench
                      ? "Loading..."
                      : `Load More Engineers (${benchProfiles.length} of ${benchTotalCount})`}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Shared Project Notes / Team Requirements (Optional)
              </label>
              <textarea
                rows={2}
                value={batchRequestNotes}
                onChange={(e) => setBatchRequestNotes(e.target.value)}
                placeholder="Describe your stack, target start date, or preferred timezone overlap..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setRequestEngineersModalOpen(false)}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingBatchRequest || selectedRequestTalentIds.length === 0}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                {submittingBatchRequest
                  ? "Submitting..."
                  : `Submit Request (${selectedRequestTalentIds.length} Engineer${
                      selectedRequestTalentIds.length === 1 ? "" : "s"
                    }) →`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Select & Schedule Live Meeting OR Via Codos Agent Interview */}
      {interviewModalPipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleScheduleInterview(e, false)}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-heading text-lg font-bold text-[#0A0F1A]">
              {editingInterviewId ? "Edit Scheduled Interview / Meeting" : "Interview Process Selection"} —{" "}
              {interviewModalPipe.talent.profileCode}
            </h3>

            {/* Two Interview Modes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setInterviewModeChoice("LIVE")}
                className={`text-left rounded-xl border p-3.5 transition ${
                  interviewModeChoice === "LIVE"
                    ? "border-[#1D4ED8] bg-sky-50 ring-2 ring-[#1D4ED8]/20"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs text-[#0A0F1A]">
                  <Video className="h-4 w-4 text-[#1D4ED8]" />
                  1. Live Meeting (Zoom / Teams / Classroom / 3rd-Party)
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Schedule a live interview using Zoom, Microsoft Teams, Google Classroom, or another meeting link with date, time, ID &amp; password.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setInterviewModeChoice("AGENT")}
                className={`text-left rounded-xl border p-3.5 transition ${
                  interviewModeChoice === "AGENT"
                    ? "border-[#1D4ED8] bg-sky-50 ring-2 ring-[#1D4ED8]/20"
                    : "border-slate-200 bg-white hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-xs text-[#0A0F1A]">
                  <UserCheck className="h-4 w-4 text-[#1D4ED8]" />
                  2. Via Codos Agent Interview
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Send your preferred date &amp; time (with optional questions) to Via Codos Admin. Admin interviews the candidate and sends you the meeting recording link.
                </p>
              </button>
            </div>

            <TimezoneSlotPicker
              slot={interviewSlot}
              onSlotChange={setInterviewSlot}
              timezone={interviewTz}
              onTimezoneChange={setInterviewTz}
              slotLabel={
                interviewModeChoice === "LIVE"
                  ? "Pick Live Meeting Date & Time"
                  : "Pick Preferred Date & Time for Via Codos Admin"
              }
              required
            />

            {interviewModeChoice === "LIVE" && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#0A0F1A]">
                    Select Meeting Platform
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {LIVE_MEETING_PLATFORMS.map((plat) => (
                      <button
                        key={plat.id}
                        type="button"
                        onClick={() => setLiveMeetingPlatform(plat.id)}
                        className={`rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                          liveMeetingPlatform === plat.id
                            ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:border-[#1D4ED8]"
                        }`}
                      >
                        {plat.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {liveMeetingPlatform !== "VIACODOS" && (
                  <div className="space-y-2.5 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                        Meeting Link (URL) *
                      </label>
                      <input
                        type="url"
                        required
                        value={externalMeetingUrl}
                        onChange={(e) => setExternalMeetingUrl(e.target.value)}
                        placeholder={
                          LIVE_MEETING_PLATFORMS.find((p) => p.id === liveMeetingPlatform)
                            ?.placeholderUrl || "https://..."
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                          Meeting ID (optional)
                        </label>
                        <input
                          type="text"
                          value={externalMeetingId}
                          onChange={(e) => setExternalMeetingId(e.target.value)}
                          placeholder="e.g. 842 1920 3311"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                          Password / Passcode (optional)
                        </label>
                        <input
                          type="text"
                          value={externalMeetingPassword}
                          onChange={(e) => setExternalMeetingPassword(e.target.value)}
                          placeholder="e.g. ViaCodos2026"
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#0A0F1A]">
                    Live Meeting Agenda / Notes (optional — visible to invited engineer)
                  </label>
                  <textarea
                    rows={2}
                    value={liveInterviewNotes}
                    onChange={(e) => setLiveInterviewNotes(e.target.value)}
                    placeholder="e.g. Live system architecture walkthrough & Q&A with engineering team"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            {interviewModeChoice === "AGENT" && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <label className="block text-xs font-semibold text-[#0A0F1A]">
                  Interview Questions for Via Codos Admin (Optional)
                </label>
                <p className="text-[11px] text-slate-500">
                  Leave empty for standard technical &amp; role screening, or add specific questions you would like Via Codos Admin to ask the specialist during the recorded interview.
                </p>
                {questions.map((q, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="text"
                      value={q}
                      onChange={(e) => {
                        const next = [...questions];
                        next[idx] = e.target.value;
                        setQuestions(next);
                      }}
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setQuestions(questions.filter((_, i) => i !== idx))}
                      className="text-xs text-red-600 px-2"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="Optional question for interviewer..."
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newQuestion.trim()) {
                        setQuestions([...questions, newQuestion.trim()]);
                        setNewQuestion("");
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:border-[#1D4ED8]"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submittingInterview}
                onClick={() => {
                  setInterviewModalPipe(null);
                  setEditingInterviewId(null);
                }}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              {interviewModeChoice === "LIVE" ? (
                <button
                  type="submit"
                  disabled={submittingInterview}
                  className="rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {submittingInterview
                    ? "Saving..."
                    : editingInterviewId
                      ? "Save Updated Live Meeting"
                      : "Schedule Meeting"}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submittingInterview}
                  className="rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {submittingInterview
                    ? "Sending..."
                    : editingInterviewId
                      ? "Update Agent Interview Request"
                      : "Send Request to Via Codos Admin"}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Modal: Meet via Codos Management */}
      {meetingModalPipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleBookMeeting}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-heading text-lg font-bold text-[#0A0F1A]">
              Step 4: Schedule Meeting with Via Codos Management
            </h3>
            <p className="text-xs text-slate-600">
              Share your Zoom, Microsoft Teams, Google Classroom, or third-party meeting link for candidate{" "}
              <strong>{meetingModalPipe.talent.profileCode}</strong>. This Step 4 meeting is visible in the{" "}
              <strong>Admin Panel only</strong>.
            </p>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#0A0F1A]">
                Select Meeting Platform *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {LIVE_MEETING_PLATFORMS.map((plat) => (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => setStep4MeetingPlatform(plat.id)}
                    className={`rounded-xl border px-3 py-2 text-center font-bold transition ${
                      step4MeetingPlatform === plat.id
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    {plat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                Meeting Link (URL) *
              </label>
              <input
                required
                type="url"
                value={meetingExternalUrl}
                onChange={(e) => setMeetingExternalUrl(e.target.value)}
                placeholder={
                  LIVE_MEETING_PLATFORMS.find((p) => p.id === step4MeetingPlatform)
                    ?.placeholderUrl || "https://zoom.us/j/..."
                }
                className="w-full rounded-xl border border-[#1D4ED8]/50 bg-sky-50/30 px-3 py-2 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Meeting ID
                </label>
                <input
                  type="text"
                  value={meetingExternalId}
                  onChange={(e) => setMeetingExternalId(e.target.value)}
                  placeholder="e.g. 845 1920 3311"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Password / Passcode
                </label>
                <input
                  type="text"
                  value={meetingExternalPassword}
                  onChange={(e) => setMeetingExternalPassword(e.target.value)}
                  placeholder="e.g. Vc2026!"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <TimezoneSlotPicker
              slot={meetingSlot}
              onSlotChange={setMeetingSlot}
              timezone={meetingTz}
              onTimezoneChange={setMeetingTz}
              slotLabel="Calendar Date & Time"
              required
            />
            <div>
              <label className="block text-xs font-semibold mb-1">Agenda / Meeting Notes</label>
              <textarea
                rows={3}
                value={meetingNotes}
                onChange={(e) => setMeetingNotes(e.target.value)}
                placeholder="Key topics, start date expectations, team structure..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={submittingMeeting}
                onClick={() => setMeetingModalPipe(null)}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingMeeting}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {submittingMeeting ? "Scheduling..." : "Schedule Management Meeting"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Gateway History Strip (compact preview when outside Payments / Management tabs) */}
      {portalTab !== "payments" && portalTab !== "management" && paymentTransactions.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="font-heading text-sm font-bold text-[#0A0F1A]">
              Recent Gateway Settlements ({paymentTransactions.length})
            </h4>
            <span className="text-[11px] text-slate-500">PayHere · Bank Transfer · Western Union</span>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {paymentTransactions.slice(0, 6).map((tx) => (
              <div key={tx.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono font-bold text-[#0A192F] mr-2">{tx.orderRef}</span>
                  <span className="font-medium text-slate-800">{tx.itemLabel}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                    {tx.provider}
                  </span>
                  <strong className="text-[#0A0F1A]">${tx.amountUsd.toLocaleString()}</strong>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      tx.status === "PAID"
                        ? "bg-emerald-100 text-emerald-800"
                        : tx.status === "FAILED"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {tx.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: CV PDF Preview */}
      {cvPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="flex flex-col w-full max-w-4xl h-[88vh] rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 bg-[#F8FAFC]">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Anonymized Candidate CV
                </div>
                <h3 className="font-heading text-sm font-bold text-[#0A0F1A]">
                  {cvPreviewModal.profileCode} — {cvPreviewModal.filename}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={cvPreviewModal.blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#1D4ED8] px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in New Tab
                </a>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(cvPreviewModal.blobUrl, cvPreviewModal.filename)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0A192F] transition cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download CV
                </button>
                <button
                  type="button"
                  onClick={closeCvPreviewModal}
                  className="rounded-full border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <iframe
              src={cvPreviewModal.blobUrl}
              title={`CV Preview ${cvPreviewModal.profileCode}`}
              className="flex-1 w-full bg-slate-100"
            />
          </div>
        </div>
      )}

      {/* Modal: 4-Method Payment Checkout (PayHere · Bank Transfer · Western Union · Bank Deposit) */}
      {paymentModal && (() => {
        const selectedManualProvider: ManualGatewayId | null =
          selectedGateway === "BANK_TRANSFER" ||
          selectedGateway === "WESTERN_UNION" ||
          selectedGateway === "BANK_DEPOSIT"
            ? selectedGateway
            : null;
        const selectedManualFailed = selectedManualProvider
          ? getManualFailedAttempts(
              paymentModal.purpose,
              paymentModal.targetId,
              selectedManualProvider
            )
          : 0;
        const selectedManualExhausted =
          selectedManualProvider !== null && selectedManualFailed >= maxManualAttempts;
        const isWuSession = bankTransferSession?.provider === "WESTERN_UNION";
        const isDepositSession = bankTransferSession?.provider === "BANK_DEPOSIT";
        const sessionMethodLabel = bankTransferSession
          ? getManualMethodLabel(bankTransferSession.provider)
          : "Bank Transfer";
        const sessionWindowLabel = isDepositSession ? "4-Day" : "45-Minute";
        const sessionDocLabel = isWuSession
          ? "Receipt"
          : isDepositSession
            ? "Payment Slip"
            : "Payslip";

        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 sm:p-7 shadow-2xl space-y-5 my-auto max-h-[94vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  {bankTransferSession
                    ? `${sessionMethodLabel} — ${sessionWindowLabel} ${sessionDocLabel} Upload (Attempt ${bankTransferSession.attemptNumber} of ${maxManualAttempts})`
                    : "Choose Payment Gateway"}
                </div>
                <h3 className="font-heading text-lg font-bold text-[#0A0F1A] mt-0.5">
                  {paymentModal.title}
                </h3>
                <div className="text-xs text-slate-600 mt-1">
                  Amount Due: <strong className="text-sm text-[#0A192F]">${paymentModal.amountUsd.toLocaleString()} USD</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPaymentModal(null);
                  setBankTransferSession(null);
                  setBankSlipFile(null);
                  setTransferRefInput("");
                  setBankSuccessMsg(null);
                  setPaymentError(null);
                }}
                className="text-xs font-semibold text-slate-500 hover:text-[#0A0F1A]"
              >
                Close
              </button>
            </div>

            {!bankTransferSession && !bankSuccessMsg && (
              <div className="space-y-2.5">
                {(
                  [
                    {
                      id: "PAYHERE" as const,
                      name: "PayHere",
                      desc: "Sri Lanka & International Visa / Mastercard / Mobile Wallet",
                      logo: "/assets/payments/payhere-logo.png",
                      darkBg: false,
                    },
                    {
                      id: "BANK_TRANSFER" as const,
                      name: "Bank Transfer",
                      desc: "Direct Wire / SWIFT Deposit · 45-Min Payslip Upload (Up to 3 Attempts)",
                      logo: "/assets/payments/bank-transfer-logo.png",
                      darkBg: false,
                    },
                    {
                      id: "WESTERN_UNION" as const,
                      name: "Western Union",
                      desc: "Global Money Transfer (MTCN) · 45-Min Receipt Upload (Up to 3 Attempts)",
                      logo: "/assets/payments/western-union-logo.png",
                      darkBg: false,
                    },
                    {
                      id: "BANK_DEPOSIT" as const,
                      name: "Bank Deposit",
                      desc: "Visit Bank Branch & Deposit Cash/Cheque · 4-Day Payment Slip Upload (Up to 3 Attempts)",
                      logo: "/assets/payments/bank-deposit-logo.svg",
                      darkBg: false,
                    },
                  ]
                ).map((gw) => {
                  const st = providerStatuses?.[gw.id];
                  const isSelected = selectedGateway === gw.id;
                  const isManual =
                    gw.id === "BANK_TRANSFER" ||
                    gw.id === "WESTERN_UNION" ||
                    gw.id === "BANK_DEPOSIT";
                  const failedCount = isManual
                    ? getManualFailedAttempts(paymentModal.purpose, paymentModal.targetId, gw.id)
                    : 0;
                  const attemptsExhausted = isManual && failedCount >= maxManualAttempts;
                  return (
                    <button
                      key={gw.id}
                      type="button"
                      onClick={() => {
                        setSelectedGateway(gw.id);
                        setPaymentError(null);
                        setBankSuccessMsg(null);
                      }}
                      className={`w-full text-left rounded-xl border-2 p-3.5 transition flex items-center justify-between gap-3 ${
                        isSelected
                          ? attemptsExhausted
                            ? "border-red-400 bg-red-50/60"
                            : "border-[#1D4ED8] bg-sky-50/70"
                          : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`shrink-0 h-14 w-36 rounded-lg border flex items-center justify-center px-1.5 py-1.5 overflow-hidden ${
                            gw.darkBg
                              ? "bg-[#0D0D0D] border-slate-800"
                              : "bg-white border-slate-200"
                          }`}
                        >
                          <img
                            src={`${gw.logo}?v=3`}
                            alt={`${gw.name} logo`}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0A0F1A]">{gw.name}</div>
                          <div className="text-[11px] text-slate-600">{gw.desc}</div>
                        </div>
                      </div>
                      {(attemptsExhausted ||
                        (isManual && failedCount > 0) ||
                        (!isManual && st && !st.configured)) && (
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            attemptsExhausted
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {attemptsExhausted
                            ? `${failedCount}/${maxManualAttempts} Failed`
                            : isManual
                              ? `Attempt ${failedCount + 1}/${maxManualAttempts}`
                              : "Keys needed in .env"}
                        </span>
                      )}
                    </button>
                  );
                })}

                {selectedManualExhausted && selectedManualProvider && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 space-y-1.5">
                    <div className="font-bold">
                      All {maxManualAttempts} {getManualMethodLabel(selectedManualProvider)} attempts have failed or expired.
                    </div>
                    <div className="text-[11px] text-red-800">
                      Please contact <strong>Via Codos</strong> support for manual payment assistance:
                    </div>
                    <a
                      href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Payment Assistance (${paymentModal.title})`)}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white border border-red-300 px-3 py-1 text-[11px] font-bold text-[#0A192F] hover:bg-red-100"
                    >
                      Contact Via Codos: {supportEmail}
                    </a>
                  </div>
                )}
              </div>
            )}

            {bankTransferSession && !bankSuccessMsg && (() => {
              const expired = bankCountdownSec <= 0;
              const isWu = bankTransferSession.provider === "WESTERN_UNION";
              const isDeposit = bankTransferSession.provider === "BANK_DEPOSIT";
              const formattedTimer = formatCountdownRemaining(bankCountdownSec);
              const failedUsed = Math.max(
                bankTransferSession.attemptNumber,
                getManualFailedAttempts(
                  paymentModal.purpose,
                  paymentModal.targetId,
                  bankTransferSession.provider
                )
              );
              const attemptsRemaining = Math.max(0, maxManualAttempts - failedUsed);

              return (
                <div className="rounded-xl border-2 border-[#1D4ED8]/30 bg-slate-50 p-4 space-y-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[#0A192F] flex items-center gap-1.5">
                      <Landmark className="h-4 w-4 text-[#1D4ED8]" />
                      Order Ref: <span className="font-mono text-[#1D4ED8]">{bankTransferSession.orderRef}</span>
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                        Attempt {bankTransferSession.attemptNumber}/{maxManualAttempts}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-mono text-xs font-extrabold ${
                        expired
                          ? "bg-red-100 text-red-700"
                          : bankCountdownSec <= 180
                            ? "bg-amber-100 text-amber-900"
                            : "bg-[#0A192F] text-white"
                      }`}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {expired ? "00:00 EXPIRED" : `${formattedTimer} Left to Upload`}
                    </span>
                  </div>

                  {(() => {
                    const bankFields = [
                      { label: "Beneficiary Name", value: bankDetails?.beneficiaryName || "VIA CODOS (PVT) LTD", tone: "bold" },
                      { label: "Bank Name", value: bankDetails?.bankName || "Hatton National Bank PLC (HNB)", tone: "bold" },
                      { label: "Bank Address", value: bankDetails?.bankAddress || "Galle Branch", tone: "normal" },
                      { label: "Country", value: bankDetails?.country || "Sri Lanka", tone: "normal" },
                      { label: "Account Number", value: bankDetails?.accountNumber || "013010035641", tone: "accent" },
                      { label: "SWIFT / BIC Code", value: bankDetails?.swiftCode || "HBLILKLX", tone: "accent" },
                      { label: "Branch Code", value: bankDetails?.branchCode || "013", tone: "mono" },
                      { label: "Bank Code", value: bankDetails?.bankCode || "7083", tone: "mono" },
                    ];
                    const bankCard = (title: string) => (
                      <div className="bg-white rounded-xl border border-slate-300 p-4 sm:p-5 space-y-3 shadow-xs">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-[#1D4ED8] border-b border-slate-100 pb-2">
                          {title}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm text-slate-800">
                          {bankFields.map((field) => (
                            <div key={field.label}>
                              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                {field.label}
                              </div>
                              <div
                                className={`mt-0.5 select-all ${
                                  field.tone === "accent"
                                    ? "font-mono text-base font-extrabold text-[#1D4ED8]"
                                    : field.tone === "mono"
                                      ? "font-mono text-sm font-bold text-[#0A0F1A]"
                                      : field.tone === "bold"
                                        ? "font-bold text-[#0A0F1A]"
                                        : "font-semibold text-[#0A0F1A]"
                                }`}
                              >
                                {field.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );

                    return isWu ? (
                      <div className="space-y-3">
                        <div className="bg-white rounded-xl border border-slate-300 p-4 sm:p-5 space-y-3 shadow-xs">
                          <div className="text-xs font-extrabold uppercase tracking-wider text-[#1D4ED8] border-b border-slate-100 pb-2">
                            Western Union Receiver Details
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm text-slate-800">
                            <div>
                              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Name on NIC</div>
                              <div className="font-bold text-[#0A0F1A] mt-0.5 select-all">
                                {westernUnionDetails?.receiverName || "Mohemed Risam Mohemed Aabid"}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">NIC Number</div>
                              <div className="font-mono text-base font-extrabold text-[#1D4ED8] mt-0.5 select-all">
                                {westernUnionDetails?.nicNumber || "200406700829"}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Country</div>
                              <div className="font-semibold text-[#0A0F1A] mt-0.5 select-all">
                                {westernUnionDetails?.country || "Sri Lanka"}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Support Email</div>
                              <div className="font-semibold text-[#0A0F1A] mt-0.5 select-all">
                                {westernUnionDetails?.contactEmail || supportEmail}
                              </div>
                            </div>
                          </div>
                        </div>
                        {bankCard("Additional Bank Details (If Needed)")}
                      </div>
                    ) : (
                      bankCard(
                        isDeposit
                          ? "Via Codos Bank Details — Visit Relevant Bank Branch to Deposit"
                          : "Bank Account Details for Wire / Direct Deposit"
                      )
                    );
                  })()}

                  {isDeposit ? (
                    <div className="rounded-lg border border-sky-200 bg-sky-50/80 p-3.5 text-xs text-[#0A192F] space-y-1.5">
                      <div className="font-bold text-[#1D4ED8]">
                        Deposit Instructions (4-Day Window):
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-700">
                        <li>
                          Go to your relevant bank branch (e.g.{" "}
                          <strong>{bankDetails?.bankName || "Hatton National Bank PLC (HNB)"} — {bankDetails?.bankAddress || "Galle Branch"}</strong> or correspondent branch).
                        </li>
                        <li>
                          Deposit <strong>${bankTransferSession.amountUsd.toLocaleString()} USD</strong> using the exact Beneficiary Name, Account Number, and Bank/Branch codes shown above.
                        </li>
                        <li>
                          Take a clear photo or scan of your stamped <strong>Payment Slip</strong> and upload it below before the <strong>4-day timer</strong> expires.
                        </li>
                      </ol>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-600">
                      {isWu ? (
                        <>
                          {westernUnionDetails?.instructions ||
                            "Send funds in USD via Western Union, then enter your MTCN reference and upload your receipt photo or PDF before the 45-minute timer expires."}{" "}
                          Amount: <strong>${bankTransferSession.amountUsd.toLocaleString()} USD</strong>. Admin will verify your MTCN &amp; receipt to unlock access.
                        </>
                      ) : (
                        <>
                          Complete your bank transfer for <strong>${bankTransferSession.amountUsd.toLocaleString()} USD</strong> and upload your <strong>Bank Payslip / Digital Payslip</strong> before the 45-minute timer expires. After uploading, Admin will review your payslip and approve to unlock task assignment.
                        </>
                      )}
                    </p>
                  )}

                  {expired ? (
                    attemptsRemaining > 0 ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950 space-y-2">
                        <div className="font-bold">
                          The {isDeposit ? "4-day" : "45-minute"} {isDeposit ? "deposit" : "transfer"} upload window expired (Attempt {failedUsed} of {maxManualAttempts} failed).
                        </div>
                        <div className="text-[11px]">
                          You have <strong>{attemptsRemaining}</strong> attempt{attemptsRemaining === 1 ? "" : "s"} remaining.
                        </div>
                        <button
                          type="button"
                          disabled={processingGateway}
                          onClick={() =>
                            void handleStartManualTransfer(
                              bankTransferSession.provider,
                              bankTransferSession.orderRef
                            )
                          }
                          className="rounded-full bg-[#1D4ED8] px-4 py-1.5 text-[11px] font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
                        >
                          {processingGateway
                            ? "Starting..."
                            : `Try Again — Start Attempt ${failedUsed + 1} of ${maxManualAttempts} →`}
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900 space-y-2">
                        <div className="font-bold">
                          Time expired — all {maxManualAttempts} attempts have failed.
                        </div>
                        <div className="text-[11px] text-red-800">
                          You cannot start another automatic retry for this method. Please contact{" "}
                          <strong>Via Codos</strong> directly for assistance:
                        </div>
                        <a
                          href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Payment Support — ${bankTransferSession.orderRef}`)}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white border border-red-300 px-3.5 py-1.5 text-[11px] font-bold text-[#0A192F] hover:bg-red-100"
                        >
                          Contact Via Codos: {supportEmail}
                        </a>
                      </div>
                    )
                  ) : (
                    <>
                      {isWu && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-1">
                            Western Union MTCN / Receipt Reference *
                          </label>
                          <input
                            type="text"
                            value={transferRefInput}
                            onChange={(e) => setTransferRefInput(e.target.value)}
                            placeholder="e.g. MTCN 123-456-7890"
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 mb-1">
                          {isWu
                            ? "Upload Western Union Receipt (PDF, PNG, JPG, WEBP) *"
                            : isDeposit
                              ? "Upload Bank Deposit Payment Slip (PDF, PNG, JPG, WEBP) *"
                              : "Upload Bank Payslip / Digital Payslip (PDF, PNG, JPG, WEBP) *"}
                        </label>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                          onChange={(e) => setBankSlipFile(e.target.files?.[0] || null)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs file:mr-3 file:rounded-full file:border-0 file:bg-[#0A192F] file:px-3 file:py-1 file:text-[11px] file:font-bold file:text-white"
                        />
                        {bankSlipFile && (
                          <div className="text-[10px] text-emerald-700 font-semibold mt-1">
                            Selected: {bankSlipFile.name} ({Math.round(bankSlipFile.size / 1024)} KB)
                          </div>
                        )}
                      </div>
                      {!isWu && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-700 mb-1">
                            {isDeposit
                              ? "Deposit Slip / Branch Receipt Reference (Optional)"
                              : "Bank Transfer Reference (Optional)"}
                          </label>
                          <input
                            type="text"
                            value={transferRefInput}
                            onChange={(e) => setTransferRefInput(e.target.value)}
                            placeholder={isDeposit ? "e.g. DEP-123456" : "e.g. TXN-987654"}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 mb-1">
                          {isWu
                            ? "Sender Full Name / Country (Optional)"
                            : isDeposit
                              ? "Deposited Bank / Branch Name (Optional)"
                              : "Sender Bank Name (Optional)"}
                        </label>
                        <input
                          type="text"
                          value={senderBank}
                          onChange={(e) => setSenderBank(e.target.value)}
                          placeholder={
                            isWu
                              ? "e.g. John Doe — United Kingdom"
                              : isDeposit
                                ? "e.g. HNB Galle Branch"
                                : "e.g. HSBC / BOC / Wise"
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {bankSuccessMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 space-y-1">
                <div className="font-bold">✓ Receipt Submitted — Waiting for Admin Approval</div>
                <div>{bankSuccessMsg}</div>
              </div>
            )}

            {paymentError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 font-medium">
                {paymentError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              {bankTransferSession && !bankSuccessMsg && (
                <button
                  type="button"
                  onClick={() => {
                    setBankTransferSession(null);
                    setPaymentError(null);
                  }}
                  className="mr-auto rounded-full border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ← Change Method
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPaymentModal(null);
                  setBankTransferSession(null);
                  setBankSlipFile(null);
                  setTransferRefInput("");
                  setBankSuccessMsg(null);
                  setPaymentError(null);
                }}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                {bankSuccessMsg ? "Done" : "Cancel"}
              </button>
              {!bankSuccessMsg && (
                bankTransferSession ? (
                  <button
                    type="button"
                    disabled={processingGateway || bankCountdownSec <= 0}
                    onClick={() => void handleBankSlipUpload()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {processingGateway
                      ? "Uploading Slip..."
                      : isWuSession
                        ? "Upload Receipt & Submit for Approval →"
                        : isDepositSession
                          ? "Upload Payment Slip & Submit for Approval →"
                          : "Upload Payslip & Submit for Approval →"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={processingGateway || selectedManualExhausted}
                    onClick={() => void handleGatewayCheckout()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    {processingGateway
                      ? "Processing..."
                      : selectedManualExhausted
                        ? "3/3 Attempts Used — Contact Via Codos"
                        : selectedGateway === "BANK_TRANSFER"
                          ? "Proceed with Bank Transfer →"
                          : selectedGateway === "WESTERN_UNION"
                            ? "Proceed with Western Union →"
                            : selectedGateway === "BANK_DEPOSIT"
                              ? "Proceed with Bank Deposit →"
                              : "Continue with PayHere →"}
                  </button>
                )
              )}
            </div>
          </div>
        </div>
        );
      })()}
    </div>
  );
}


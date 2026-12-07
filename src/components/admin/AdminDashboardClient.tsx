"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Layers,
  Menu,
  Scale,
  Users,
  Briefcase,
  History,
  LogOut,
  ExternalLink,
  Film,
  Video,
  Building2,
  UserCheck,
  CreditCard,
  UserCog,
} from "lucide-react";
import { ViaCodosLogo } from "@/components/ViaCodosLogo";
import { ManagementPortalClient } from "@/components/ManagementPortalClient";
import { AdminMeetingRecordingsPanel } from "./AdminMeetingRecordingsPanel";
import { PortalNotificationsPanel } from "@/components/PortalNotificationsPanel";
import { MeetingTimeWithAllTimezones } from "@/components/TimezoneSchedulingTools";
import { getExternalMeetingPlatformLabel } from "@/lib/timezone";
import { getLiveMeetingPlatformLabel } from "@/lib/interview-policy";
import {
  AdminPagesBuilderPanel,
  AdminCatalogEditorPanel,
  AdminMenusMediaPanel,
  AdminTeamTab,
} from "./AdminCmsPanels";
import { AdminLegalPanel } from "./AdminLegalPanel";
import { AdminClientManagementPanel } from "./AdminClientManagementPanel";
import { AdminEmployeeManagementPanel } from "./AdminEmployeeManagementPanel";
import {
  AdminTalentPipelinePanel,
  AdminCareersScreeningPanel,
} from "./AdminTalentPipelinePanel";
import { AdminAgentInterviewsPanel } from "./AdminAgentInterviewsPanel";
import {
  AdminBillingPlansPanel,
  CompleteThreeWayMeetingModal,
} from "./AdminBillingPlansPanel";

type AdminTab =
  | "OVERVIEW"
  | "PAGES"
  | "CATALOG"
  | "MENUS_MEDIA"
  | "TEAM"
  | "LEGAL"
  | "PIPELINE"
  | "AGENT_INTERVIEWS"
  | "PAYMENTS"
  | "CLIENTS"
  | "EMPLOYEES"
  | "MANAGEMENT"
  | "MEETING_RECORDINGS"
  | "CAREERS"
  | "AUDIT";

const VALID_TABS: AdminTab[] = [
  "OVERVIEW",
  "PAGES",
  "CATALOG",
  "MENUS_MEDIA",
  "TEAM",
  "LEGAL",
  "PIPELINE",
  "AGENT_INTERVIEWS",
  "PAYMENTS",
  "CLIENTS",
  "EMPLOYEES",
  "MANAGEMENT",
  "MEETING_RECORDINGS",
  "CAREERS",
  "AUDIT",
];

export function AdminDashboardClient({
  adminEmail,
  adminRole,
  initialTab,
}: {
  adminEmail: string;
  adminRole: string;
  initialTab?: string;
}) {
  const router = useRouter();
  const normalizedInitial = String(initialTab || "").toUpperCase() as AdminTab;
  const [tab, setTab] = useState<AdminTab>(
    VALID_TABS.includes(normalizedInitial) ? normalizedInitial : "OVERVIEW"
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [contentData, setContentData] = useState<any>({
    pages: [],
    categories: [],
    menus: [],
    settings: [],
    services: [],
    industries: [],
    caseStudies: [],
    insights: [],
    saasProducts: [],
    media: [],
    teamMembers: [],
  });
  const [legalData, setLegalData] = useState<any>({
    types: [],
    documents: [],
    signatureRequests: [],
  });
  const [talentData, setTalentData] = useState<any>({
    profiles: [],
    domains: [],
    metrics: {},
  });
  const [pipelineData, setPipelineData] = useState<any>({
    clients: [],
    requests: [],
    inquiries: [],
    billingPlans: [],
    projectUnits: [],
  });
  const [engineersData, setEngineersData] = useState<any>({ engineers: [] });
  const [careersData, setCareersData] = useState<any>({
    domains: [],
    postings: [],
    applications: [],
    sampleProfiles: [],
  });
  const [auditData, setAuditData] = useState<any>({ auditLogs: [], emails: [] });
  const [managementMeetings, setManagementMeetings] = useState<any[]>([]);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [overviewData, setOverviewData] = useState<{
    stats: {
      servicesCount: number;
      saasCount: number;
      talentMetrics: {
        totalPublished: number;
        realCount: number;
        sampleCount: number;
        realRatioPct: number;
      };
      pendingScreeningCount: number;
      clientsCount: number;
      legalDocsCount: number;
      signedAgreementsCount: number;
      auditCount: number;
    };
    recentAuditLogs: any[];
  }>({
    stats: {
      servicesCount: 0,
      saasCount: 0,
      talentMetrics: { totalPublished: 0, realCount: 0, sampleCount: 0, realRatioPct: 0 },
      pendingScreeningCount: 0,
      clientsCount: 0,
      legalDocsCount: 0,
      signedAgreementsCount: 0,
      auditCount: 0,
    },
    recentAuditLogs: [],
  });
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpAuthUri: string } | null>(null);
  const [mfaCodeInput, setMfaCodeInput] = useState("");
  const [mgmtDoneModal, setMgmtDoneModal] = useState<{
    meetingId: string;
    pipelineRequestId?: string;
    title: string;
  } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4500);
  };

  const loadedSlicesRef = useRef<Set<string>>(new Set());

  const loadTabData = async (activeTab: AdminTab, options?: { force?: boolean }) => {
    const TAB_SLICES: Record<AdminTab, string[]> = {
      OVERVIEW: ["overview", "mfa", "management"],
      PAGES: ["content"],
      CATALOG: ["content"],
      MENUS_MEDIA: ["content"],
      TEAM: ["content"],
      LEGAL: ["legal", "pipeline", "engineers"],
      PIPELINE: ["pipeline", "engineers", "talent"],
      AGENT_INTERVIEWS: ["pipeline", "engineers"],
      PAYMENTS: ["pipeline"],
      CLIENTS: ["pipeline"],
      EMPLOYEES: ["engineers"],
      MANAGEMENT: ["management"],
      MEETING_RECORDINGS: [],
      CAREERS: ["careers", "overview"],
      AUDIT: ["audit"],
    };
    const required = TAB_SLICES[activeTab] || ["overview"];
    if (options?.force) {
      loadedSlicesRef.current.clear();
    }
    const toFetch = Array.from(
      new Set(
        options?.force
          ? [...required, "overview"]
          : required.filter((s) => !loadedSlicesRef.current.has(s))
      )
    );
    if (toFetch.length === 0) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    const errors: string[] = [];
    const fetchSlice = async <T,>(url: string, fallback: T): Promise<T> => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/admin/login");
          return fallback;
        }
        if (res.status === 403) {
          return fallback;
        }
        if (!res.ok) {
          errors.push(`${url} (${res.status})`);
          return fallback;
        }
        return (await res.json()) as T;
      } catch (err) {
        errors.push(`${url} (${err instanceof Error ? err.message : "network error"})`);
        return fallback;
      }
    };

    try {
      await Promise.all(
        toFetch.map(async (slice) => {
          if (slice === "overview") {
            const ov = await fetchSlice<any>("/api/admin/overview", null);
            if (ov?.stats) setOverviewData(ov);
            loadedSlicesRef.current.add("overview");
          } else if (slice === "mfa") {
            const mfa = await fetchSlice<any>("/api/admin/auth/mfa", { mfaEnabled: false });
            setMfaEnabled(Boolean(mfa?.mfaEnabled));
            loadedSlicesRef.current.add("mfa");
          } else if (slice === "content") {
            const c = await fetchSlice<any>("/api/admin/content", {
              pages: [],
              categories: [],
              menus: [],
              settings: [],
              services: [],
              industries: [],
              caseStudies: [],
              insights: [],
              saasProducts: [],
              media: [],
              teamMembers: [],
            });
            setContentData(c);
            loadedSlicesRef.current.add("content");
          } else if (slice === "legal") {
            const l = await fetchSlice<any>("/api/admin/legal", {
              types: [],
              documents: [],
              signatureRequests: [],
            });
            setLegalData(l);
            loadedSlicesRef.current.add("legal");
          } else if (slice === "talent") {
            const t = await fetchSlice<any>("/api/admin/talent", {
              profiles: [],
              domains: [],
              metrics: {},
            });
            setTalentData(t);
            loadedSlicesRef.current.add("talent");
          } else if (slice === "pipeline") {
            const p = await fetchSlice<any>("/api/admin/pipeline", {
              clients: [],
              requests: [],
              inquiries: [],
              billingPlans: [],
              projectUnits: [],
            });
            setPipelineData(p);
            loadedSlicesRef.current.add("pipeline");
          } else if (slice === "engineers") {
            const e = await fetchSlice<any>("/api/admin/engineers", { engineers: [] });
            setEngineersData(e);
            loadedSlicesRef.current.add("engineers");
          } else if (slice === "careers") {
            const cr = await fetchSlice<any>("/api/admin/careers", {
              domains: [],
              postings: [],
              applications: [],
              sampleProfiles: [],
            });
            setCareersData(cr);
            loadedSlicesRef.current.add("careers");
          } else if (slice === "audit") {
            const au = await fetchSlice<any>("/api/admin/audit", {
              auditLogs: [],
              emails: [],
            });
            setAuditData(au);
            loadedSlicesRef.current.add("audit");
          } else if (slice === "management") {
            const mg = await fetchSlice<any>("/api/management", { meetings: [] });
            setManagementMeetings(mg.meetings || []);
            loadedSlicesRef.current.add("management");
          }
        })
      );

      if (errors.length > 0) {
        setLoadError(`Backend API connection issue: ${errors.join(" · ")}`);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load admin dashboard.");
    } finally {
      setLoading(false);
    }
  };

  const loadAll = async () => loadTabData(tab, { force: true });

  useEffect(() => {
    void loadTabData(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const handleLogout = async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: any }> = [
    { id: "OVERVIEW", label: "Overview", icon: LayoutDashboard },
    { id: "PAGES", label: "Pages & Categories", icon: FileText },
    { id: "CATALOG", label: "Services, SaaS & Content", icon: Layers },
    { id: "MENUS_MEDIA", label: "Menus, Hero & Media", icon: Menu },
    { id: "TEAM", label: "Meet Our Team", icon: UserCog },
    { id: "LEGAL", label: "Legal & E-Sign", icon: Scale },
    { id: "PIPELINE", label: "Client Pipeline & Talent", icon: Users },
    { id: "AGENT_INTERVIEWS", label: "Agent Interviews", icon: Video },
    { id: "PAYMENTS", label: "Payments & Billing", icon: CreditCard },
    { id: "CLIENTS", label: "Client Management", icon: Building2 },
    { id: "EMPLOYEES", label: "Employee Management", icon: UserCheck },
    { id: "MANAGEMENT", label: "Management Portal", icon: Video },
    { id: "MEETING_RECORDINGS", label: "Meeting Recordings", icon: Film },
    { id: "CAREERS", label: "Careers & Screening", icon: Briefcase },
    { id: "AUDIT", label: "Audit Log & Emails", icon: History },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top Admin Bar */}
      <header className="sticky top-0 z-40 bg-[#0A192F] text-white border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/">
              <ViaCodosLogo dark size={32} />
            </Link>
            <span className="hidden sm:inline-block rounded-full bg-white/10 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
              Admin CMS &amp; Operations
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <PortalNotificationsPanel scope="admin" variant="dark" />
            <span className="hidden md:inline text-slate-300">
              {adminEmail} ({adminRole})
            </span>
            <button
              type="button"
              onClick={() => setTab("MANAGEMENT")}
              className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-bold text-white hover:bg-sky-600 transition"
            >
              <Video className="h-3.5 w-3.5" />
              Management Portal
            </button>
            <Link
              href="/"
              target="_blank"
              className="inline-flex items-center gap-1 rounded-full border border-white/20 px-3 py-1.5 hover:bg-white/10"
            >
              View Live Site <ExternalLink className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 hover:bg-white/20"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-[#0A192F] text-white px-5 py-3 text-xs font-semibold shadow-2xl border border-sky-400/30">
          ✓ {toast}
        </div>
      )}

      {loadError && (
        <div className="mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 font-medium flex flex-wrap items-center justify-between gap-2">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="rounded-full bg-red-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-red-800"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 py-8 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sidebar Tabs */}
        <aside className="lg:col-span-3 space-y-1.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`w-full flex items-center gap-2.5 rounded-xl px-4 py-3 text-xs font-semibold transition text-left ${
                tab === id
                  ? "bg-[#0A192F] text-white shadow-md"
                  : "bg-white border border-slate-200 text-slate-700 hover:border-[#0A192F]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="flex-1">{label}</span>
              {id === "MANAGEMENT" && managementMeetings.length > 0 && (
                <span className="rounded-full bg-[#1D4ED8] text-white px-2 py-0.5 text-[10px] font-bold">
                  {managementMeetings.length}
                </span>
              )}
              {id === "PAYMENTS" &&
                ((pipelineData.billingPlans || []).filter(
                  (p: any) => !p.priceConfigured || p.paymentGateLocked
                ).length +
                  (pipelineData.paymentTransactions || []).filter(
                    (tx: any) => tx.status === "PENDING_APPROVAL"
                  ).length) > 0 && (
                  <span className="rounded-full bg-amber-500 text-white px-2 py-0.5 text-[10px] font-bold">
                    {(pipelineData.billingPlans || []).filter(
                      (p: any) => !p.priceConfigured || p.paymentGateLocked
                    ).length +
                      (pipelineData.paymentTransactions || []).filter(
                        (tx: any) => tx.status === "PENDING_APPROVAL"
                      ).length}
                  </span>
                )}
            </button>
          ))}
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
              Loading Admin CMS Workspace...
            </div>
          ) : (
            <>
              {tab === "OVERVIEW" && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      { label: "Services", val: overviewData.stats.servicesCount },
                      { label: "SaaS Products", val: overviewData.stats.saasCount },
                      {
                        label: "Talent Bench",
                        val: `${overviewData.stats.talentMetrics.totalPublished} (${overviewData.stats.talentMetrics.realRatioPct}% Real)`,
                      },
                      {
                        label: "Pending Screening",
                        val: overviewData.stats.pendingScreeningCount,
                      },
                      { label: "Legal Docs & Templates", val: overviewData.stats.legalDocsCount },
                      {
                        label: "Signed Agreements",
                        val: overviewData.stats.signedAgreementsCount,
                      },
                      { label: "Client Accounts", val: overviewData.stats.clientsCount },
                      { label: "Audit Events", val: overviewData.stats.auditCount },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                      >
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          {stat.label}
                        </div>
                        <div className="font-heading text-2xl font-extrabold text-[#0A192F] mt-1">
                          {stat.val}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Scheduled Third-Party & Via Codos Management Meetings */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
                          Client &amp; Third-Party Management Meetings ({managementMeetings.length})
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Join any client-scheduled third-party video link (Zoom, Google Meet, Microsoft Teams) or built-in Via Codos Management room directly from the Admin Panel.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab("MANAGEMENT")}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
                      >
                        <Video className="h-3.5 w-3.5" />
                        Open Full Management Hub →
                      </button>
                    </div>

                    {managementMeetings.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No client or employer meetings scheduled yet.
                      </p>
                    ) : (
                      <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                        {managementMeetings.slice(0, 12).map((m: any) => {
                          const urlTarget = m.externalMeetingUrl || m.roomUrl;
                          const extLabel =
                            m.meetingPlatform && m.meetingPlatform !== "VIACODOS"
                              ? getLiveMeetingPlatformLabel(m.meetingPlatform, urlTarget)
                              : getExternalMeetingPlatformLabel(urlTarget);
                          const isExternal = Boolean(extLabel) || /^https?:\/\//i.test(String(urlTarget || ""));
                          return (
                            <div
                              key={m.id}
                              className={`rounded-xl border p-4 flex flex-wrap items-start justify-between gap-3 text-xs ${
                                isExternal
                                  ? "border-amber-300 bg-amber-50/45"
                                  : "border-slate-200 bg-[#F8FAFC]"
                              }`}
                            >
                              <div className="space-y-1.5 flex-1 min-w-[240px]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded text-[10px]">
                                    {m.roomCode}
                                  </span>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                      isExternal
                                        ? "bg-amber-100 text-amber-800"
                                        : "bg-sky-100 text-[#1D4ED8]"
                                    }`}
                                  >
                                    {isExternal ? `${extLabel || "Third-Party"}` : "Via Codos Room"}
                                  </span>
                                  <span className="text-slate-600 font-medium">
                                    With: <strong>{m.counterpartyLabel}</strong>
                                  </span>
                                  {m.createdBy && (
                                    <span className="text-slate-400 text-[10px]">
                                      · Host: {m.createdBy}
                                    </span>
                                  )}
                                </div>
                                <div className="font-bold text-[#0A0F1A] text-sm">{m.title}</div>
                                {isExternal && (
                                  <div className="text-[11px] font-mono text-[#1D4ED8] break-all">
                                    Link: {m.roomUrl}
                                  </div>
                                )}
                                {(m.externalMeetingId || m.externalMeetingPassword) && (
                                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                                    {m.externalMeetingId && (
                                      <span>
                                        <strong>Meeting ID:</strong>{" "}
                                        <code className="font-mono">{m.externalMeetingId}</code>
                                      </span>
                                    )}
                                    {m.externalMeetingPassword && (
                                      <span>
                                        <strong>Password:</strong>{" "}
                                        <code className="font-mono">{m.externalMeetingPassword}</code>
                                      </span>
                                    )}
                                  </div>
                                )}
                                <MeetingTimeWithAllTimezones
                                  scheduledSlot={m.scheduledSlot}
                                  timezone={m.timezone}
                                />
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <a
                                  href={m.roomUrl}
                                  target={isExternal ? "_blank" : undefined}
                                  rel={isExternal ? "noopener noreferrer" : undefined}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                                >
                                  {isExternal ? `Join ${extLabel || "Meeting"}` : "Join Meeting Room"}
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                                {m.source === "THREE_WAY_PIPELINE" &&
                                  (m.status === "COMPLETED" ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1.5 text-[11px] font-bold text-emerald-800">
                                      Done Meeting ✓
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setMgmtDoneModal({
                                          meetingId: m.id,
                                          pipelineRequestId: m.pipelineRequestId || undefined,
                                          title: m.title,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition"
                                    >
                                      Done Meeting ✓
                                    </button>
                                  ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Admin Account MFA (TOTP 2FA) */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
                          Admin Multi-Factor Authentication (TOTP MFA)
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Protect your administrator account with a 6-digit authenticator app (Google / Microsoft Authenticator). Secret keys are encrypted at rest with AES-256-GCM.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase ${
                          mfaEnabled
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {mfaEnabled ? "MFA Enabled" : "MFA Not Enabled"}
                      </span>
                    </div>

                    {!mfaEnabled && !mfaSetup && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await fetch("/api/admin/auth/mfa", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ action: "SETUP" }),
                          });
                          const data = await res.json();
                          if (res.ok) {
                            setMfaSetup(data);
                          } else {
                            notify(data.error || "Failed to initialize MFA");
                          }
                        }}
                        className="rounded-full bg-[#0A192F] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                      >
                        Set Up Authenticator MFA
                      </button>
                    )}

                    {!mfaEnabled && mfaSetup && (
                      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3 text-xs">
                        <div>
                          Add this setup key to your Authenticator app:{" "}
                          <code className="font-mono font-bold text-[#0A192F] bg-white px-2 py-0.5 rounded border border-slate-200">
                            {mfaSetup.secret}
                          </code>
                        </div>
                        <div className="text-[11px] text-slate-500 break-all">
                          URI: <code>{mfaSetup.otpAuthUri}</code>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            inputMode="numeric"
                            maxLength={6}
                            placeholder="Enter 6-digit code"
                            value={mfaCodeInput}
                            onChange={(e) => setMfaCodeInput(e.target.value.replace(/\D/g, ""))}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono tracking-widest w-40"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch("/api/admin/auth/mfa", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: "ENABLE", totpCode: mfaCodeInput }),
                              });
                              const data = await res.json();
                              if (res.ok) {
                                setMfaEnabled(true);
                                setMfaSetup(null);
                                setMfaCodeInput("");
                                notify("TOTP MFA enabled for your admin account.");
                              } else {
                                notify(data.error || "Invalid code");
                              }
                            }}
                            className="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Verify &amp; Enable MFA
                          </button>
                        </div>
                      </div>
                    )}

                    {mfaEnabled && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="6-digit code"
                          value={mfaCodeInput}
                          onChange={(e) => setMfaCodeInput(e.target.value.replace(/\D/g, ""))}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tracking-widest w-36"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await fetch("/api/admin/auth/mfa", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "DISABLE", totpCode: mfaCodeInput }),
                            });
                            const data = await res.json();
                            if (res.ok) {
                              setMfaEnabled(false);
                              setMfaCodeInput("");
                              notify("MFA disabled.");
                            } else {
                              notify(data.error || "Invalid code");
                            }
                          }}
                          className="rounded-full border border-red-200 bg-red-50 px-4 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          Disable MFA
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6">
                    <h2 className="font-heading text-lg font-bold text-[#0A0F1A] mb-3">
                      Recent Audit Activity
                    </h2>
                    <div className="divide-y divide-slate-100">
                      {(overviewData.recentAuditLogs?.length
                        ? overviewData.recentAuditLogs
                        : auditData.auditLogs || []
                      )
                        .slice(0, 8)
                        .map((log: any) => (
                        <div key={log.id} className="py-2.5 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-mono text-[10px] font-bold bg-slate-100 px-2 py-0.5 rounded mr-2">
                              {log.action}
                            </span>
                            <span className="text-slate-700">{log.summary}</span>
                          </div>
                          <span className="text-slate-400 shrink-0 ml-3">{log.actorEmail}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === "PAGES" && (
                <AdminPagesBuilderPanel
                  pages={contentData.pages}
                  categories={contentData.categories}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "CATALOG" && (
                <AdminCatalogEditorPanel
                  services={contentData.services}
                  industries={contentData.industries}
                  caseStudies={contentData.caseStudies}
                  insights={contentData.insights}
                  saasProducts={contentData.saasProducts}
                  teamMembers={contentData.teamMembers || []}
                  settings={contentData.settings || []}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "MENUS_MEDIA" && (
                <AdminMenusMediaPanel
                  menus={contentData.menus}
                  settings={contentData.settings}
                  media={contentData.media}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "TEAM" && (
                <AdminTeamTab
                  teamMembers={contentData.teamMembers || []}
                  settings={contentData.settings || []}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "LEGAL" && (
                <AdminLegalPanel
                  types={legalData.types}
                  documents={legalData.documents}
                  signatureRequests={legalData.signatureRequests}
                  clients={pipelineData.clients || []}
                  engineers={engineersData.engineers || []}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "PIPELINE" && (
                <AdminTalentPipelinePanel
                  clients={pipelineData.clients}
                  requests={pipelineData.requests}
                  inquiries={pipelineData.inquiries}
                  billingPlans={pipelineData.billingPlans || []}
                  projectUnits={pipelineData.projectUnits || []}
                  engineers={engineersData.engineers || []}
                  talentData={talentData}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "AGENT_INTERVIEWS" && (
                <AdminAgentInterviewsPanel
                  requests={pipelineData.requests || []}
                  engineers={engineersData.engineers || []}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "PAYMENTS" && (
                <AdminBillingPlansPanel
                  billingPlans={pipelineData.billingPlans || []}
                  projectUnits={pipelineData.projectUnits || []}
                  paymentTransactions={pipelineData.paymentTransactions || []}
                  onReload={loadAll}
                  notify={notify}
                  showExtras
                />
              )}

              {tab === "CLIENTS" && (
                <AdminClientManagementPanel
                  clients={pipelineData.clients}
                  requests={pipelineData.requests}
                  inquiries={pipelineData.inquiries}
                  billingPlans={pipelineData.billingPlans || []}
                  projectUnits={pipelineData.projectUnits || []}
                  invoices={pipelineData.invoices || []}
                  paymentTransactions={pipelineData.paymentTransactions || []}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "EMPLOYEES" && (
                <AdminEmployeeManagementPanel
                  engineers={engineersData.engineers || []}
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "CAREERS" && (
                <AdminCareersScreeningPanel
                  careersData={careersData}
                  talentMetrics={
                    talentData.metrics?.totalPublished !== undefined
                      ? talentData.metrics
                      : overviewData.stats.talentMetrics
                  }
                  onReload={loadAll}
                  notify={notify}
                />
              )}

              {tab === "MANAGEMENT" && <ManagementPortalClient embedded />}

              {tab === "MEETING_RECORDINGS" && (
                <AdminMeetingRecordingsPanel notify={notify} />
              )}

              {tab === "AUDIT" && (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
                    <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
                      Audit Log — Who Changed What ({auditData.auditLogs?.length || 0})
                    </h3>
                    <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                      {(auditData.auditLogs || []).map((log: any) => (
                        <div key={log.id} className="py-3 text-xs space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-mono text-[10px] font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded mr-2">
                                {log.action}
                              </span>
                              <span className="font-semibold text-[#1D4ED8] mr-2">
                                {log.entityType}
                              </span>
                              <span className="font-bold text-[#0A0F1A]">{log.entityLabel}</span>
                            </div>
                            <span className="text-slate-400">
                              {new Date(log.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-slate-600">
                            {log.summary} — <strong>Actor:</strong> {log.actorEmail} ({log.actorRole})
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
                    <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
                      Email Outbox &amp; Signed Agreement Dispatch Log ({auditData.emails?.length || 0})
                    </h3>
                    <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                      {(auditData.emails || []).map((em: any) => (
                        <div key={em.id} className="py-3 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <strong>{em.subject}</strong>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold">
                              {em.status}
                            </span>
                          </div>
                          <div className="text-slate-600">
                            To: {em.toEmail} {em.ccEmail ? `| CC: ${em.ccEmail}` : ""}
                            {em.attachmentPath ? ` | Attachment: ${em.attachmentPath}` : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {mgmtDoneModal && (
        <CompleteThreeWayMeetingModal
          title={mgmtDoneModal.title}
          onClose={() => setMgmtDoneModal(null)}
          onSubmit={async ({ planType, totalDurationCycles, fullPriceUsd, nextDueDate }) => {
            const res = await fetch("/api/management", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "COMPLETE_THREE_WAY_MEETING",
                meetingId: mgmtDoneModal.meetingId,
                pipelineRequestId: mgmtDoneModal.pipelineRequestId,
                planType,
                totalDurationCycles,
                fullPriceUsd,
                nextDueDate,
              }),
            });
            if (res.ok) {
              notify(
                fullPriceUsd
                  ? `Done Meeting ✓ & ${planType.replace("_", "-")} price ($${fullPriceUsd.toLocaleString()}) added to Payments & Billing.`
                  : "Marked Done Meeting ✓ — Set plan & price in Payments & Billing."
              );
              setMgmtDoneModal(null);
              await loadAll();
            } else {
              const err = await res.json().catch(() => ({}));
              notify(err.error || "Failed to complete meeting.");
            }
          }}
        />
      )}
    </div>
  );
}


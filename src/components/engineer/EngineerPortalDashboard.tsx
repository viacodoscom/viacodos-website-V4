"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileSignature,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Video,
} from "lucide-react";

const PortalManagementConnectPanel = dynamic(
  () =>
    import("@/components/PortalManagementConnectPanel").then(
      (m) => m.PortalManagementConnectPanel
    ),
  {
    loading: () => (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        Loading Management Connect...
      </div>
    ),
  }
);
import { canEngineerAttendInterview, getLiveMeetingPlatformLabel } from "@/lib/interview-policy";
import { MeetingTimeWithAllTimezones } from "@/components/TimezoneSchedulingTools";
import { getExternalMeetingPlatformLabel } from "@/lib/timezone";
import { useE2eePortalChannel } from "@/lib/use-e2ee-chat";
import type { DecryptedTextResult } from "@/lib/e2ee-client";

interface TaskItem {
  id: string;
  talentId: string;
  pipelineRequestId: string | null;
  clientId: string | null;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  dueDate: string | null;
  progressNotes: string | null;
  assignedBy: string;
  createdAt: string;
  updatedAt: string;
}

interface InterviewItem {
  id: string;
  token: string;
  interviewMode?: "AI" | "LIVE" | "AGENT";
  meetingCode?: string | null;
  meetingUrl?: string | null;
  meetingPlatform?: string | null;
  externalMeetingUrl?: string | null;
  externalMeetingId?: string | null;
  externalMeetingPassword?: string | null;
  meetingAgenda?: string | null;
  scheduledSlot: string;
  timezone: string;
  status: string;
  questionCount?: number;
  questions: string[];
  transcript: Array<{
    question: string;
    answer: string;
    timestamp: string;
    aiEvaluation?: string;
  }>;
  aiSummary?: string | null;
  overallScore?: number | null;
}

interface EngagementItem {
  id: string;
  stage: string;
  requestNotes: string | null;
  client: {
    id: string;
    name: string;
    companyName: string;
    companyCountry: string | null;
    verificationStatus: string;
  };
  interviews: InterviewItem[];
  meetings: Array<{
    id: string;
    scheduledSlot: string;
    timezone: string;
    meetingLink: string | null;
    notes: string | null;
    status: string;
  }>;
}

interface MessageItem {
  id: string;
  pipelineRequestId: string;
  senderRole: string;
  senderName: string;
  body: string;
  createdAt: string;
}

interface EmploymentContractItem {
  id: string;
  token: string;
  documentTitle: string;
  status: string;
  createdAt: string;
  signedAt: string | null;
  pdfUrl: string | null;
}

interface WorkspacePayload {
  engineer: {
    id: string;
    profileCode: string;
    email: string;
    name: string;
    roleTitle: string;
    domainName: string;
    availability: string;
    placementStatus: string;
    skills: string[];
  };
  employmentContracts?: EmploymentContractItem[];
  engagements: EngagementItem[];
  tasks: TaskItem[];
  messages: MessageItem[];
}

type PortalTab = "tasks" | "interviews" | "messages" | "meetings" | "management";

export function EngineerPortalDashboard() {
  const router = useRouter();
  const e2ee = useE2eePortalChannel("engineer");
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [decryptedClientMsgs, setDecryptedClientMsgs] = useState<
    Record<string, DecryptedTextResult>
  >({});
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<PortalTab>(() => {
    if (typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search).get("tab");
      if (qs === "tasks" || qs === "interviews" || qs === "messages" || qs === "meetings" || qs === "management") {
        return qs;
      }
    }
    return "tasks";
  });
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Tasks state
  const [taskFilter, setTaskFilter] = useState<string>("ALL");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDesc, setNewTaskDesc] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState("MEDIUM");
  const [creatingTask, setCreatingTask] = useState(false);

  // Inline AI Interview answering state
  const [expandedInterviewId, setExpandedInterviewId] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, Record<string, string>>>({});
  const [savingInterviewId, setSavingInterviewId] = useState<string | null>(null);

  // Direct client messaging state
  const [selectedPipeId, setSelectedPipeId] = useState<string>("");
  const [chatText, setChatText] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch("/api/engineer/workspace", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/engineer/login");
        return;
      }
      const json = (await res.json()) as WorkspacePayload;
      if (res.ok) {
        setData(json);
        setSelectedPipeId((prev) => prev || json.engagements[0]?.id || "");
        // Seed initial interview answer drafts from saved transcripts once
        setAnswerDrafts((prev) => {
          const next = { ...prev };
          for (const eng of json.engagements) {
            for (const iv of eng.interviews) {
              if (!next[iv.id]) {
                const map: Record<string, string> = {};
                iv.questions.forEach((_q, idx) => {
                  const saved = iv.transcript[idx]?.answer;
                  map[String(idx)] = saved && saved !== "(Pending answer)" ? saved : "";
                });
                next[iv.id] = map;
              }
            }
          }
          return next;
        });
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadWorkspace();
    const timer = setInterval(() => void loadWorkspace(), 30000);
    return () => clearInterval(timer);
  }, [loadWorkspace]);

  const handleLogout = async () => {
    await fetch("/api/engineer/auth/logout", { method: "POST" });
    router.push("/engineer/login");
    router.refresh();
  };

  const handleUpdateTask = async (taskId: string, status: string) => {
    const res = await fetch("/api/engineer/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        taskId,
        status,
        progressNotes: noteDrafts[taskId],
      }),
    });
    if (res.ok) {
      setBannerMsg("Task status & notes updated.");
      setTimeout(() => setBannerMsg(null), 3500);
      await loadWorkspace();
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setCreatingTask(true);
    try {
      const activeEng = data?.engagements[0];
      const res = await fetch("/api/engineer/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTaskTitle.trim(),
          description: newTaskDesc.trim() || null,
          priority: newTaskPriority,
          pipelineRequestId: activeEng?.id || null,
          clientId: activeEng?.client.id || null,
        }),
      });
      if (res.ok) {
        setNewTaskTitle("");
        setNewTaskDesc("");
        setBannerMsg("Task added to your board.");
        setTimeout(() => setBannerMsg(null), 3500);
        await loadWorkspace();
      }
    } finally {
      setCreatingTask(false);
    }
  };

  const handleSaveInterviewAnswers = async (interviewId: string, submitFinal: boolean) => {
    setSavingInterviewId(interviewId);
    try {
      const res = await fetch(`/api/engineer/interviews/${interviewId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answers: answerDrafts[interviewId] || {},
          submitFinal,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        setBannerMsg(
          submitFinal
            ? "AI Interview answers finalized and shared with your hiring client."
            : "Draft answers saved cleanly."
        );
        setTimeout(() => setBannerMsg(null), 4000);
        await loadWorkspace();
      } else {
        alert(json.error || "Failed to save answers.");
      }
    } finally {
      setSavingInterviewId(null);
    }
  };

  const activeMessages = data ? data.messages.filter((m) => m.pipelineRequestId === selectedPipeId) : [];
  const activeEngagement = data?.engagements.find((e) => e.id === selectedPipeId);
  const e2eeClientReady = activeEngagement
    ? e2ee.getRecipientsForTarget(`client:${activeEngagement.client.id}`).length > 0
    : false;

  const { decryptMessages: decryptEngMessages } = e2ee;

  useEffect(() => {
    let cancelled = false;
    const msgs = data ? data.messages.filter((m) => m.pipelineRequestId === selectedPipeId) : [];
    if (!selectedPipeId || msgs.length === 0) {
      setDecryptedClientMsgs({});
      return;
    }
    void decryptEngMessages(msgs, `pipe:${selectedPipeId}`).then((map) => {
      if (!cancelled) setDecryptedClientMsgs(map);
    });
    return () => {
      cancelled = true;
    };
  }, [data, decryptEngMessages, selectedPipeId]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPipeId || !chatText.trim()) return;
    setSendingMsg(true);
    try {
      const targetKey = activeEngagement ? `client:${activeEngagement.client.id}` : "";
      const { body: payloadBody } = targetKey
        ? await e2ee.encryptOutgoing(chatText.trim(), targetKey, `pipe:${selectedPipeId}`)
        : { body: chatText.trim() };
      const res = await fetch("/api/engineer/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pipelineRequestId: selectedPipeId,
          body: payloadBody,
        }),
      });
      if (res.ok) {
        setChatText("");
        await loadWorkspace();
      }
    } finally {
      setSendingMsg(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-500">
        Loading your Engineer Workspace...
      </div>
    );
  }

  const statusRank: Record<string, number> = {
    IN_PROGRESS: 0,
    SCHEDULED: 1,
    COMPLETED: 2,
  };
  const allInterviews = data.engagements
    .flatMap((eng) => eng.interviews.map((iv) => ({ ...iv, engagement: eng })))
    .sort((a, b) => {
      const rankDiff = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
      if (rankDiff !== 0) return rankDiff;
      return new Date(b.scheduledSlot).getTime() - new Date(a.scheduledSlot).getTime();
    });

  const pendingClientRequests = data.engagements.filter(
    (eng) =>
      ["REQUESTED", "APPROVED"].includes(eng.stage) &&
      !eng.interviews.some((iv) => iv.status === "SCHEDULED" || iv.status === "IN_PROGRESS")
  );
  const allMeetings: Array<EngagementItem["meetings"][number] & { engagement: EngagementItem }> = [];
  const upcomingInterviews = allInterviews.filter((iv) =>
    canEngineerAttendInterview({ status: iv.status, interviewMode: iv.interviewMode || "AI" })
  );
  const liveInterviewMeetings = allInterviews.filter((iv) => iv.interviewMode === "LIVE");
  const filteredTasks = data.tasks.filter(
    (t) => taskFilter === "ALL" || t.status === taskFilter
  );

  return (
    <div className="bg-[#F8FAFC] min-h-screen py-8">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Top Engineer Identity & Status Header */}
        <div className="rounded-2xl bg-[#0A192F] text-white p-6 sm:p-8 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-sky-400/20 px-2.5 py-0.5 text-xs font-bold text-sky-300">
                {data.engineer.profileCode}
              </span>
              <span className="text-xs text-slate-300">{data.engineer.domainName}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <UserCheck className="h-3 w-3" /> {data.engineer.availability.replace("_", " ")}
              </span>
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold">
              Engineer Workspace — {data.engineer.roleTitle}
            </h1>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {data.engineer.skills.slice(0, 8).map((s, idx) => (
                <span
                  key={`${s}-${idx}`}
                  className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-medium text-slate-200"
                >
                  {s}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("management")}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-sky-600 transition"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Connect with Management
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {bannerMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
            {bannerMsg}
          </div>
        )}

        {/* Released Employment Agreements (Post-3-Way Meeting Signing) */}
        {(data.employmentContracts?.length || 0) > 0 && (
          <div className="rounded-2xl border border-[#1D4ED8]/30 bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-[#1D4ED8]" />
                <h2 className="font-heading text-sm font-bold text-[#0A0F1A]">
                  Employment Agreements Released by Management
                </h2>
              </div>
              <span className="text-[11px] text-slate-500">
                Sign your Employment Agreement after your 3-way client meeting to unlock client payment &amp; onboarding.
              </span>
            </div>
            <div className="space-y-2">
              {data.employmentContracts?.map((ec) => (
                <div
                  key={ec.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                    ec.status === "SIGNED"
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-amber-300 bg-amber-50/70"
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#0A0F1A]">{ec.documentTitle}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          ec.status === "SIGNED"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-200 text-amber-900"
                        }`}
                      >
                        {ec.status === "SIGNED" ? "SIGNED ✓" : "ACTION REQUIRED — SIGN NOW"}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Released {new Date(ec.createdAt).toLocaleDateString()}
                      {ec.signedAt ? ` · Signed ${new Date(ec.signedAt).toLocaleString()}` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ec.status !== "SIGNED" ? (
                      <Link
                        href={`/sign/${ec.token}`}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                      >
                        <FileSignature className="h-3.5 w-3.5" />
                        Review &amp; Sign Agreement →
                      </Link>
                    ) : (
                      <>
                        <Link
                          href={`/sign/${ec.token}`}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-[#0A192F]"
                        >
                          <ExternalLink className="h-3 w-3" /> View Agreement
                        </Link>
                        {ec.pdfUrl && (
                          <a
                            href={ec.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-800"
                          >
                            <Download className="h-3 w-3" /> Signed PDF
                          </a>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Scheduled & Active Live Meetings / AI Interviews Notification Banner */}
        {upcomingInterviews.length > 0 && (
          <div className="rounded-2xl border-2 border-[#1D4ED8]/30 bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Video className="h-4 w-4 text-[#1D4ED8]" />
                <h2 className="font-heading text-sm font-bold text-[#0A0F1A]">
                  Scheduled Live Meetings &amp; Client Interviews ({upcomingInterviews.length})
                </h2>
              </div>
              <span className="text-[11px] text-slate-500">
                Join directly at the scheduled slot or whenever the hiring client starts the meeting.
              </span>
            </div>
            <div className="space-y-2.5">
              {upcomingInterviews.map((iv) => {
                const isExternalLive = Boolean(
                  iv.interviewMode === "LIVE" && iv.externalMeetingUrl
                );
                const platformLabel = isExternalLive
                  ? getLiveMeetingPlatformLabel(iv.meetingPlatform, iv.externalMeetingUrl)
                  : null;
                return (
                  <div
                    key={iv.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/50 px-4 py-3.5 text-sm"
                  >
                    <div className="space-y-1.5 flex-1 min-w-[240px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#0A192F] px-2.5 py-0.5 text-[11px] font-bold uppercase text-sky-200">
                          {iv.interviewMode === "LIVE"
                            ? platformLabel
                              ? platformLabel.toUpperCase()
                              : "LIVE MEETING ROOM"
                            : "AI INTERVIEW (1-MIN VOICE & VIDEO)"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                            iv.status === "IN_PROGRESS"
                              ? "bg-rose-100 text-rose-700"
                              : "bg-sky-100 text-[#1D4ED8]"
                          }`}
                        >
                          {iv.status === "IN_PROGRESS" ? "LIVE NOW" : iv.status}
                        </span>
                        <strong className="text-[#0A0F1A]">
                          {iv.engagement.client.companyName}
                        </strong>
                      </div>
                      <MeetingTimeWithAllTimezones
                        scheduledSlot={iv.scheduledSlot}
                        timezone={iv.timezone}
                      />
                      {isExternalLive && iv.externalMeetingUrl && (
                        <div className="rounded-lg border border-sky-200 bg-white/90 px-3.5 py-2.5 text-xs text-slate-700 space-y-1">
                          <div>
                            <strong>Platform:</strong> {platformLabel}
                          </div>
                          <div className="break-all">
                            <strong>Meeting Link:</strong>{" "}
                            <a
                              href={iv.externalMeetingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#1D4ED8] font-semibold underline"
                            >
                              {iv.externalMeetingUrl}
                            </a>
                          </div>
                          {iv.externalMeetingId && (
                            <div>
                              <strong>Meeting ID:</strong>{" "}
                              <code className="font-mono bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                                {iv.externalMeetingId}
                              </code>
                            </div>
                          )}
                          {iv.externalMeetingPassword && (
                            <div>
                              <strong>Password / Passcode:</strong>{" "}
                              <code className="font-mono bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded">
                                {iv.externalMeetingPassword}
                              </code>
                            </div>
                          )}
                        </div>
                      )}
                      {iv.meetingAgenda && (
                        <div className="text-xs text-slate-600">
                          <strong>Agenda:</strong> {iv.meetingAgenda}
                        </div>
                      )}
                    </div>
                    {isExternalLive && iv.externalMeetingUrl ? (
                      <a
                        href={iv.externalMeetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition shrink-0"
                      >
                        <Video className="h-4 w-4" />
                        Join {platformLabel}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <a
                        href={
                          iv.interviewMode === "LIVE" && iv.meetingUrl
                            ? iv.meetingUrl.replace(/^\/meeting\//, "/engineer/meeting/")
                            : `/interview/${iv.token}`
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition shrink-0"
                      >
                        <Video className="h-4 w-4" />
                        {iv.interviewMode === "LIVE"
                          ? "Open Meeting Room →"
                          : "Attend AI Interview Room →"}
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick Metric Navigation Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            {
              id: "tasks" as const,
              label: "Assigned Tasks",
              count: data.tasks.length,
              sub: `${data.tasks.filter((t) => t.status !== "DONE").length} open`,
              icon: ClipboardList,
            },
            {
              id: "interviews" as const,
              label: "AI & Live Interviews",
              count: allInterviews.length + pendingClientRequests.length,
              sub: `${
                allInterviews.filter((i) => i.status !== "COMPLETED").length +
                pendingClientRequests.length
              } pending/live`,
              icon: Video,
            },
            {
              id: "messages" as const,
              label: "Client Communication",
              count: data.messages.length,
              sub: `${data.engagements.length} active client(s)`,
              icon: MessageSquare,
            },
            {
              id: "meetings" as const,
              label: "Client Meetings & Calls",
              count: allMeetings.length + liveInterviewMeetings.length,
              sub: "Live Interviews + 3-Way calls",
              icon: Calendar,
            },
            {
              id: "management" as const,
              label: "Via Codos Management",
              count: "Chat",
              sub: "Direct managers & meetings",
              icon: ShieldCheck,
            },
          ].map((card) => {
            const Icon = card.icon;
            const active = activeTab === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setActiveTab(card.id)}
                className={`text-left rounded-2xl border p-4 transition ${
                  active
                    ? "border-[#0A192F] bg-[#0A192F] text-white shadow-md"
                    : "border-slate-200 bg-white text-[#0A0F1A] hover:border-[#0A192F]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold ${active ? "text-sky-300" : "text-slate-500"}`}>
                    {card.label}
                  </span>
                  <Icon className={`h-4 w-4 ${active ? "text-sky-300" : "text-[#1D4ED8]"}`} />
                </div>
                <div className="font-heading text-2xl font-extrabold mt-1">{card.count}</div>
                <div className={`text-[11px] mt-0.5 ${active ? "text-slate-300" : "text-slate-500"}`}>
                  {card.sub}
                </div>
              </button>
            );
          })}
        </div>

        {/* ==================================================================
            TAB 1: TASKS BOARD
           ================================================================== */}
        {activeTab === "tasks" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
                  My Engineering Tasks &amp; Deliverables
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {["ALL", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTaskFilter(st)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition ${
                        taskFilter === st
                          ? "bg-[#0A192F] text-white border-[#0A192F]"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-400"
                      }`}
                    >
                      {st.replace("_", " ")}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTasks.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  No tasks match this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredTasks.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                t.priority === "HIGH"
                                  ? "bg-rose-100 text-rose-700"
                                  : t.priority === "MEDIUM"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {t.priority} PRIORITY
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Assigned by: <strong>{t.assignedBy}</strong>
                            </span>
                            {t.dueDate && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <Clock className="h-3 w-3" /> Due {t.dueDate}
                              </span>
                            )}
                          </div>
                          <h3 className="font-heading text-base font-bold text-[#0A0F1A] mt-1">
                            {t.title}
                          </h3>
                        </div>

                        <select
                          value={t.status}
                          onChange={(e) => void handleUpdateTask(t.id, e.target.value)}
                          className="rounded-full border border-slate-300 bg-[#F8FAFC] px-3 py-1 text-xs font-bold text-[#0A192F]"
                        >
                          <option value="TODO">TODO</option>
                          <option value="IN_PROGRESS">IN PROGRESS</option>
                          <option value="IN_REVIEW">IN REVIEW</option>
                          <option value="DONE">DONE</option>
                        </select>
                      </div>

                      {t.description && (
                        <p className="text-xs text-slate-600 leading-relaxed">{t.description}</p>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={noteDrafts[t.id] ?? t.progressNotes ?? ""}
                          onChange={(e) =>
                            setNoteDrafts({ ...noteDrafts, [t.id]: e.target.value })
                          }
                          placeholder="Add progress update or PR/deliverable note..."
                          className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-[#0A192F] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleUpdateTask(t.id, t.status)}
                          className="rounded-xl bg-[#0A192F] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3A8A]"
                        >
                          Save Note
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Add Personal Subtask Sidebar */}
            <div className="lg:col-span-4">
              <form
                onSubmit={handleCreateTask}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[#0A192F]">
                  <Plus className="h-4 w-4 text-[#1D4ED8]" />
                  Add Personal Milestone Task
                </div>
                <input
                  type="text"
                  required
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Task title..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
                />
                <textarea
                  rows={3}
                  value={newTaskDesc}
                  onChange={(e) => setNewTaskDesc(e.target.value)}
                  placeholder="Optional technical notes..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
                />
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="HIGH">High Priority</option>
                  <option value="MEDIUM">Medium Priority</option>
                  <option value="LOW">Low Priority</option>
                </select>
                <button
                  type="submit"
                  disabled={creatingTask}
                  className="w-full rounded-full bg-[#0A192F] py-2.5 text-xs font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  {creatingTask ? "Adding..." : "Add Task to Board"}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ==================================================================
            TAB 2: LIVE INTERVIEWS & ANSWER AI QUESTIONS
           ================================================================== */}
        {activeTab === "interviews" && (
          <div className="space-y-4">
            <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
              Scheduled Live Interviews &amp; AI Questionnaires
            </h2>

            {pendingClientRequests.length > 0 && (
              <div className="space-y-2.5">
                {pendingClientRequests.map((reqEng) => (
                  <div
                    key={reqEng.id}
                    className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                          New Client Interview Request · {reqEng.stage}
                        </span>
                        <span className="text-xs font-bold text-[#0A192F]">
                          {reqEng.client.companyName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">
                        {reqEng.stage === "REQUESTED"
                          ? "This client requested your profile and is awaiting Admin dossier release before picking your interview slot."
                          : "Admin approved this client engagement. The client can schedule your AI / Live interview slot anytime — it will appear right below as soon as scheduled."}
                      </p>
                      {reqEng.requestNotes && (
                        <p className="text-[11px] text-slate-600">
                          Notes: {reqEng.requestNotes}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {allInterviews.length === 0 && pendingClientRequests.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No AI or live interviews have been scheduled yet.
              </div>
            ) : (
              allInterviews.map((iv) => {
                const isExpanded = expandedInterviewId === iv.id;
                const drafts = answerDrafts[iv.id] || {};
                return (
                  <div
                    key={iv.id}
                    className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                              iv.status === "COMPLETED"
                                ? "bg-emerald-100 text-emerald-800"
                                : iv.status === "IN_PROGRESS"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-sky-100 text-[#1D4ED8]"
                            }`}
                          >
                            {iv.status}
                          </span>
                          <span className="rounded-full bg-[#0A192F] px-3 py-1 text-xs font-bold uppercase text-sky-200">
                            {iv.interviewMode === "LIVE"
                              ? iv.externalMeetingUrl
                                ? getLiveMeetingPlatformLabel(
                                    iv.meetingPlatform,
                                    iv.externalMeetingUrl
                                  ).toUpperCase()
                                : "LIVE INTERVIEW MEETING"
                              : iv.interviewMode === "AGENT"
                                ? "VIA CODOS AGENT INTERVIEW"
                                : "AI INTERVIEW (1-MIN VOICE & VIDEO)"}
                          </span>
                          <span className="text-base font-bold text-[#0A192F]">
                            {iv.engagement.client.companyName}
                          </span>
                          {iv.status === "COMPLETED" && (
                            <span className="text-sm text-slate-500">
                              · {iv.questions.length} Question(s)
                            </span>
                          )}
                        </div>
                        <MeetingTimeWithAllTimezones
                          scheduledSlot={iv.scheduledSlot}
                          timezone={iv.timezone}
                        />
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        {iv.interviewMode === "AGENT" ? (
                          iv.status === "COMPLETED" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-5 py-2.5 text-sm font-bold text-emerald-800">
                              <CheckCircle2 className="h-4 w-4" />
                              Via Codos Agent Interview Completed
                            </span>
                          ) : iv.externalMeetingUrl ? (
                            <a
                              href={iv.externalMeetingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition"
                            >
                              <Video className="h-4 w-4" />
                              Join Agent Interview (
                              {getLiveMeetingPlatformLabel(
                                iv.meetingPlatform,
                                iv.externalMeetingUrl
                              )}
                              )
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : iv.meetingUrl ? (
                            <a
                              href={iv.meetingUrl.replace(/^\/meeting\//, "/engineer/meeting/")}
                              className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition"
                            >
                              <Video className="h-4 w-4" />
                              Open Agent Meeting Room
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-5 py-2.5 text-sm font-bold text-indigo-900">
                              <CheckCircle2 className="h-4 w-4 text-indigo-700" />
                              Via Codos Agent Interview — Awaiting Admin Meeting Link
                            </span>
                          )
                        ) : !canEngineerAttendInterview({
                          status: iv.status,
                          interviewMode: iv.interviewMode || "AI",
                        }) ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-5 py-2.5 text-sm font-bold text-emerald-800">
                            <CheckCircle2 className="h-4 w-4" />
                            {iv.status === "COMPLETED"
                              ? "Interview Done — Re-Attendance Locked"
                              : "Already Attended — Single Attempt Used"}
                          </span>
                        ) : iv.interviewMode === "LIVE" && iv.externalMeetingUrl ? (
                          <a
                            href={iv.externalMeetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition"
                          >
                            <Video className="h-4 w-4" />
                            Join{" "}
                            {getLiveMeetingPlatformLabel(
                              iv.meetingPlatform,
                              iv.externalMeetingUrl
                            )}
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : iv.interviewMode === "LIVE" && iv.meetingUrl ? (
                          <a
                            href={iv.meetingUrl.replace(/^\/meeting\//, "/engineer/meeting/")}
                            className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition"
                          >
                            <Video className="h-4 w-4" />
                            Open Meeting Room
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <a
                            href={`/interview/${iv.token}`}
                            className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-6 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition"
                          >
                            <Video className="h-4 w-4" />
                            Attend AI Interview Room
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    {iv.aiSummary && (
                      <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                        <span>{iv.aiSummary.replace(/\s*\(Score:\s*\d+\/100\)/gi, "")}</span>
                      </div>
                    )}

                    {(iv.interviewMode === "LIVE" || iv.interviewMode === "AGENT") &&
                      iv.externalMeetingUrl && (
                      <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-5 py-4 text-sm text-slate-700 space-y-2">
                        <div>
                          <strong>Platform:</strong>{" "}
                          {getLiveMeetingPlatformLabel(iv.meetingPlatform, iv.externalMeetingUrl)}
                        </div>
                        <div className="break-all">
                          <strong>Meeting Link:</strong>{" "}
                          <a
                            href={iv.externalMeetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1D4ED8] font-semibold underline"
                          >
                            {iv.externalMeetingUrl}
                          </a>
                        </div>
                        {iv.externalMeetingId && (
                          <div>
                            <strong>Meeting ID:</strong>{" "}
                            <code className="font-mono text-sm bg-white border border-slate-200 px-2 py-0.5 rounded">
                              {iv.externalMeetingId}
                            </code>
                          </div>
                        )}
                        {iv.externalMeetingPassword && (
                          <div>
                            <strong>Password / Passcode:</strong>{" "}
                            <code className="font-mono text-sm bg-white border border-slate-200 px-2 py-0.5 rounded">
                              {iv.externalMeetingPassword}
                            </code>
                          </div>
                        )}
                      </div>
                    )}

                    {iv.status !== "COMPLETED" && (
                      <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-5 py-3.5 text-sm text-slate-600 space-y-1.5">
                        {iv.meetingAgenda && (
                          <div>
                            <strong>Agenda:</strong> {iv.meetingAgenda}
                          </div>
                        )}
                        <div>
                          {iv.interviewMode === "AGENT"
                            ? iv.externalMeetingUrl
                              ? `This is a Via Codos Agent Interview with Via Codos Admin via ${getLiveMeetingPlatformLabel(
                                  iv.meetingPlatform,
                                  iv.externalMeetingUrl
                                )}. Use the Meeting Link, Meeting ID, and Password above at the scheduled time to join.`
                              : "This is a Via Codos Agent Interview. Via Codos Admin will send the Meeting Link, Meeting ID, and Password here shortly."
                            : iv.interviewMode === "LIVE"
                              ? iv.externalMeetingUrl
                                ? `This is a Scheduled Live Client Interview via ${getLiveMeetingPlatformLabel(
                                    iv.meetingPlatform,
                                    iv.externalMeetingUrl
                                  )}. Use the Meeting Link, ID, and Password above at the scheduled time.`
                                : "This is a Live Interview conducted in real time. Click Open Meeting Room at the scheduled time (or when live)."
                              : "Turn ON both your Camera and Voice (Microphone) before clicking Start Interview. Each question gives 1 minute to answer using voice while your video is recorded."}
                        </div>
                      </div>
                    )}

                    {/* Completed Transcript Review Only (after Hiring Client finishes the interview) */}
                    {iv.status === "COMPLETED" && iv.transcript.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedInterviewId(isExpanded ? null : iv.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F] px-3.5 py-1.5 text-[11px] font-semibold text-[#0A192F] hover:bg-slate-50 transition"
                        >
                          <Bot className="h-3.5 w-3.5" />
                          {isExpanded ? "Hide Completed Q&A Transcript" : "View Completed Q&A Transcript"}
                        </button>
                        {isExpanded && (
                          <div className="space-y-2 pt-2">
                            {iv.transcript.map((item, qIdx) => (
                              <div
                                key={qIdx}
                                className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs space-y-1"
                              >
                                <div className="font-bold text-[#0A192F]">
                                  Q{qIdx + 1}: {item.question}
                                </div>
                                <div className="text-slate-700">{item.answer}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ==================================================================
            TAB 3: CLIENT COMMUNICATION THREAD
           ================================================================== */}
        {activeTab === "messages" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-2.5">
              <h2 className="font-heading text-sm font-bold text-[#0A0F1A]">
                Client Engagements
              </h2>
              {data.engagements.map((eng) => {
                const selected = eng.id === selectedPipeId;
                return (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => setSelectedPipeId(eng.id)}
                    className={`w-full text-left rounded-2xl border p-4 transition ${
                      selected
                        ? "border-[#0A192F] bg-[#0A192F] text-white"
                        : "border-slate-200 bg-white text-[#0A0F1A] hover:border-[#0A192F]"
                    }`}
                  >
                    <div className="font-bold text-sm">{eng.client.companyName}</div>
                    <div className={`text-xs mt-0.5 ${selected ? "text-sky-300" : "text-slate-500"}`}>
                      Contact: {eng.client.name} · Stage: {eng.stage}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-[#F8FAFC]">
                <div>
                  <div className="font-heading text-sm font-bold text-[#0A192F]">
                    Direct Client Thread
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {e2eeClientReady
                      ? `End-to-End Encrypted · Key ${e2ee.safetyCode}`
                      : `Share deliverables & updates (Key ${e2ee.safetyCode})`}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    e2eeClientReady
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Lock className="h-3 w-3" /> {e2eeClientReady ? "E2EE Verified" : "Synced Live"}
                </span>
              </div>

              <div className="p-6 space-y-3 max-h-[380px] overflow-y-auto flex-1">
                {activeMessages.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-8">
                    No messages yet in this client channel. Start the conversation below.
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isMe = msg.senderRole === "engineer";
                    const dec = decryptedClientMsgs[msg.id];
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                      >
                        <div className="text-[10px] text-slate-400 mb-1 flex items-center gap-1.5">
                          <span>
                            {msg.senderName} · {new Date(msg.createdAt).toLocaleString()}
                          </span>
                          {dec?.isEncrypted && <Lock className="h-2.5 w-2.5 text-emerald-600" />}
                        </div>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                            isMe
                              ? "bg-[#0A192F] text-white"
                              : "bg-slate-100 text-[#0A0F1A] border border-slate-200"
                          }`}
                        >
                          {dec ? dec.text : msg.body}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="border-t border-slate-200 p-4 flex gap-2 bg-[#F8FAFC]"
              >
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Write a message to your hiring client..."
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !chatText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A192F] px-5 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingMsg ? "Sending..." : "Send"}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ==================================================================
            TAB 4: SCHEDULED LIVE CLIENT INTERVIEWS & 3-WAY MANAGEMENT MEETINGS
           ================================================================== */}
        {activeTab === "meetings" && (
          <div className="space-y-5">
            {liveInterviewMeetings.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
                  Scheduled Live Client Interviews ({liveInterviewMeetings.length})
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {liveInterviewMeetings.map((iv) => (
                    <div
                      key={iv.id}
                      className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-bold text-[#0A192F]">
                          {iv.engagement.client.companyName}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            iv.status === "COMPLETED"
                              ? "bg-emerald-100 text-emerald-800"
                              : iv.status === "IN_PROGRESS"
                                ? "bg-rose-100 text-rose-700"
                                : "bg-sky-100 text-[#1D4ED8]"
                          }`}
                        >
                          {iv.status}
                        </span>
                      </div>
                      <MeetingTimeWithAllTimezones
                        scheduledSlot={iv.scheduledSlot}
                        timezone={iv.timezone}
                      />
                      {iv.externalMeetingUrl && (
                        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-sm text-slate-700 space-y-1.5">
                          <div>
                            <strong>Platform:</strong>{" "}
                            {getLiveMeetingPlatformLabel(iv.meetingPlatform, iv.externalMeetingUrl)}
                          </div>
                          <div className="break-all">
                            <strong>Link:</strong>{" "}
                            <a
                              href={iv.externalMeetingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#1D4ED8] font-semibold underline"
                            >
                              {iv.externalMeetingUrl}
                            </a>
                          </div>
                          {iv.externalMeetingId && (
                            <div>
                              <strong>Meeting ID:</strong>{" "}
                              <code className="font-mono text-sm bg-white border border-slate-200 px-2 py-0.5 rounded">
                                {iv.externalMeetingId}
                              </code>
                            </div>
                          )}
                          {iv.externalMeetingPassword && (
                            <div>
                              <strong>Password:</strong>{" "}
                              <code className="font-mono text-sm bg-white border border-slate-200 px-2 py-0.5 rounded">
                                {iv.externalMeetingPassword}
                              </code>
                            </div>
                          )}
                        </div>
                      )}
                      {iv.meetingAgenda && (
                        <div className="rounded-lg bg-[#F8FAFC] border border-slate-200 p-3.5 text-sm text-slate-600">
                          <strong>Agenda:</strong> {iv.meetingAgenda}
                        </div>
                      )}
                      {iv.externalMeetingUrl ? (
                        <a
                          href={iv.externalMeetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition"
                        >
                          <Video className="h-4 w-4" />
                          Join{" "}
                          {getLiveMeetingPlatformLabel(iv.meetingPlatform, iv.externalMeetingUrl)}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      ) : iv.meetingUrl ? (
                        <a
                          href={iv.meetingUrl.replace(/^\/meeting\//, "/engineer/meeting/")}
                          className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0A192F] transition"
                        >
                          <Video className="h-4 w-4" />
                          Open Meeting Room →
                        </a>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {liveInterviewMeetings.length === 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No scheduled client live interviews yet. Scheduled Step 3 client interviews will appear here with platform join links and credentials.
              </div>
            )}
          </div>
        )}

        {/* ==================================================================
            TAB 5: CONNECT WITH VIA CODOS MANAGEMENT (TEXT CHAT & MEETINGS)
           ================================================================== */}
        {activeTab === "management" && (
          <PortalManagementConnectPanel
            apiEndpoint="/api/engineer/management"
            viewerRole="engineer"
            portalLabel="Employer Portal"
          />
        )}
      </div>
    </div>
  );
}


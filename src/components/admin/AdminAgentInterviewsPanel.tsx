"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Search,
  Send,
  UserCheck,
  Video,
} from "lucide-react";
import {
  MeetingTimeWithAllTimezones,
  TimezoneSlotPicker,
} from "@/components/TimezoneSchedulingTools";
import {
  getLiveMeetingPlatformLabel,
  LIVE_MEETING_PLATFORMS,
  normalizeLiveMeetingPlatform,
  type LiveMeetingPlatform,
} from "@/lib/interview-policy";
import {
  detectLocalTimezone,
  getLocalSlotInputValue,
  isValidIanaTimezone,
} from "@/lib/timezone";

function safeParseArray<T>(raw: string | null | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

interface AgentInterviewCardItem {
  request: any;
  interview: any;
  engineerAccount: any | null;
  questions: string[];
  hasEngineerSchedule: boolean;
  isCompleted: boolean;
  recordingUrl: string;
}

export function AdminAgentInterviewsPanel({
  requests = [],
  engineers = [],
  onReload,
  notify,
}: {
  requests: any[];
  engineers?: any[];
  onReload: () => void;
  notify: (msg: string) => void;
}) {
  const [filterMode, setFilterMode] = useState<
    "ALL" | "NEEDS_SCHEDULE" | "SCHEDULED_FOR_ENGINEER" | "COMPLETED"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Modal: Send Schedule & Meeting Link / ID / Password to Engineer
  const [scheduleModal, setScheduleModal] = useState<{
    requestId: string;
    interviewId: string;
    label: string;
    engineerName: string;
    slot: string;
    timezone: string;
    meetingPlatform: LiveMeetingPlatform;
    externalMeetingUrl: string;
    externalMeetingId: string;
    externalMeetingPassword: string;
    engineerNotes: string;
  } | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Modal: Done Meeting & Paste Recording Link to Send to Client
  const [doneModal, setDoneModal] = useState<{
    requestId: string;
    interviewId: string;
    label: string;
    recordingUrl: string;
    notes: string;
  } | null>(null);
  const [savingDone, setSavingDone] = useState(false);

  const items = useMemo<AgentInterviewCardItem[]>(() => {
    const engByTalentId = new Map<string, any>();
    for (const eng of engineers) {
      if (eng?.talentId) engByTalentId.set(eng.talentId, eng);
    }

    const list: AgentInterviewCardItem[] = [];
    for (const r of requests) {
      if (r.stage === "REJECTED" || r.stage === "RELEASED") continue;
      const agentInterviews = (r.interviews || []).filter(
        (iv: any) => iv.interviewMode === "AGENT"
      );
      for (const iv of agentInterviews) {
        const questions = safeParseArray<string>(iv.questionsJson, [])
          .map((q) => String(q || "").trim())
          .filter(Boolean);
        const recordingUrl = String(iv.recordingUrl || iv.driveFileUrl || "").trim();
        list.push({
          request: r,
          interview: iv,
          engineerAccount: engByTalentId.get(r.talentId) || null,
          questions,
          hasEngineerSchedule: Boolean(iv.externalMeetingUrl),
          isCompleted: iv.status === "COMPLETED",
          recordingUrl,
        });
      }
    }

    list.sort((a, b) => {
      if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
      if (a.hasEngineerSchedule !== b.hasEngineerSchedule) {
        return a.hasEngineerSchedule ? 1 : -1;
      }
      return (
        new Date(b.interview.updatedAt || b.interview.createdAt).getTime() -
        new Date(a.interview.updatedAt || a.interview.createdAt).getTime()
      );
    });
    return list;
  }, [requests, engineers]);

  const counts = useMemo(() => {
    let needsSchedule = 0;
    let scheduledForEng = 0;
    let completed = 0;
    for (const it of items) {
      if (it.isCompleted) completed += 1;
      else if (it.hasEngineerSchedule) scheduledForEng += 1;
      else needsSchedule += 1;
    }
    return { total: items.length, needsSchedule, scheduledForEng, completed };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (filterMode === "NEEDS_SCHEDULE" && (it.isCompleted || it.hasEngineerSchedule)) {
        return false;
      }
      if (
        filterMode === "SCHEDULED_FOR_ENGINEER" &&
        (it.isCompleted || !it.hasEngineerSchedule)
      ) {
        return false;
      }
      if (filterMode === "COMPLETED" && !it.isCompleted) {
        return false;
      }
      if (!q) return true;
      const r = it.request;
      const hay = `${r.client?.companyName || ""} ${r.client?.name || ""} ${r.talent?.profileCode || ""} ${r.talent?.roleTitle || ""} ${it.engineerAccount?.name || ""} ${it.engineerAccount?.email || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, filterMode, searchQuery]);

  const openScheduleModal = (item: AgentInterviewCardItem) => {
    const { request: r, interview: iv, engineerAccount } = item;
    const tz = isValidIanaTimezone(iv.timezone) ? iv.timezone : detectLocalTimezone();
    const parsedDate = new Date(iv.scheduledSlot);
    const slotStr = !Number.isNaN(parsedDate.getTime())
      ? getLocalSlotInputValue(parsedDate, tz)
      : getLocalSlotInputValue(new Date(Date.now() + 30 * 60_000), tz);

    setScheduleModal({
      requestId: r.id,
      interviewId: iv.id,
      label: `${r.client?.companyName || "Client"} / ${r.talent?.profileCode || "Engineer"}`,
      engineerName:
        engineerAccount?.name ||
        r.submittedCv?.applicantName ||
        r.talent?.displayName ||
        r.talent?.profileCode ||
        "Assigned Engineer",
      slot: slotStr,
      timezone: tz,
      meetingPlatform: iv.meetingPlatform
        ? normalizeLiveMeetingPlatform(iv.meetingPlatform)
        : "ZOOM",
      externalMeetingUrl: iv.externalMeetingUrl || "",
      externalMeetingId: iv.externalMeetingId || "",
      externalMeetingPassword: iv.externalMeetingPassword || "",
      engineerNotes: iv.aiSummary || "",
    });
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleModal || savingSchedule) return;
    setSavingSchedule(true);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SCHEDULE_AGENT_INTERVIEW",
          requestId: scheduleModal.requestId,
          interviewId: scheduleModal.interviewId,
          scheduledSlot: scheduleModal.slot,
          timezone: scheduleModal.timezone,
          meetingPlatform: scheduleModal.meetingPlatform,
          externalMeetingUrl: scheduleModal.externalMeetingUrl.trim(),
          externalMeetingId: scheduleModal.externalMeetingId.trim(),
          externalMeetingPassword: scheduleModal.externalMeetingPassword.trim(),
          engineerNotes: scheduleModal.engineerNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(
          `Schedule, meeting link, ID & password sent to ${scheduleModal.engineerName} (${scheduleModal.label}).`
        );
        setScheduleModal(null);
        onReload();
      } else {
        notify(data.error || "Failed to send schedule to engineer.");
      }
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSaveDone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doneModal || !doneModal.recordingUrl.trim() || savingDone) return;
    setSavingDone(true);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "COMPLETE_AGENT_INTERVIEW",
          requestId: doneModal.requestId,
          interviewId: doneModal.interviewId,
          recordingUrl: doneModal.recordingUrl.trim(),
          notes: doneModal.notes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(
          `Agent Interview marked Done & recording link sent to client (${doneModal.label}). Next step unlocked!`
        );
        setDoneModal(null);
        onReload();
      } else {
        notify(data.error || "Failed to complete Agent Interview.");
      }
    } finally {
      setSavingDone(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-[#0A192F] to-[#1E3A8A] p-6 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
              Via Codos Agent Interview Desk
            </div>
            <h2 className="font-heading text-xl font-extrabold">
              Agent Interviews — Client Schedules, Engineer Join Credentials &amp; Recording Delivery
            </h2>
            <p className="text-xs text-slate-200 leading-relaxed">
              Review client-requested dates, times &amp; optional questions, dispatch the Meeting Link, Meeting ID, and Password to the relevant engineer so they can join, and once completed click{" "}
              <strong>Done &amp; Send Recording Link</strong> to unlock the next stage for the client.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2.5 text-center shrink-0">
            <div className="rounded-xl bg-white/10 px-3.5 py-2 border border-white/15">
              <div className="text-lg font-extrabold">{counts.needsSchedule}</div>
              <div className="text-[10px] text-amber-200 uppercase font-bold">Needs Link</div>
            </div>
            <div className="rounded-xl bg-white/10 px-3.5 py-2 border border-white/15">
              <div className="text-lg font-extrabold">{counts.scheduledForEng}</div>
              <div className="text-[10px] text-sky-200 uppercase font-bold">Sent to Eng</div>
            </div>
            <div className="rounded-xl bg-white/10 px-3.5 py-2 border border-white/15">
              <div className="text-lg font-extrabold">{counts.completed}</div>
              <div className="text-[10px] text-emerald-200 uppercase font-bold">Done</div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "ALL", label: `All (${counts.total})` },
            { id: "NEEDS_SCHEDULE", label: `Needs Engineer Schedule (${counts.needsSchedule})` },
            {
              id: "SCHEDULED_FOR_ENGINEER",
              label: `Scheduled w/ Engineer (${counts.scheduledForEng})`,
            },
            { id: "COMPLETED", label: `Done & Recording Sent (${counts.completed})` },
          ].map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setFilterMode(tabItem.id as typeof filterMode)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                filterMode === tabItem.id
                  ? "bg-[#0A192F] text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0A192F]"
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[240px] flex-1 sm:flex-initial">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search client, VC-IT code, role..."
            className="w-full rounded-full border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
      </div>

      {/* Agent Interview Queue */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2 text-xs text-slate-500">
          <Video className="h-8 w-8 text-slate-300 mx-auto" />
          <div className="font-bold text-sm text-[#0A0F1A]">
            No Agent Interview Requests Match This View
          </div>
          <p>
            When a client schedules a Via Codos Agent Interview from their portal, it appears here immediately with their preferred date, time, and optional questions.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const {
              request: r,
              interview: iv,
              engineerAccount,
              questions,
              hasEngineerSchedule,
              isCompleted,
              recordingUrl,
            } = item;
            const extLabel = iv.externalMeetingUrl
              ? getLiveMeetingPlatformLabel(iv.meetingPlatform, iv.externalMeetingUrl)
              : null;

            return (
              <div
                key={iv.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold bg-[#0A192F] text-white px-2.5 py-0.5 rounded">
                        {r.talent?.profileCode}
                      </span>
                      <span className="font-heading text-sm font-extrabold text-[#0A0F1A]">
                        {r.client?.companyName}
                      </span>
                      <span className="text-slate-500">
                        ({r.client?.name} · {r.client?.email})
                      </span>
                      {isCompleted ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" /> Done · Recording Sent
                        </span>
                      ) : hasEngineerSchedule ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                          <Send className="h-3 w-3" /> Sent to Engineer
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                          <Clock className="h-3 w-3" /> Awaiting Admin Schedule &amp; Link
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        <strong>Role:</strong> {r.talent?.roleTitle} ({r.talent?.domainName})
                      </span>
                      <span>
                        <strong>Relevant Engineer:</strong>{" "}
                        {engineerAccount?.name ||
                          r.submittedCv?.applicantName ||
                          r.talent?.displayName ||
                          r.talent?.profileCode}
                        {engineerAccount?.email ? ` (${engineerAccount.email})` : ""}
                      </span>
                      <span>
                        <strong>Pipeline Stage:</strong> {r.stage}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isCompleted && (
                      <button
                        type="button"
                        onClick={() => openScheduleModal(item)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                      >
                        <Calendar className="h-3.5 w-3.5" />
                        {hasEngineerSchedule
                          ? "Update Engineer Schedule & Link"
                          : "Send Schedule & Link to Engineer"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setDoneModal({
                          requestId: r.id,
                          interviewId: iv.id,
                          label: `${r.client?.companyName || "Client"} / ${r.talent?.profileCode || "Engineer"}`,
                          recordingUrl,
                          notes: iv.aiSummary || "",
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isCompleted ? "Update Recording Link" : "Done & Send Recording Link"}
                    </button>
                  </div>
                </div>

                {/* Scheduled Date & Time Across Timezones */}
                <MeetingTimeWithAllTimezones
                  scheduledSlot={iv.scheduledSlot}
                  timezone={iv.timezone}
                />

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Left: Client Optional Questions */}
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-1.5">
                    <div className="font-bold text-[#0A0F1A] flex items-center gap-1.5">
                      <UserCheck className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      Client&apos;s Optional Interview Questions ({questions.length})
                    </div>
                    {questions.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-700">
                        {questions.map((q, qi) => (
                          <li key={qi}>{q}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-slate-500">
                        No custom questions submitted — conduct standard Via Codos screening.
                      </p>
                    )}
                  </div>

                  {/* Right: Engineer Meeting Link / ID / Password Status */}
                  <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2">
                    <div className="font-bold text-[#0A0F1A] flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      Engineer Join Credentials (Sent to Engineer Portal)
                    </div>
                    {hasEngineerSchedule ? (
                      <div className="space-y-1 text-[11px] text-slate-700">
                        <div>
                          <strong>Platform:</strong> {extLabel}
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
                        <div className="flex flex-wrap gap-3 pt-0.5">
                          {iv.externalMeetingId && (
                            <span>
                              <strong>Meeting ID:</strong>{" "}
                              <code className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                                {iv.externalMeetingId}
                              </code>
                            </span>
                          )}
                          {iv.externalMeetingPassword && (
                            <span>
                              <strong>Password:</strong>{" "}
                              <code className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                                {iv.externalMeetingPassword}
                              </code>
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-amber-800">
                        Not dispatched yet. Click{" "}
                        <strong>Send Schedule &amp; Link to Engineer</strong> to send the meeting link, Meeting ID, and password to the engineer&apos;s portal.
                      </p>
                    )}
                  </div>
                </div>

                {/* Recording Link Footer when Completed */}
                {recordingUrl && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <strong className="text-emerald-900">
                        Sent Recording Link to Client:
                      </strong>
                      <a
                        href={recordingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-emerald-700 underline break-all"
                      >
                        {recordingUrl}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </div>
                    {iv.aiSummary && (
                      <span className="text-emerald-800">{iv.aiSummary}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal 1: Send Schedule, Meeting Link, ID & Password to Engineer */}
      {scheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveSchedule}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Agent Interview · Engineer Invite
                </div>
                <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                  Send Schedule &amp; Meeting Link to {scheduleModal.engineerName}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{scheduleModal.label}</p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleModal(null)}
                className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600"
              >
                Close
              </button>
            </div>

            <TimezoneSlotPicker
              slot={scheduleModal.slot}
              onSlotChange={(val) => setScheduleModal({ ...scheduleModal, slot: val })}
              timezone={scheduleModal.timezone}
              onTimezoneChange={(tz) =>
                setScheduleModal({ ...scheduleModal, timezone: tz })
              }
              slotLabel="Confirmed Interview Date & Time"
              required
            />

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div>
                <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1.5">
                  Meeting Platform
                </label>
                <div className="flex flex-wrap gap-2">
                  {LIVE_MEETING_PLATFORMS.map((plat) => (
                    <button
                      key={plat.id}
                      type="button"
                      onClick={() =>
                        setScheduleModal({ ...scheduleModal, meetingPlatform: plat.id })
                      }
                      className={`rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                        scheduleModal.meetingPlatform === plat.id
                          ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:border-[#1D4ED8]"
                      }`}
                    >
                      {plat.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                  Meeting Link (URL) *
                </label>
                <input
                  type="url"
                  required
                  value={scheduleModal.externalMeetingUrl}
                  onChange={(e) =>
                    setScheduleModal({
                      ...scheduleModal,
                      externalMeetingUrl: e.target.value,
                    })
                  }
                  placeholder={
                    LIVE_MEETING_PLATFORMS.find(
                      (p) => p.id === scheduleModal.meetingPlatform
                    )?.placeholderUrl || "https://..."
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                    Meeting ID
                  </label>
                  <input
                    type="text"
                    value={scheduleModal.externalMeetingId}
                    onChange={(e) =>
                      setScheduleModal({
                        ...scheduleModal,
                        externalMeetingId: e.target.value,
                      })
                    }
                    placeholder="e.g. 842 1920 3311"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                    Password / Passcode
                  </label>
                  <input
                    type="text"
                    value={scheduleModal.externalMeetingPassword}
                    onChange={(e) =>
                      setScheduleModal({
                        ...scheduleModal,
                        externalMeetingPassword: e.target.value,
                      })
                    }
                    placeholder="e.g. ViaCodos2026"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                  Instructions / Note (optional)
                </label>
                <textarea
                  rows={2}
                  value={scheduleModal.engineerNotes}
                  onChange={(e) =>
                    setScheduleModal({
                      ...scheduleModal,
                      engineerNotes: e.target.value,
                    })
                  }
                  placeholder="Optional join note for the engineer..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingSchedule}
                onClick={() => setScheduleModal(null)}
                className="rounded-full border border-slate-300 px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSchedule}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {savingSchedule ? "Sending..." : "Send Schedule & Link to Engineer"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Done Meeting & Paste Recording Link to Send to Client */}
      {doneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveDone}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Via Codos Agent Interview Complete
                </div>
                <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                  Done Meeting &amp; Send Recording Link — {doneModal.label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDoneModal(null)}
                className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600"
              >
                Close
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                Paste Meeting Recording Link (URL) *
              </label>
              <input
                type="url"
                required
                placeholder="https://drive.google.com/file/d/... or https://zoom.us/rec/..."
                value={doneModal.recordingUrl}
                onChange={(e) =>
                  setDoneModal({ ...doneModal, recordingUrl: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Appears with &ldquo;Agent Meeting is Done&rdquo; in the client&apos;s pipeline, emails the link to the client, and unlocks the next stage.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                Interviewer Summary / Notes (optional)
              </label>
              <textarea
                rows={3}
                placeholder="Optional feedback from the Via Codos Agent interview..."
                value={doneModal.notes}
                onChange={(e) => setDoneModal({ ...doneModal, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingDone}
                onClick={() => setDoneModal(null)}
                className="rounded-full border border-slate-300 px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDone}
                className="rounded-full bg-emerald-700 px-5 py-2 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingDone ? "Sending..." : "Done & Send Recording Link"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

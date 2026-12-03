"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ExternalLink,
  Link2,
  Lock,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { useE2eePortalChannel } from "@/lib/use-e2ee-chat";
import type { DecryptedTextResult } from "@/lib/e2ee-client";
import {
  MeetingTimeWithAllTimezones,
  TimezoneSlotPicker,
} from "@/components/TimezoneSchedulingTools";
import {
  getExternalMeetingPlatformLabel,
  localSlotToUtcIso,
} from "@/lib/timezone";
import {
  getLiveMeetingPlatformLabel,
  LIVE_MEETING_PLATFORMS,
  type LiveMeetingPlatform,
} from "@/lib/interview-policy";

interface SharedRecordingItem {
  id: string;
  title: string;
  recordingUrl: string;
  driveFileUrl?: string | null;
  platformLabel?: string | null;
  profileCode?: string | null;
  notes?: string | null;
  sharedAt: string;
}

interface ManagementMsgItem {
  id: string;
  senderRole: string;
  senderName: string;
  body: string;
  createdAt: string;
}

interface ManagementMeetingItem {
  id: string;
  source: string;
  roomCode: string;
  roomUrl: string;
  meetingPlatform?: string | null;
  externalMeetingUrl?: string | null;
  externalMeetingId?: string | null;
  externalMeetingPassword?: string | null;
  title: string;
  profileCode: string | null;
  scheduledSlot: string;
  timezone: string;
  status: string;
}

export function PortalManagementConnectPanel({
  apiEndpoint,
  viewerRole,
  portalLabel,
}: {
  apiEndpoint: "/api/portal/management" | "/api/engineer/management";
  viewerRole: "client" | "engineer";
  portalLabel: string;
}) {
  const e2ee = useE2eePortalChannel(viewerRole);
  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<ManagementMsgItem[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, DecryptedTextResult>>({});
  const [meetings, setMeetings] = useState<ManagementMeetingItem[]>([]);
  const [sharedRecordings, setSharedRecordings] = useState<SharedRecordingItem[]>([]);
  const [draftMsg, setDraftMsg] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const [newMeetingTitle, setNewMeetingTitle] = useState("");
  const [newMeetingSlot, setNewMeetingSlot] = useState("");
  const [newMeetingTimezone, setNewMeetingTimezone] = useState("UTC");
  const [meetingPlatform, setMeetingPlatform] = useState<LiveMeetingPlatform>("ZOOM");
  const [externalMeetingUrl, setExternalMeetingUrl] = useState("");
  const [externalMeetingId, setExternalMeetingId] = useState("");
  const [externalMeetingPassword, setExternalMeetingPassword] = useState("");
  const [creatingMeeting, setCreatingMeeting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch(apiEndpoint, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setMessages(data.messages || []);
      setMeetings(data.meetings || []);
      if (Array.isArray(data.sharedRecordings)) {
        setSharedRecordings(data.sharedRecordings);
      }
    } finally {
      setLoading(false);
    }
  }, [apiEndpoint]);

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => void loadData(), 30000);
    return () => clearInterval(timer);
  }, [loadData]);

  const { decryptMessages, encryptOutgoing, getRecipientsForTarget, safetyCode } = e2ee;

  useEffect(() => {
    let cancelled = false;
    if (messages.length === 0) {
      setDecryptedMap({});
      return;
    }
    void decryptMessages(messages, "mgmt-thread").then((map) => {
      if (!cancelled) setDecryptedMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, [decryptMessages, messages]);

  const e2eePeerReady = e2ee.getRecipientsForTarget("MANAGER").length > 0;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draftMsg.trim();
    if (!text) return;
    setSendingMsg(true);
    try {
      const { body: payloadBody } = await e2ee.encryptOutgoing(text, "MANAGER", "mgmt-thread");
      const res = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SEND_MESSAGE", body: payloadBody }),
      });
      if (res.ok) {
        setDraftMsg("");
        await loadData();
      } else {
        const d = await res.json();
        setNotice(d.error || "Unable to send message to Via Codos Management.");
      }
    } finally {
      setSendingMsg(false);
    }
  };

  const handleCreateMeetingRoom = async (e: React.FormEvent, instantJoin = false) => {
    e.preventDefault();
    const trimmedUrl = externalMeetingUrl.trim();
    if (!/^https?:\/\/\S+$/i.test(trimmedUrl)) {
      setNotice(
        "Please enter a valid meeting link starting with https:// or http:// (Zoom, Microsoft Teams, Google Classroom, or external platform)."
      );
      return;
    }

    setCreatingMeeting(true);
    try {
      const utcIso = localSlotToUtcIso(newMeetingSlot, newMeetingTimezone);
      const res = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_MEETING",
          title: newMeetingTitle.trim() || "Via Codos Management Sync",
          scheduledSlot: utcIso,
          timezone: newMeetingTimezone || "UTC",
          meetingPlatform,
          externalMeetingUrl: trimmedUrl,
          externalMeetingId: externalMeetingId.trim() || undefined,
          externalMeetingPassword: externalMeetingPassword.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.roomUrl) {
        const createdUrl = String(data.roomUrl);
        setNewMeetingTitle("");
        setExternalMeetingUrl("");
        setExternalMeetingId("");
        setExternalMeetingPassword("");
        if (instantJoin) {
          window.open(createdUrl, "_blank", "noopener,noreferrer");
          setNotice(`Meeting scheduled & opened: ${createdUrl}`);
          await loadData();
          return;
        }
        setNotice(`Meeting scheduled (${newMeetingTimezone}): ${createdUrl}`);
        await loadData();
      } else {
        setNotice(data.error || "Unable to schedule meeting.");
      }
    } finally {
      setCreatingMeeting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
        Connecting to Via Codos Management Channel...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Via Codos Management Connect · Inside Your {portalLabel}
          </div>
          <h3 className="font-heading text-lg font-extrabold text-[#0A0F1A] mt-0.5">
            Direct Communication &amp; Online Meeting Rooms with Via Codos Managers
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Send real-time text messages to Via Codos Delivery Managers or launch an online video/voice/screen-share room directly from your portal.
          </p>
        </div>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
          Direct Manager Line Active
        </span>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Direct Text Messaging with Via Codos Managers */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col min-h-[500px]">
          <div className="bg-[#0A192F] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-sky-300" />
              <div>
                <div className="text-sm font-bold">Text Chat with Via Codos Management</div>
                <div className="text-[11px] text-slate-300">
                  {e2eePeerReady
                    ? `E2EE Active (ECDH P-256 + AES-256-GCM · Device Key ${e2ee.safetyCode})`
                    : `Device Key ${e2ee.safetyCode} · Waiting for Manager E2EE key sync`}
                </div>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                e2eePeerReady
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-amber-500/20 text-amber-200"
              }`}
            >
              <Lock className="h-3 w-3" />
              {e2eePeerReady ? "E2EE Verified" : "TLS Ready"}
            </span>
          </div>

          <div className="flex-1 p-5 space-y-2.5 overflow-y-auto max-h-[360px] bg-[#F8FAFC]">
            {messages.length === 0 ? (
              <div className="text-center py-12 text-xs text-slate-500">
                No messages yet. Start an end-to-end encrypted text conversation with Via Codos Management below.
              </div>
            ) : (
              messages.map((m) => {
                const isSelf = m.senderRole === viewerRole;
                const dec = decryptedMap[m.id];
                return (
                  <div
                    key={m.id}
                    className={`max-w-[85%] rounded-xl px-4 py-2.5 text-xs shadow-2xs ${
                      isSelf
                        ? "ml-auto bg-[#0A192F] text-white"
                        : "mr-auto bg-white border border-slate-200 text-[#0A0F1A]"
                    }`}
                  >
                    <div className="text-[10px] opacity-75 font-semibold mb-0.5 flex items-center justify-between gap-2">
                      <span>
                        {m.senderName} · {new Date(m.createdAt).toLocaleTimeString()}
                      </span>
                      {dec?.isEncrypted && <Lock className="h-2.5 w-2.5 shrink-0 opacity-80" />}
                    </div>
                    <div className="whitespace-pre-wrap leading-relaxed">
                      {dec ? dec.text : m.body}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSendMessage}
            className="p-4 border-t border-slate-200 bg-white flex gap-2"
          >
            <input
              type="text"
              value={draftMsg}
              onChange={(e) => setDraftMsg(e.target.value)}
              placeholder="Write a text message to Via Codos Management..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sendingMsg || !draftMsg.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </div>

        {/* Right: Online Meeting Rooms */}
        <div className="lg:col-span-6 space-y-5">
          <form
            onSubmit={(e) => void handleCreateMeetingRoom(e, false)}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
                <Video className="h-4 w-4 text-[#1D4ED8]" />
                Schedule Management Meeting
              </div>
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                Zoom · Teams · Google Classroom · Third-Party
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Select Meeting Platform *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {LIVE_MEETING_PLATFORMS.map((plat) => (
                  <button
                    key={plat.id}
                    type="button"
                    onClick={() => setMeetingPlatform(plat.id)}
                    className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
                      meetingPlatform === plat.id
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-2xs"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {plat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Meeting Topic / Title
              </label>
              <input
                type="text"
                value={newMeetingTitle}
                onChange={(e) => setNewMeetingTitle(e.target.value)}
                placeholder="e.g. Management Check-in & Sync"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Meeting Link (URL) *
              </label>
              <input
                required
                type="url"
                value={externalMeetingUrl}
                onChange={(e) => setExternalMeetingUrl(e.target.value)}
                placeholder="https://zoom.us/j/... or https://teams.microsoft.com/..."
                className="w-full rounded-xl border border-[#1D4ED8]/50 bg-sky-50/30 px-3 py-2 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Meeting ID
                </label>
                <input
                  type="text"
                  value={externalMeetingId}
                  onChange={(e) => setExternalMeetingId(e.target.value)}
                  placeholder="e.g. 845 1920 3311"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Password / Passcode
                </label>
                <input
                  type="text"
                  value={externalMeetingPassword}
                  onChange={(e) => setExternalMeetingPassword(e.target.value)}
                  placeholder="e.g. Vc2026!"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <TimezoneSlotPicker
              slot={newMeetingSlot}
              onSlotChange={setNewMeetingSlot}
              timezone={newMeetingTimezone}
              onTimezoneChange={setNewMeetingTimezone}
            />

            <div className="flex flex-wrap gap-2.5">
              <button
                type="submit"
                disabled={creatingMeeting}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {creatingMeeting ? "Scheduling..." : "Schedule Meeting"}
              </button>
              <button
                type="button"
                disabled={creatingMeeting}
                onClick={(e) => void handleCreateMeetingRoom(e, true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F] px-4 py-2 text-xs font-semibold text-[#0A192F] hover:bg-[#0A192F] hover:text-white disabled:opacity-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Save &amp; Open Link →
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
              <Users className="h-4 w-4 text-[#1D4ED8]" />
              Your Scheduled Management Meetings ({meetings.length})
            </div>

            {meetings.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No scheduled meetings yet. Add your Zoom, Teams, Google Classroom, or external meeting link, ID, and passcode above.
              </p>
            ) : (
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {meetings.map((m) => {
                  const externalLabel = m.meetingPlatform
                    ? getLiveMeetingPlatformLabel(m.meetingPlatform)
                    : getExternalMeetingPlatformLabel(m.externalMeetingUrl || m.roomUrl);
                  const isExternal = Boolean(
                    m.externalMeetingUrl || /^https?:\/\//i.test(m.roomUrl)
                  );
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 flex flex-wrap items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1.5 flex-1 min-w-[220px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded text-[10px]">
                            {m.roomCode}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isExternal
                                ? "bg-amber-100 text-amber-800"
                                : "bg-sky-100 text-[#1D4ED8]"
                            }`}
                          >
                            {isExternal
                              ? externalLabel || "External Meeting"
                              : m.source === "THREE_WAY_PIPELINE"
                                ? "3-Way Call"
                                : "Management Sync"}
                          </span>
                        </div>
                        <div className="font-bold text-[#0A0F1A] text-sm">{m.title}</div>
                        {(m.externalMeetingUrl || m.externalMeetingId || m.externalMeetingPassword) && (
                          <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] space-y-0.5 text-slate-700">
                            {m.externalMeetingUrl && (
                              <div className="truncate">
                                <strong>Link:</strong>{" "}
                                <a
                                  href={m.externalMeetingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#1D4ED8] underline break-all"
                                >
                                  {m.externalMeetingUrl}
                                </a>
                              </div>
                            )}
                            {m.externalMeetingId && (
                              <div>
                                <strong>Meeting ID:</strong>{" "}
                                <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                  {m.externalMeetingId}
                                </code>
                              </div>
                            )}
                            {m.externalMeetingPassword && (
                              <div>
                                <strong>Password:</strong>{" "}
                                <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                  {m.externalMeetingPassword}
                                </code>
                              </div>
                            )}
                          </div>
                        )}
                        <MeetingTimeWithAllTimezones
                          scheduledSlot={m.scheduledSlot}
                          timezone={m.timezone}
                        />
                      </div>

                      <a
                        href={m.roomUrl}
                        target={isExternal ? "_blank" : undefined}
                        rel={isExternal ? "noopener noreferrer" : undefined}
                        className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                      >
                        {isExternal ? `Open ${externalLabel || "Meeting"}` : "Join Meeting"}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {viewerRole === "client" && sharedRecordings.length > 0 && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
                  <Video className="h-4 w-4 text-emerald-700" />
                  Shared Meeting &amp; Interview Recordings ({sharedRecordings.length})
                </div>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  Shared by Admin
                </span>
              </div>
              <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                {sharedRecordings.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-emerald-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5 min-w-[200px] flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {rec.profileCode && (
                          <span className="font-mono text-[10px] font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded">
                            {rec.profileCode}
                          </span>
                        )}
                        {rec.platformLabel && (
                          <span className="rounded-full bg-sky-100 text-[#1D4ED8] px-2 py-0.5 text-[10px] font-bold">
                            {rec.platformLabel}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500">
                          Shared {new Date(rec.sharedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="font-bold text-[#0A0F1A]">{rec.title}</div>
                      {rec.notes && <p className="text-[11px] text-slate-600">{rec.notes}</p>}
                    </div>
                    <a
                      href={rec.driveFileUrl || rec.recordingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition"
                    >
                      Watch / Open Recording
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


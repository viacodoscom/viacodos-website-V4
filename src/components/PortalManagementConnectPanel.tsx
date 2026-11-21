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
  externalMeetingUrl?: string | null;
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
  const [draftMsg, setDraftMsg] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const [newMeetingTitle, setNewMeetingTitle] = useState("");
  const [newMeetingSlot, setNewMeetingSlot] = useState("");
  const [newMeetingTimezone, setNewMeetingTimezone] = useState("UTC");
  const [meetingPlatformMode, setMeetingPlatformMode] = useState<"via_codos" | "external">(
    "via_codos"
  );
  const [externalMeetingUrl, setExternalMeetingUrl] = useState("");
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
    } finally {
      setLoading(false);
    }
  }, [apiEndpoint]);

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => void loadData(), 5000);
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
    if (meetingPlatformMode === "external") {
      const trimmedUrl = externalMeetingUrl.trim();
      if (!/^https?:\/\/\S+$/i.test(trimmedUrl)) {
        setNotice(
          "Please enter a valid third-party meeting link starting with https:// or http:// (e.g. Zoom, Google Meet, or Microsoft Teams)."
        );
        return;
      }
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
          externalMeetingUrl:
            meetingPlatformMode === "external" ? externalMeetingUrl.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (res.ok && data.roomUrl) {
        const createdUrl = String(data.roomUrl);
        const isExternal = /^https?:\/\//i.test(createdUrl);
        setNewMeetingTitle("");
        setExternalMeetingUrl("");
        if (instantJoin) {
          if (isExternal) {
            window.open(createdUrl, "_blank", "noopener,noreferrer");
            setNotice(`Third-party meeting scheduled & opened: ${createdUrl}`);
            await loadData();
            return;
          }
          window.location.assign(createdUrl);
          return;
        }
        setNotice(
          isExternal
            ? `Third-party meeting link saved (${newMeetingTimezone}): ${createdUrl}`
            : `Online meeting room ready (${newMeetingTimezone}): ${createdUrl}`
        );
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
                Online Meeting Room Launcher
              </div>
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                {meetingPlatformMode === "external"
                  ? "Third-Party Platform Link"
                  : "Video · Voice · Screen · Chat"}
              </span>
            </div>

            {/* Meeting Platform Switch: Via Codos Built-In Room vs Third-Party Platform Link */}
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setMeetingPlatformMode("via_codos")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  meetingPlatformMode === "via_codos"
                    ? "bg-[#0A192F] text-white shadow-2xs"
                    : "text-slate-600 hover:text-[#0A0F1A]"
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                Via Codos Meeting Room
              </button>
              <button
                type="button"
                onClick={() => setMeetingPlatformMode("external")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  meetingPlatformMode === "external"
                    ? "bg-[#1D4ED8] text-white shadow-2xs"
                    : "text-slate-600 hover:text-[#0A0F1A]"
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Third-Party Platform (Zoom / Meet / Teams)
              </button>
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

            {meetingPlatformMode === "external" && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Third-Party Meeting Platform Link
                </label>
                <input
                  required
                  type="url"
                  value={externalMeetingUrl}
                  onChange={(e) => setExternalMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/xxx-xxxx-xxx or https://zoom.us/j/..."
                  className="w-full rounded-xl border border-[#1D4ED8]/50 bg-sky-50/30 px-3 py-2 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Provide your Zoom, Google Meet, Microsoft Teams, or Webex URL. Participants will see it converted across all world timezones.
                </p>
              </div>
            )}

            <TimezoneSlotPicker
              slot={newMeetingSlot}
              onSlotChange={setNewMeetingSlot}
              timezone={newMeetingTimezone}
              onTimezoneChange={setNewMeetingTimezone}
            />

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={creatingMeeting}
                onClick={(e) => void handleCreateMeetingRoom(e, true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                {meetingPlatformMode === "external" ? (
                  <>
                    <ExternalLink className="h-3.5 w-3.5" />
                    Save &amp; Open Third-Party Link →
                  </>
                ) : (
                  <>
                    <Video className="h-3.5 w-3.5" />
                    Start Instant Online Meeting →
                  </>
                )}
              </button>
              <button
                type="submit"
                disabled={creatingMeeting}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F] px-4 py-2 text-xs font-semibold text-[#0A192F] hover:bg-[#0A192F] hover:text-white disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {meetingPlatformMode === "external" ? "Schedule Third-Party Meeting" : "Schedule Room"}
              </button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
              <Users className="h-4 w-4 text-[#1D4ED8]" />
              Your Management Online Meeting Rooms ({meetings.length})
            </div>

            {meetings.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No online meeting rooms yet. Click &quot;Start Instant Online Meeting&quot; or schedule a Via Codos / Third-Party meeting above.
              </p>
            ) : (
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {meetings.map((m) => {
                  const externalLabel = getExternalMeetingPlatformLabel(
                    m.externalMeetingUrl || m.roomUrl
                  );
                  const isExternal = Boolean(externalLabel);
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
                              ? externalLabel
                              : m.source === "THREE_WAY_PIPELINE"
                                ? "3-Way Call"
                                : "Management Sync"}
                          </span>
                        </div>
                        <div className="font-bold text-[#0A0F1A] text-sm">{m.title}</div>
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
                        {isExternal ? `Open ${externalLabel}` : "Join Meeting Room"}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}


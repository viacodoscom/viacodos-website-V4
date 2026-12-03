"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Briefcase,
  Building2,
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
import { getLiveMeetingPlatformLabel } from "@/lib/interview-policy";

interface ClientOrgItem {
  id: string;
  name: string;
  email: string;
  companyName: string;
  verificationStatus: string;
}

interface EngineerItem {
  id: string;
  talentId: string;
  profileCode: string;
  name: string;
  email: string;
  roleTitle: string;
  domainName: string;
}

interface ManagementMsgItem {
  id: string;
  clientId: string;
  talentId?: string | null;
  senderRole: string;
  senderName: string;
  body: string;
  createdAt: string;
}

interface UnifiedMeetingItem {
  id: string;
  source: string;
  targetRole: string;
  pipelineRequestId?: string | null;
  roomCode: string;
  roomUrl: string;
  externalMeetingUrl?: string | null;
  meetingPlatform?: string | null;
  externalMeetingId?: string | null;
  externalMeetingPassword?: string | null;
  title: string;
  clientId: string | null;
  talentId: string | null;
  counterpartyLabel: string;
  profileCode: string | null;
  scheduledSlot: string;
  timezone: string;
  status: string;
  createdBy?: string | null;
}

export function ManagementPortalClient({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const e2ee = useE2eePortalChannel("manager");
  const [loading, setLoading] = useState(true);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, DecryptedTextResult>>({});
  const [viewer, setViewer] = useState<{
    role: "manager";
    name: string;
    email: string;
  } | null>(null);

  const [targetType, setTargetType] = useState<"CLIENT" | "ENGINEER">("CLIENT");
  const [clients, setClients] = useState<ClientOrgItem[]>([]);
  const [engineers, setEngineers] = useState<EngineerItem[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [selectedTalentId, setSelectedTalentId] = useState<string>("");
  const [meetingClientIds, setMeetingClientIds] = useState<string[]>([]);

  const [clientMessages, setClientMessages] = useState<ManagementMsgItem[]>([]);
  const [engineerMessages, setEngineerMessages] = useState<ManagementMsgItem[]>([]);
  const [meetings, setMeetings] = useState<UnifiedMeetingItem[]>([]);

  const [draftMsg, setDraftMsg] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const [newMeetingTitle, setNewMeetingTitle] = useState("");
  const [newMeetingSlot, setNewMeetingSlot] = useState("");
  const [newMeetingTimezone, setNewMeetingTimezone] = useState("UTC");
  const [meetingPlatform, setMeetingPlatform] = useState<
    "ZOOM" | "TEAMS" | "GOOGLE_CLASSROOM" | "THIRD_PARTY"
  >("ZOOM");
  const [externalMeetingUrl, setExternalMeetingUrl] = useState("");
  const [externalMeetingId, setExternalMeetingId] = useState("");
  const [externalMeetingPassword, setExternalMeetingPassword] = useState("");
  const [meetingListFilter, setMeetingListFilter] = useState<"ALL" | "EXTERNAL" | "INTERNAL">(
    "ALL"
  );
  const [creatingMeeting, setCreatingMeeting] = useState(false);
  const [completingMeetingId, setCompletingMeetingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch("/api/management", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/admin/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setViewer(data.viewer);
      setClients(data.clients || []);
      setEngineers(data.engineers || []);
      setMeetings(data.meetings || []);
      setClientMessages(data.clientMessages || []);
      setEngineerMessages(data.engineerMessages || []);

      if ((data.clients || []).length > 0) {
        setSelectedClientId((prev) => prev || data.clients[0].id);
        setMeetingClientIds((prev) => (prev.length > 0 ? prev : [data.clients[0].id]));
      }
      if ((data.engineers || []).length > 0) {
        setSelectedTalentId((prev) => prev || data.engineers[0].talentId);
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

  const activeTargetReady =
    targetType === "CLIENT" ? Boolean(selectedClientId) : Boolean(selectedTalentId);

  const visibleMessages =
    targetType === "CLIENT"
      ? clientMessages.filter((m) => m.clientId === selectedClientId)
      : engineerMessages.filter((m) => m.talentId === selectedTalentId);

  const activeTargetAccountKey =
    targetType === "CLIENT"
      ? selectedClientId
        ? `client:${selectedClientId}`
        : ""
      : selectedTalentId
      ? `engineer:${selectedTalentId}`
      : "";
  const e2eePeerReady = activeTargetAccountKey
    ? e2ee.getRecipientsForTarget(activeTargetAccountKey).length > 0
    : false;

  const { decryptMessages: decryptMgmtMessages } = e2ee;

  useEffect(() => {
    let cancelled = false;
    const list =
      targetType === "CLIENT"
        ? clientMessages.filter((m) => m.clientId === selectedClientId)
        : engineerMessages.filter((m) => m.talentId === selectedTalentId);
    if (list.length === 0) {
      setDecryptedMap({});
      return;
    }
    void decryptMgmtMessages(list, "mgmt-thread").then((map) => {
      if (!cancelled) setDecryptedMap(map);
    });
    return () => {
      cancelled = true;
    };
  }, [
    clientMessages,
    decryptMgmtMessages,
    engineerMessages,
    selectedClientId,
    selectedTalentId,
    targetType,
  ]);

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const selectedEngineer = engineers.find((e) => e.talentId === selectedTalentId);
  const activeCounterpartyName =
    targetType === "CLIENT"
      ? selectedClient?.companyName || "Selected Client"
      : selectedEngineer
        ? `${selectedEngineer.profileCode} — ${selectedEngineer.name}`
        : "Selected Employer";

  const handleDoneThreeWayMeeting = async (m: UnifiedMeetingItem) => {
    setCompletingMeetingId(m.id);
    try {
      const res = await fetch("/api/management", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "COMPLETE_THREE_WAY_MEETING",
          meetingId: m.id,
          pipelineRequestId: m.pipelineRequestId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice(`Marked "${m.title}" Done Meeting ✓ — Client can now proceed to Step 5.`);
        await loadWorkspace();
      } else {
        setNotice(data.error || "Failed to mark meeting Done.");
      }
    } finally {
      setCompletingMeetingId(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draftMsg.trim();
    if (!text || !activeTargetReady) return;
    setSendingMsg(true);
    try {
      const { body: payloadBody } = activeTargetAccountKey
        ? await e2ee.encryptOutgoing(text, activeTargetAccountKey, "mgmt-thread")
        : { body: text };
      const res = await fetch("/api/management", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SEND_MESSAGE",
          targetType,
          clientId: targetType === "CLIENT" ? selectedClientId : undefined,
          talentId: targetType === "ENGINEER" ? selectedTalentId : undefined,
          body: payloadBody,
        }),
      });
      if (res.ok) {
        setDraftMsg("");
        await loadWorkspace();
      } else {
        const d = await res.json();
        setNotice(d.error || "Unable to send text message.");
      }
    } finally {
      setSendingMsg(false);
    }
  };

  const toggleMeetingClient = (clientId: string) => {
    setMeetingClientIds((prev) =>
      prev.includes(clientId) ? prev.filter((id) => id !== clientId) : [...prev, clientId]
    );
  };

  const meetingReady =
    targetType === "CLIENT" ? meetingClientIds.length > 0 : Boolean(selectedTalentId);

  const selectedMeetingClientNames = clients
    .filter((c) => meetingClientIds.includes(c.id))
    .map((c) => c.companyName);

  const handleCreateMeetingRoom = async (e: React.FormEvent, instantJoin = false) => {
    e.preventDefault();
    if (!meetingReady) {
      setNotice("Please select at least one client (or employer) to involve in this meeting.");
      return;
    }
    const trimmedUrl = externalMeetingUrl.trim();
    if (!/^https?:\/\/\S+$/i.test(trimmedUrl)) {
      setNotice(
        "Please enter a valid third-party meeting link starting with https:// or http:// (Zoom, Microsoft Teams, Google Classroom, or external platform)."
      );
      return;
    }
    setCreatingMeeting(true);
    try {
      const meetingSummaryCounterparty =
        targetType === "CLIENT"
          ? selectedMeetingClientNames.join(", ") || "Selected Client"
          : `${selectedEngineer?.profileCode || "Employer"}${selectedMeetingClientNames.length > 0 ? ` + ${selectedMeetingClientNames.join(", ")}` : ""}`;

      const utcIso = localSlotToUtcIso(newMeetingSlot, newMeetingTimezone);
      const res = await fetch("/api/management", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_MEETING",
          targetType,
          clientIds: targetType === "CLIENT" ? meetingClientIds : meetingClientIds,
          talentId: targetType === "ENGINEER" ? selectedTalentId : undefined,
          title:
            newMeetingTitle.trim() ||
            `Via Codos Management Sync — ${meetingSummaryCounterparty}`,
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
          setNotice(
            `Meeting scheduled & opened (${newMeetingTimezone}): ${createdUrl} — shared with: ${meetingSummaryCounterparty}`
          );
          await loadWorkspace();
          return;
        }
        setNotice(
          `Meeting scheduled (${createdUrl}) in ${newMeetingTimezone} — shared with: ${meetingSummaryCounterparty}`
        );
        await loadWorkspace();
      } else {
        setNotice(data.error || "Unable to schedule meeting.");
      }
    } finally {
      setCreatingMeeting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-slate-500">
        Loading Via Codos Management Portal...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Via Codos Management Command Hub · Admin Panel Access Only
          </div>
          <h2 className="font-heading text-2xl font-extrabold text-[#0A0F1A] mt-0.5">
            Client &amp; Employer Communications + Online Meeting Rooms
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Signed in as <strong>{viewer?.name}</strong> ({viewer?.email}) · Clients reply from Client Portal; Employers reply from Employer Portal.
          </p>
        </div>

        {!embedded && (
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0A0F1A] hover:border-[#0A192F]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Admin Console
          </Link>
        )}
      </div>

      {/* Audience Channel Switcher: Clients vs Employers / Engineers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setTargetType("CLIENT");
            if (meetingClientIds.length === 0 && (selectedClientId || clients[0]?.id)) {
              setMeetingClientIds([selectedClientId || clients[0].id]);
            }
          }}
          className={`text-left rounded-2xl border-2 p-4 transition flex items-center justify-between ${
            targetType === "CLIENT"
              ? "border-[#0A192F] bg-white shadow-sm"
              : "border-slate-200 bg-white/70 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-sky-50 flex items-center justify-center text-[#1D4ED8]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#0A0F1A]">
                Clients ({clients.length})
              </div>
              <div className="text-[11px] text-slate-500">
                Message &amp; launch online meetings with hiring organizations
              </div>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[10px] font-bold ${
              targetType === "CLIENT" ? "bg-[#0A192F] text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {clientMessages.length} msgs
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTargetType("ENGINEER");
            setMeetingClientIds([]);
          }}
          className={`text-left rounded-2xl border-2 p-4 transition flex items-center justify-between ${
            targetType === "ENGINEER"
              ? "border-[#1D4ED8] bg-white shadow-sm"
              : "border-slate-200 bg-white/70 hover:border-slate-300"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-50 flex items-center justify-center text-[#1D4ED8]">
              <Briefcase className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#0A0F1A]">
                Employers / Engineers ({engineers.length})
              </div>
              <div className="text-[11px] text-slate-500">
                Message &amp; launch online meetings with deployed talent &amp; employers
              </div>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[10px] font-bold ${
              targetType === "ENGINEER" ? "bg-[#1D4ED8] text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {engineerMessages.length} msgs
          </span>
        </button>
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
        {/* Left: Direct Text Messaging with Selected Client or Employer */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col min-h-[540px]">
          <div className="bg-[#0A192F] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-sky-300" />
              <div>
                <div className="text-sm font-bold">
                  {targetType === "CLIENT"
                    ? `Client Text Thread — ${activeCounterpartyName}`
                    : `Employer Text Thread — ${activeCounterpartyName}`}
                </div>
                <div className="text-[11px] text-slate-300">
                  {e2eePeerReady
                    ? `E2EE Verified (ECDH P-256 + AES-256-GCM · Key ${e2ee.safetyCode})`
                    : `Manager Key ${e2ee.safetyCode} · Waiting for peer portal visit for E2EE`}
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
              {e2eePeerReady ? "E2EE Active" : "TLS Ready"}
            </span>
          </div>

          <div className="p-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap gap-2 max-h-28 overflow-y-auto">
            {targetType === "CLIENT" ? (
              clients.length === 0 ? (
                <span className="text-[11px] text-slate-500">No client organizations yet.</span>
              ) : (
                clients.map((c) => {
                  const count = clientMessages.filter((m) => m.clientId === c.id).length;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedClientId(c.id)}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        selectedClientId === c.id
                          ? "bg-[#1D4ED8] text-white"
                          : "bg-white border border-slate-300 text-slate-700 hover:border-[#0A192F]"
                      }`}
                    >
                      {c.companyName} ({count})
                    </button>
                  );
                })
              )
            ) : engineers.length === 0 ? (
              <span className="text-[11px] text-slate-500">No active employer/engineer accounts yet.</span>
            ) : (
              engineers.map((eng) => {
                const count = engineerMessages.filter((m) => m.talentId === eng.talentId).length;
                return (
                  <button
                    key={eng.id}
                    type="button"
                    onClick={() => setSelectedTalentId(eng.talentId)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      selectedTalentId === eng.talentId
                        ? "bg-[#1D4ED8] text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:border-[#0A192F]"
                    }`}
                  >
                    {eng.profileCode} · {eng.name} ({count})
                  </button>
                );
              })
            )}
          </div>

          <div className="flex-1 p-5 space-y-2.5 overflow-y-auto max-h-[360px] bg-[#F8FAFC]">
            {visibleMessages.length === 0 ? (
              <div className="text-center py-12 text-xs text-slate-500">
                No direct messages yet with <strong>{activeCounterpartyName}</strong>. Send a text message below.
              </div>
            ) : (
              visibleMessages.map((m) => {
                const isSelf = m.senderRole === "manager";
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
              placeholder={`Message ${activeCounterpartyName}...`}
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sendingMsg || !draftMsg.trim() || !activeTargetReady}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </div>

        {/* Right: Scheduled Meetings & Third-Party Links + Launcher */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
                <Users className="h-4 w-4 text-[#1D4ED8]" />
                Scheduled Meetings &amp; Third-Party Links ({meetings.length})
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
                {(
                  [
                    { id: "ALL", label: `All (${meetings.length})` },
                    {
                      id: "EXTERNAL",
                      label: `Third-Party (${
                        meetings.filter((m) =>
                          Boolean(getExternalMeetingPlatformLabel(m.externalMeetingUrl || m.roomUrl))
                        ).length
                      })`,
                    },
                    {
                      id: "INTERNAL",
                      label: `Via Codos (${
                        meetings.filter(
                          (m) =>
                            !getExternalMeetingPlatformLabel(m.externalMeetingUrl || m.roomUrl)
                        ).length
                      })`,
                    },
                  ] as const
                ).map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setMeetingListFilter(tabItem.id)}
                    className={`rounded-md px-2 py-1 transition ${
                      meetingListFilter === tabItem.id
                        ? "bg-[#0A192F] text-white"
                        : "text-slate-600 hover:text-[#0A0F1A]"
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const filteredMeetings = meetings.filter((m) => {
                const isExternal = Boolean(
                  getExternalMeetingPlatformLabel(m.externalMeetingUrl || m.roomUrl)
                );
                if (meetingListFilter === "EXTERNAL") return isExternal;
                if (meetingListFilter === "INTERNAL") return !isExternal;
                return true;
              });
              if (filteredMeetings.length === 0) {
                return (
                  <p className="text-xs text-slate-500 py-4">
                    {meetingListFilter === "EXTERNAL"
                      ? "No client or management third-party meeting links scheduled yet."
                      : "No online meeting rooms scheduled yet. Use the launcher below to open a room with any client or employer."}
                  </p>
                );
              }
              return (
                <div className="space-y-3 max-h-[390px] overflow-y-auto pr-1">
                  {filteredMeetings.map((m) => {
                    const urlTarget = m.externalMeetingUrl || m.roomUrl;
                    const externalLabel =
                      m.meetingPlatform && m.meetingPlatform !== "VIACODOS"
                        ? getLiveMeetingPlatformLabel(m.meetingPlatform, urlTarget)
                        : getExternalMeetingPlatformLabel(urlTarget);
                    const isExternal = Boolean(externalLabel) || /^https?:\/\//i.test(String(urlTarget || ""));
                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-4 flex flex-wrap items-start justify-between gap-3 text-xs ${
                          isExternal
                            ? "border-amber-300 bg-amber-50/40"
                            : "border-slate-200 bg-[#F8FAFC]"
                        }`}
                      >
                        <div className="space-y-1.5 flex-1 min-w-[220px]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded text-[10px]">
                              {m.roomCode}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isExternal
                                  ? "bg-amber-100 text-amber-800"
                                  : m.targetRole === "ENGINEER"
                                    ? "bg-indigo-100 text-indigo-800"
                                    : m.source === "THREE_WAY_PIPELINE"
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-sky-100 text-[#1D4ED8]"
                              }`}
                            >
                              {isExternal
                                ? externalLabel || "Third-Party"
                                : m.source === "THREE_WAY_PIPELINE"
                                  ? "3-Way Call"
                                  : m.source === "STEP3_LIVE_INTERVIEW"
                                    ? "Step 3 Live Meeting"
                                    : m.targetRole === "ENGINEER"
                                      ? "Employer Sync"
                                      : "Client Sync"}
                            </span>
                            <span className="text-slate-600 font-medium">
                              Participants: <strong>{m.counterpartyLabel}</strong>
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

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <a
                              href={m.roomUrl}
                              target={isExternal ? "_blank" : undefined}
                              rel={isExternal ? "noopener noreferrer" : undefined}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                            >
                              {isExternal ? `Join ${externalLabel || "Meeting"}` : "Join Meeting Room"}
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
                                  disabled={completingMeetingId === m.id}
                                  onClick={() => void handleDoneThreeWayMeeting(m)}
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                                >
                                  {completingMeetingId === m.id ? "Completing..." : "Done Meeting ✓"}
                                </button>
                              ))}
                          </div>
                          {isExternal && (
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(m.roomUrl);
                                setNotice(`Copied third-party meeting link: ${m.roomUrl}`);
                              }}
                              className="text-[10px] font-semibold text-slate-600 hover:text-[#1D4ED8] hover:underline"
                            >
                              Copy Meeting URL
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          <form
            onSubmit={(e) => void handleCreateMeetingRoom(e, false)}
            className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
                <Video className="h-4 w-4 text-[#1D4ED8]" />
                Create Private Online Meeting Room
              </div>
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                Invite-Only Room
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-[#0A0F1A]">
                  {targetType === "CLIENT"
                    ? "Select Client(s) Involved in Meeting * (Only selected client can join)"
                    : "Involve Client Organization(s) (Optional)"}
                </label>
                {targetType === "CLIENT" && meetingClientIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMeetingClientIds([])}
                    className="text-[10px] font-semibold text-slate-500 hover:text-[#0A192F]"
                  >
                    Clear selection
                  </button>
                )}
              </div>
              {clients.length === 0 ? (
                <div className="text-[11px] text-slate-500">No registered clients yet.</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {clients.map((c) => {
                    const checked = meetingClientIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold cursor-pointer transition ${
                          checked
                            ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:border-[#0A192F]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleMeetingClient(c.id)}
                          className="sr-only"
                        />
                        <span>{checked ? "✓ " : "+ "}</span>
                        <span>{c.companyName}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              <p className="text-[10px] text-slate-500">
                Access Control: <strong>Only</strong> the selected client(s) above
                {targetType === "ENGINEER" && selectedEngineer
                  ? ` + ${selectedEngineer.profileCode}`
                  : ""}{" "}
                and Via Codos Management can join this room.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-semibold text-slate-700">
                Select Meeting Platform *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  { value: "ZOOM" as const, label: "Zoom Meeting" },
                  { value: "TEAMS" as const, label: "Microsoft Teams" },
                  { value: "GOOGLE_CLASSROOM" as const, label: "Google Classroom" },
                  { value: "THIRD_PARTY" as const, label: "Third-Party Link" },
                ].map((plat) => (
                  <button
                    key={plat.value}
                    type="button"
                    onClick={() => setMeetingPlatform(plat.value)}
                    className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
                      meetingPlatform === plat.value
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
                placeholder="e.g. Delivery Review & Alignment"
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
                disabled={creatingMeeting || !meetingReady}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {creatingMeeting ? "Scheduling..." : "Schedule Meeting"}
              </button>
              <button
                type="button"
                disabled={creatingMeeting || !meetingReady}
                onClick={(e) => void handleCreateMeetingRoom(e, true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F] px-4 py-2 text-xs font-semibold text-[#0A192F] hover:bg-[#0A192F] hover:text-white disabled:opacity-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Save &amp; Open Meeting Link →
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

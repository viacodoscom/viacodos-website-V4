"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Film,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Upload,
} from "lucide-react";

interface ClientItem {
  id: string;
  name: string;
  email: string;
  companyName: string;
  verificationStatus: string;
}

interface SharedTarget {
  id: string;
  clientId: string;
  clientCompanyName: string | null;
  sharedByEmail: string;
  sharedAt: string;
  notes: string | null;
}

interface RecordingItem {
  id: string;
  sourceType: string;
  sourceId: string;
  interviewToken?: string | null;
  title: string;
  recordingUrl: string;
  driveFileUrl: string | null;
  driveUploadStatus?: string | null;
  driveUploadError?: string | null;
  targetDriveFolderId?: string | null;
  platformLabel: string;
  profileCode: string | null;
  pipelineRequestId: string | null;
  defaultClientId: string | null;
  defaultClientName: string | null;
  createdAt: string;
  sizeBytes: number | null;
  sharedWith: SharedTarget[];
}

interface DriveStatus {
  configured: boolean;
  folderId: string | null;
  folderUrl: string | null;
  fileCount: number;
  error: string | null;
}

const DEFAULT_DRIVE_FOLDER_URL =
  "https://drive.google.com/drive/folders/1KSDPTaCRlOeZKSV6OnN8x12mSGRIuJMW";

export function AdminMeetingRecordingsPanel({
  notify,
}: {
  notify: (msg: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [driveStatus, setDriveStatus] = useState<DriveStatus>({
    configured: false,
    folderId: null,
    folderUrl: DEFAULT_DRIVE_FOLDER_URL,
    fileCount: 0,
    error: null,
  });

  const [search, setSearch] = useState("");
  const [selectedClientByRec, setSelectedClientByRec] = useState<Record<string, string>>({});
  const [notesByRec, setNotesByRec] = useState<Record<string, string>>({});
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [syncingDriveId, setSyncingDriveId] = useState<string | null>(null);

  // Direct Video File -> Google Drive Folder upload state
  const [uploadVideoFile, setUploadVideoFile] = useState<File | null>(null);
  const [uploadFolderUrl, setUploadFolderUrl] = useState(DEFAULT_DRIVE_FOLDER_URL);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadProfileCode, setUploadProfileCode] = useState("");
  const [uploadClientId, setUploadClientId] = useState("");
  const [uploadNotes, setUploadNotes] = useState("");
  const [uploadAndShare, setUploadAndShare] = useState(true);
  const [uploadingToDrive, setUploadingToDrive] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newPlatformLabel, setNewPlatformLabel] = useState("Zoom Cloud Recording");
  const [newClientId, setNewClientId] = useState("");
  const [newProfileCode, setNewProfileCode] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [submittingNew, setSubmittingNew] = useState(false);

  const loadRecordings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/recordings", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const recs: RecordingItem[] = data.recordings || [];
      const cls: ClientItem[] = data.clients || [];
      setRecordings(recs);
      setClients(cls);
      if (data.driveStatus) {
        setDriveStatus(data.driveStatus);
        if (data.driveStatus.folderUrl) {
          setUploadFolderUrl((prev) => prev || data.driveStatus.folderUrl);
        }
      }

      setSelectedClientByRec((prev) => {
        const next = { ...prev };
        for (const r of recs) {
          if (!next[r.id]) {
            next[r.id] = r.defaultClientId || cls[0]?.id || "";
          }
        }
        return next;
      });
      if (cls.length > 0) {
        setNewClientId((prev) => prev || cls[0].id);
        setUploadClientId((prev) => prev || cls[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecordings();
  }, [loadRecordings]);

  const handleShareRecording = async (rec: RecordingItem) => {
    const clientId = selectedClientByRec[rec.id] || rec.defaultClientId || "";
    if (!clientId) {
      notify("Please select the relevant client before sharing this recording.");
      return;
    }

    setSharingId(rec.id);
    try {
      const res = await fetch("/api/admin/recordings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SHARE_WITH_CLIENT",
          clientId,
          sourceType: rec.sourceType,
          sourceId: rec.sourceId,
          title: rec.title,
          recordingUrl: rec.recordingUrl,
          driveFileUrl: rec.driveFileUrl || undefined,
          platformLabel: rec.platformLabel,
          profileCode: rec.profileCode || undefined,
          pipelineRequestId: rec.pipelineRequestId || undefined,
          notes: notesByRec[rec.id]?.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const companyName =
          data.shared?.clientCompanyName ||
          clients.find((c) => c.id === clientId)?.companyName ||
          "Client";
        notify(`Recording shared with ${companyName} ✓ (Email & Portal notification sent)`);
        await loadRecordings();
      } else {
        notify(data.error || "Failed to share recording with client.");
      }
    } finally {
      setSharingId(null);
    }
  };

  const handleAddAndShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientId || !newUrl.trim() || !newTitle.trim()) {
      notify("Please enter Recording Title, Recording URL, and select the Client.");
      return;
    }
    setSubmittingNew(true);
    try {
      const res = await fetch("/api/admin/recordings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_AND_SHARE_RECORDING",
          clientId: newClientId,
          sourceType: "EXTERNAL",
          title: newTitle.trim(),
          recordingUrl: newUrl.trim(),
          platformLabel: newPlatformLabel.trim() || "External Recording",
          profileCode: newProfileCode.trim() || undefined,
          notes: newNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const companyName =
          data.shared?.clientCompanyName ||
          clients.find((c) => c.id === newClientId)?.companyName ||
          "Client";
        notify(`Recording link saved & shared with ${companyName} ✓`);
        setNewTitle("");
        setNewUrl("");
        setNewProfileCode("");
        setNewNotes("");
        await loadRecordings();
      } else {
        notify(data.error || "Failed to share recording link.");
      }
    } finally {
      setSubmittingNew(false);
    }
  };

  const handleSaveRecordingToDrive = async (rec: RecordingItem) => {
    if (!rec.interviewToken) return;
    setSyncingDriveId(rec.id);
    try {
      const res = await fetch(`/api/interview/${rec.interviewToken}/retry-drive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderUrlOrId: uploadFolderUrl.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.meta?.driveFileUrl) {
        notify(`Saved video to Google Drive folder ✓ (${data.meta.driveFileUrl})`);
        await loadRecordings();
      } else {
        notify(
          data.error ||
            "Google Drive upload failed — make sure Google Drive (OAuth) is connected above."
        );
      }
    } finally {
      setSyncingDriveId(null);
    }
  };

  const handleDirectUploadToDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadVideoFile) {
      notify("Please choose a recorded video file (.webm, .mp4, .mov, or .mkv) first.");
      return;
    }
    setUploadingToDrive(true);
    try {
      const fd = new FormData();
      fd.append("video", uploadVideoFile);
      fd.append("folderUrlOrId", uploadFolderUrl.trim() || DEFAULT_DRIVE_FOLDER_URL);
      fd.append("title", uploadTitle.trim() || uploadVideoFile.name);
      if (uploadProfileCode.trim()) fd.append("profileCode", uploadProfileCode.trim());
      if (uploadClientId) fd.append("clientId", uploadClientId);
      if (uploadNotes.trim()) fd.append("notes", uploadNotes.trim());
      fd.append("shareWithClient", uploadAndShare && Boolean(uploadClientId) ? "true" : "false");

      const res = await fetch("/api/admin/recordings/upload-drive", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        notify(
          `Video uploaded directly into Google Drive ✓${data.shared ? " and shared with client!" : ""}`
        );
        setUploadVideoFile(null);
        setUploadTitle("");
        setUploadProfileCode("");
        setUploadNotes("");
        await loadRecordings();
      } else {
        notify(data.error || "Failed to upload video to Google Drive.");
      }
    } finally {
      setUploadingToDrive(false);
    }
  };

  const filteredRecordings = recordings.filter((r) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      (r.profileCode || "").toLowerCase().includes(q) ||
      (r.defaultClientName || "").toLowerCase().includes(q) ||
      r.platformLabel.toLowerCase().includes(q) ||
      r.recordingUrl.toLowerCase().includes(q) ||
      r.sharedWith.some((s) => (s.clientCompanyName || "").toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header & Google Drive Folder Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            <Film className="h-3.5 w-3.5" />
            Admin Recording Vault &amp; Client Sharing
          </div>
          <h2 className="font-heading text-xl font-bold text-[#0A0F1A] mt-0.5">
            Meeting &amp; AI Interview Recordings ({recordings.length})
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Automatically syncs interview recordings to Google Drive, lets you upload meeting videos directly into your provided Drive link, and shares them with the relevant customer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(driveStatus.folderUrl || DEFAULT_DRIVE_FOLDER_URL) && (
            <a
              href={driveStatus.folderUrl || DEFAULT_DRIVE_FOLDER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A] transition"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Open Google Drive Folder
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          {!driveStatus.configured && (
            <a
              href="/api/admin/integrations/google-drive/oauth/start?returnTab=MEETING_RECORDINGS"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
            >
              Connect Google Drive (OAuth)
            </a>
          )}
          <button
            type="button"
            onClick={() => void loadRecordings()}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-[#0A192F]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {!driveStatus.configured && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
          <span>
            <strong>Action Needed to Save Directly into Google Drive:</strong> Recordings currently fall back locally because Google Drive OAuth is not authorized yet. Click{" "}
            <strong>Connect Google Drive (OAuth)</strong> once to enable automatic &amp; direct video uploads into{" "}
            <code className="font-mono">{driveStatus.folderId || "1KSDPTaCRlOeZKSV6OnN8x12mSGRIuJMW"}</code>.
          </span>
          <a
            href="/api/admin/integrations/google-drive/oauth/start?returnTab=MEETING_RECORDINGS"
            className="shrink-0 rounded-full bg-amber-700 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-amber-800"
          >
            Connect Google Drive Now →
          </a>
        </div>
      )}

      {driveStatus.error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          Google Drive folder sync notice: {driveStatus.error}
        </div>
      )}

      {/* Direct Video File Upload -> Provided Google Drive Folder Link */}
      <form
        onSubmit={(e) => void handleDirectUploadToDrive(e)}
        className="rounded-2xl border-2 border-[#1D4ED8]/25 bg-sky-50/30 p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
            <Upload className="h-4 w-4 text-[#1D4ED8]" />
            Save Recorded Video Directly to Google Drive Folder Link
          </div>
          <span className="rounded-full bg-[#0A192F] text-sky-200 px-2.5 py-0.5 text-[10px] font-bold">
            Direct Drive Upload (.webm · .mp4 · .mov · .mkv)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Recorded Video File *
            </label>
            <input
              required
              type="file"
              accept="video/webm,video/mp4,video/quicktime,video/x-matroska,.webm,.mp4,.mov,.mkv"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setUploadVideoFile(file);
                if (file && !uploadTitle) {
                  setUploadTitle(file.name.replace(/\.[^.]+$/, ""));
                }
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Provided Google Drive Folder Link or ID *
            </label>
            <input
              required
              type="text"
              value={uploadFolderUrl}
              onChange={(e) => setUploadFolderUrl(e.target.value)}
              placeholder={DEFAULT_DRIVE_FOLDER_URL}
              className="w-full rounded-xl border border-[#1D4ED8]/40 bg-white px-3 py-2 text-xs font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Recording Title
            </label>
            <input
              type="text"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="e.g. Client Management Call Recording"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Candidate ID (Optional)
            </label>
            <input
              type="text"
              value={uploadProfileCode}
              onChange={(e) => setUploadProfileCode(e.target.value)}
              placeholder="e.g. VC-IT-020"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Relevant Customer
            </label>
            <select
              value={uploadClientId}
              onChange={(e) => setUploadClientId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">-- Optional: Select Client --</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} ({c.email})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={uploadNotes}
              onChange={(e) => setUploadNotes(e.target.value)}
              placeholder="Note for Drive & Client..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={uploadAndShare}
              onChange={(e) => setUploadAndShare(e.target.checked)}
              className="rounded border-slate-300"
            />
            Share uploaded Google Drive link directly with selected customer
          </label>
          <button
            type="submit"
            disabled={uploadingToDrive || !uploadVideoFile}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50 transition"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploadingToDrive
              ? "Uploading Video to Google Drive..."
              : "Upload & Save Video to Google Drive →"}
          </button>
        </div>
      </form>

      {/* Add & Share External Recording Link Form */}
      <form
        onSubmit={(e) => void handleAddAndShare(e)}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0A0F1A]">
            <Plus className="h-4 w-4 text-[#1D4ED8]" />
            Share External Meeting Recording Link with Customer
          </div>
          <span className="text-[11px] text-slate-500">
            Zoom Cloud · Microsoft Teams · Google Drive · Loom
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Recording Title *
            </label>
            <input
              required
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Technical Architecture Review Recording"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Recording Link (URL) *
            </label>
            <input
              required
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://drive.google.com/file/d/... or https://zoom.us/rec/..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Relevant Customer (Client) *
            </label>
            <select
              required
              value={newClientId}
              onChange={(e) => setNewClientId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} ({c.email})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Platform / Source
            </label>
            <input
              type="text"
              value={newPlatformLabel}
              onChange={(e) => setNewPlatformLabel(e.target.value)}
              placeholder="Zoom Cloud Recording"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Candidate Profile ID (Optional)
            </label>
            <input
              type="text"
              value={newProfileCode}
              onChange={(e) => setNewProfileCode(e.target.value)}
              placeholder="e.g. VC-IT-020"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Notes for Client (Optional)
            </label>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="e.g. Recording of Tuesday sync & Q&A"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submittingNew || clients.length === 0}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-5 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50 transition"
        >
          <Share2 className="h-3.5 w-3.5" />
          {submittingNew ? "Sharing..." : "Save & Share Recording with Client"}
        </button>
      </form>

      {/* Search + Recording List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
            All Recording Links ({filteredRecordings.length})
          </h3>
          <div className="relative w-full sm:w-72">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, client, VC-IT-..."
              className="w-full rounded-xl border border-slate-300 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>

        {loading && recordings.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            Loading meeting &amp; AI interview recordings...
          </p>
        ) : filteredRecordings.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            No meeting recordings found yet. Recorded AI interviews and Google Drive folder files will appear here automatically.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredRecordings.map((rec) => {
              const selectedClientId = selectedClientByRec[rec.id] || rec.defaultClientId || "";
              const alreadySharedToSelected = rec.sharedWith.find(
                (s) => s.clientId === selectedClientId
              );
              const openLink = rec.driveFileUrl || rec.recordingUrl;

              return (
                <div
                  key={rec.id}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-[240px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#0A192F] text-white px-2.5 py-0.5 text-[10px] font-bold">
                          {rec.platformLabel}
                        </span>
                        {rec.profileCode && (
                          <span className="font-mono font-bold bg-sky-100 text-[#1D4ED8] px-2 py-0.5 rounded text-[10px]">
                            {rec.profileCode}
                          </span>
                        )}
                        {rec.defaultClientName && (
                          <span className="rounded-full bg-slate-200 text-slate-800 px-2.5 py-0.5 text-[10px] font-semibold">
                            Client: {rec.defaultClientName}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-500">
                          {new Date(rec.createdAt).toLocaleString()}
                        </span>
                        {rec.driveFileUrl ? (
                          <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                            Saved in Google Drive ✓
                          </span>
                        ) : rec.driveUploadStatus ? (
                          <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                            {rec.driveUploadStatus === "NEEDS_DRIVE_CREDENTIALS"
                              ? "Local Copy · Needs Drive Connect"
                              : `Local Copy (${rec.driveUploadStatus})`}
                          </span>
                        ) : null}
                      </div>

                      <div className="font-bold text-[#0A0F1A] text-sm">{rec.title}</div>
                      {rec.driveUploadError && !rec.driveFileUrl && (
                        <div className="text-[11px] text-amber-800">{rec.driveUploadError}</div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-semibold text-slate-600">Recording Link:</span>
                        <a
                          href={openLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[#1D4ED8] underline break-all"
                        >
                          {openLink}
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(openLink);
                            notify(`Copied recording link: ${openLink}`);
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-[#0A192F]"
                        >
                          <Copy className="h-3 w-3" />
                          Copy
                        </button>
                      </div>

                      {rec.sharedWith.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {rec.sharedWith.map((s) => (
                            <span
                              key={s.id}
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Shared with {s.clientCompanyName || "Client"} ·{" "}
                              {new Date(s.sharedAt).toLocaleDateString()}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-1.5">
                      <a
                        href={openLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A] transition"
                      >
                        Open Recording
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      {rec.interviewToken && !rec.driveFileUrl && (
                        <button
                          type="button"
                          disabled={syncingDriveId === rec.id}
                          onClick={() => void handleSaveRecordingToDrive(rec)}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-600 bg-emerald-50 px-3.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-600 hover:text-white disabled:opacity-50 transition"
                        >
                          <Upload className="h-3 w-3" />
                          {syncingDriveId === rec.id
                            ? "Saving to Drive..."
                            : "Save Video to Google Drive →"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Share with Relevant Client Controls */}
                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                    <select
                      value={selectedClientId}
                      onChange={(e) =>
                        setSelectedClientByRec((prev) => ({ ...prev, [rec.id]: e.target.value }))
                      }
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs min-w-[220px]"
                    >
                      <option value="">-- Select Relevant Customer --</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName} ({c.email})
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={notesByRec[rec.id] || ""}
                      onChange={(e) =>
                        setNotesByRec((prev) => ({ ...prev, [rec.id]: e.target.value }))
                      }
                      placeholder="Optional note to customer..."
                      className="flex-1 min-w-[180px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />

                    <button
                      type="button"
                      disabled={sharingId === rec.id || !selectedClientId}
                      onClick={() => void handleShareRecording(rec)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold text-white transition disabled:opacity-50 ${
                        alreadySharedToSelected
                          ? "bg-emerald-600 hover:bg-emerald-700"
                          : "bg-[#1D4ED8] hover:bg-[#0A192F]"
                      }`}
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      {sharingId === rec.id
                        ? "Sharing..."
                        : alreadySharedToSelected
                          ? "Shared with Client ✓ (Share Again)"
                          : "Share with Client"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

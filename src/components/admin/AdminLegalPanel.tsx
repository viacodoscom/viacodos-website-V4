"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Plus, FileSignature, History, ExternalLink, Copy, FileEdit } from "lucide-react";
import { RichTextEditor } from "@/components/RichTextEditor";
import { VersionHistoryModal } from "./AdminCmsPanels";

export function AdminLegalPanel({
  types,
  documents,
  signatureRequests,
  clients = [],
  engineers = [],
  onReload,
  notify,
}: {
  types: any[];
  documents: any[];
  signatureRequests: any[];
  clients?: any[];
  engineers?: any[];
  onReload: () => void;
  notify: (msg: string) => void;
}) {
  // New document type form
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypePublic, setNewTypePublic] = useState(true);
  const [newTypeTemplate, setNewTypeTemplate] = useState(false);

  // Edit / Create legal document
  const [editingDoc, setEditingDoc] = useState<any | null>(null);
  const [versionTarget, setVersionTarget] = useState<{ id: string; title: string } | null>(null);

  // E-Sign Link Generator (for ALL agreements: Client NDA/MSA/SOW + Engineer Employment Contract)
  const [recipientKind, setRecipientKind] = useState<"CLIENT" | "ENGINEER">("CLIENT");
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedEngineerTalentId, setSelectedEngineerTalentId] = useState("");
  const [signDocId, setSignDocId] = useState<string>(
    documents.find((d) => d.isTemplate)?.id || documents[0]?.id || ""
  );
  const [signClientName, setSignClientName] = useState("");
  const [signClientEmail, setSignClientEmail] = useState("");
  const [signClientCompany, setSignClientCompany] = useState("");
  const [signRoleTitle, setSignRoleTitle] = useState("");
  const [signProfileCode, setSignProfileCode] = useState("");
  const [signRateUsd, setSignRateUsd] = useState("");
  const [signCustomOpen, setSignCustomOpen] = useState(true);
  const [signCustomTitle, setSignCustomTitle] = useState<string>(() => {
    const first = documents.find((d) => d.isTemplate) || documents[0];
    return first?.title || "";
  });
  const [signCustomHtml, setSignCustomHtml] = useState<string>(() => {
    const first = documents.find((d) => d.isTemplate) || documents[0];
    return first?.contentHtml || "";
  });
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);

  // Edit existing unsigned SignatureRequest before signing
  const [editingSigReq, setEditingSigReq] = useState<{
    id: string;
    documentTitle: string;
    renderedHtml: string;
    clientName: string;
    clientEmail: string;
    resendEmail: boolean;
  } | null>(null);
  const [savingSigReq, setSavingSigReq] = useState(false);

  const handleCreateType = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/legal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_TYPE",
        name: newTypeName,
        isPublicPolicy: newTypePublic,
        isPrivateTemplate: newTypeTemplate,
      }),
    });
    if (res.ok) {
      setNewTypeName("");
      notify("Created new legal document type.");
      onReload();
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/legal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "SAVE_DOC",
        ...editingDoc,
      }),
    });
    if (res.ok) {
      notify(`Saved legal document "${editingDoc.title}" v${editingDoc.version}`);
      setEditingDoc(null);
      onReload();
    }
  };

  const syncDraftFromDocId = (docId: string) => {
    const selectedDoc = documents.find((d) => d.id === docId) || documents[0];
    if (!selectedDoc) return;
    setSignDocId(selectedDoc.id);
    setSignCustomTitle(selectedDoc.title || "");
    setSignCustomHtml(selectedDoc.contentHtml || "");
    const slug = String(selectedDoc.slug || "").toLowerCase();
    if (slug.includes("employment")) {
      setRecipientKind("ENGINEER");
    } else if (
      slug.includes("nda") ||
      slug.includes("master-service") ||
      slug.includes("sow")
    ) {
      setRecipientKind("CLIENT");
    }
  };

  const openCustomSignDraft = () => {
    syncDraftFromDocId(signDocId);
    setSignCustomOpen(true);
  };

  const handleGenerateSignLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/legal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "GENERATE_SIGN_LINK",
        documentId: signDocId,
        recipientKind,
        clientId: recipientKind === "CLIENT" ? selectedClientId || undefined : undefined,
        talentId: recipientKind === "ENGINEER" ? selectedEngineerTalentId || undefined : undefined,
        clientName: signClientName,
        clientEmail: signClientEmail,
        clientCompany: signClientCompany,
        roleTitle: signRoleTitle || undefined,
        profileCode: signProfileCode || undefined,
        monthlyRateUsd: signRateUsd || undefined,
        customTitle: signCustomOpen && signCustomTitle.trim() ? signCustomTitle.trim() : undefined,
        customHtml: signCustomOpen && signCustomHtml.trim() ? signCustomHtml : undefined,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setGeneratedUrl(d.signUrl);
      setSignClientName("");
      setSignClientEmail("");
      setSignClientCompany("");
      setSelectedClientId("");
      setSelectedEngineerTalentId("");
      notify(
        `Generated & sent ${recipientKind === "ENGINEER" ? "Engineer" : "Client"} e-sign link.`
      );
      onReload();
    } else {
      notify(d.error || "Failed to generate signing link.");
    }
  };

  const handleSaveSigReqEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSigReq) return;
    setSavingSigReq(true);
    try {
      const res = await fetch("/api/admin/legal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_SIGNATURE_REQUEST",
          signatureId: editingSigReq.id,
          documentTitle: editingSigReq.documentTitle,
          renderedHtml: editingSigReq.renderedHtml,
          resendEmail: editingSigReq.resendEmail,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        notify(`Saved updates to "${editingSigReq.documentTitle}"${editingSigReq.resendEmail ? " and emailed recipient" : ""}.`);
        setEditingSigReq(null);
        onReload();
      } else {
        notify(data.error || "Failed to update contract.");
      }
    } finally {
      setSavingSigReq(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 1. Unlimited Legal Document Types + Generate Client Signing Link */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreateType}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3"
        >
          <div className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
            Add Unlimited Legal Document Type
          </div>
          <input
            required
            value={newTypeName}
            onChange={(e) => setNewTypeName(e.target.value)}
            placeholder="e.g. IP Assignment Agreement, Vendor DPA"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={newTypePublic}
                onChange={(e) => setNewTypePublic(e.target.checked)}
              />
              Public Policy
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={newTypeTemplate}
                onChange={(e) => setNewTypeTemplate(e.target.checked)}
              />
              Private Agreement Template
            </label>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add Document Type
          </button>
        </form>

        {/* Generate & Edit Contract (Client NDA/MSA/SOW + Engineer Employment Contract) */}
        <form
          onSubmit={handleGenerateSignLink}
          className="rounded-2xl border border-[#0A192F]/20 bg-[#F8FAFC] p-6 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0A192F]">
              <FileSignature className="h-4 w-4 text-[#1D4ED8]" />
              Edit &amp; Send Agreement (Client &amp; Engineer)
            </div>
            <div className="inline-flex rounded-full border border-slate-300 bg-white p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setRecipientKind("CLIENT");
                  setSelectedEngineerTalentId("");
                }}
                className={`rounded-full px-3 py-1 transition ${
                  recipientKind === "CLIENT" ? "bg-[#0A192F] text-white" : "text-slate-600"
                }`}
              >
                Client
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecipientKind("ENGINEER");
                  setSelectedClientId("");
                  const empDoc = documents.find((d) =>
                    String(d.slug || "").toLowerCase().includes("employment")
                  );
                  if (empDoc) syncDraftFromDocId(empDoc.id);
                }}
                className={`rounded-full px-3 py-1 transition ${
                  recipientKind === "ENGINEER" ? "bg-indigo-700 text-white" : "text-slate-600"
                }`}
              >
                Engineer / Employee
              </button>
            </div>
          </div>

          {/* Quick-Select All Canonical Agreements (NDA, MSA, SOW, Engineer Employment Contract) */}
          <div className="flex flex-wrap gap-1.5">
            {documents
              .filter((d) => d.isTemplate)
              .map((d) => {
                const isEng = String(d.slug || "").toLowerCase().includes("employment");
                const isSelected = signDocId === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      syncDraftFromDocId(d.id);
                      setSignCustomOpen(true);
                    }}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition border ${
                      isSelected
                        ? isEng
                          ? "border-indigo-700 bg-indigo-700 text-white"
                          : "border-[#0A192F] bg-[#0A192F] text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {isEng ? "Engineer: " : "Client: "}
                    {d.title}
                  </button>
                );
              })}
          </div>

          <select
            value={signDocId}
            onChange={(e) => syncDraftFromDocId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
          >
            {documents.map((d) => {
              const isEng = String(d.slug || "").toLowerCase().includes("employment");
              return (
                <option key={d.id} value={d.id}>
                  [{isEng ? "ENGINEER CONTRACT" : d.isTemplate ? "CLIENT / TEMPLATE" : "PUBLIC"}] {d.title} (v{d.version})
                </option>
              );
            })}
          </select>

          {recipientKind === "CLIENT" && clients.length > 0 && (
            <select
              value={selectedClientId}
              onChange={(e) => {
                const cid = e.target.value;
                setSelectedClientId(cid);
                const found = clients.find((c) => c.id === cid);
                if (found) {
                  setSignClientName(found.name || "");
                  setSignClientEmail(found.email || "");
                  setSignClientCompany(found.companyName || "");
                }
              }}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">-- Optional: Quick-fill from Registered Client --</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} — {c.name} ({c.email})
                </option>
              ))}
            </select>
          )}

          {recipientKind === "ENGINEER" && engineers.length > 0 && (
            <select
              value={selectedEngineerTalentId}
              onChange={(e) => {
                const tid = e.target.value;
                setSelectedEngineerTalentId(tid);
                const found = engineers.find((eng) => eng.talentId === tid);
                if (found) {
                  setSignClientName(found.name || "");
                  setSignClientEmail(found.email || "");
                  setSignClientCompany(`${found.profileCode} · Via Codos Engineering`);
                  setSignProfileCode(found.profileCode || "");
                  setSignRoleTitle(found.roleTitle || "");
                }
              }}
              className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">-- Optional: Quick-fill from Active Engineer / Employee --</option>
              {engineers.map((eng) => (
                <option key={eng.talentId} value={eng.talentId}>
                  {eng.profileCode} — {eng.name} ({eng.email})
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              required
              value={signClientName}
              onChange={(e) => setSignClientName(e.target.value)}
              placeholder={recipientKind === "ENGINEER" ? "Engineer / Employee Name *" : "Client Name *"}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              required
              type="email"
              value={signClientEmail}
              onChange={(e) => setSignClientEmail(e.target.value)}
              placeholder={recipientKind === "ENGINEER" ? "Engineer Email *" : "Client Email *"}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              value={signClientCompany}
              onChange={(e) => setSignClientCompany(e.target.value)}
              placeholder={recipientKind === "ENGINEER" ? "Profile / Department" : "Company"}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              value={signProfileCode}
              onChange={(e) => setSignProfileCode(e.target.value)}
              placeholder="Profile Code (e.g. VC-IT-681)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              value={signRoleTitle}
              onChange={(e) => setSignRoleTitle(e.target.value)}
              placeholder="Role Title"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              value={signRateUsd}
              onChange={(e) => setSignRateUsd(e.target.value)}
              placeholder="Agreed Rate ($ USD)"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCustomSignDraft}
              className="inline-flex items-center gap-1 rounded-full border border-[#0A192F] bg-white px-4 py-2 text-xs font-bold text-[#0A192F] hover:bg-slate-100"
            >
              <FileEdit className="h-3.5 w-3.5" />
              {signCustomOpen ? "Reload Template Draft" : "Edit Contract Content Before Sending"}
            </button>
            <button
              type="submit"
              className="rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A]"
            >
              Send {recipientKind === "ENGINEER" ? "Engineer" : "Client"} Signing Link
            </button>
          </div>
          {signCustomOpen && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#0A192F]">
                <span>
                  Editing Selected Agreement ({recipientKind === "ENGINEER" ? "Engineer / Employee" : "Client"} Contract)
                </span>
                <button
                  type="button"
                  onClick={() => setSignCustomOpen(false)}
                  className="text-slate-500 hover:underline"
                >
                  Hide Editor
                </button>
              </div>
              <input
                value={signCustomTitle}
                onChange={(e) => setSignCustomTitle(e.target.value)}
                placeholder="Custom Contract Title"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
              />
              <RichTextEditor value={signCustomHtml} onChange={setSignCustomHtml} />
            </div>
          )}
          {generatedUrl && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs flex items-center justify-between gap-2">
              <Link href={generatedUrl} target="_blank" className="font-mono font-bold text-emerald-800 underline truncate">
                {generatedUrl}
              </Link>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(window.location.origin + generatedUrl)}
                className="inline-flex items-center gap-1 text-emerald-800 font-semibold shrink-0"
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
            </div>
          )}
        </form>
      </div>

      {/* 2. Legal Document Editor or List */}
      {editingDoc ? (
        <form
          onSubmit={handleSaveDoc}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b pb-3">
            <h3 className="font-heading text-lg font-bold">
              {editingDoc.id ? `Edit: ${editingDoc.title}` : "Create New Legal Document"}
            </h3>
            <button
              type="button"
              onClick={() => setEditingDoc(null)}
              className="text-xs text-slate-500"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Document Title *</label>
              <input
                required
                value={editingDoc.title}
                onChange={(e) => setEditingDoc({ ...editingDoc, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Document Type *</label>
              <select
                value={editingDoc.typeId}
                onChange={(e) => setEditingDoc({ ...editingDoc, typeId: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Version &amp; Status</label>
              <div className="flex gap-1.5">
                <input
                  value={editingDoc.version}
                  onChange={(e) => setEditingDoc({ ...editingDoc, version: e.target.value })}
                  placeholder="1.0"
                  className="w-20 rounded-xl border border-slate-300 px-2.5 py-2 text-sm"
                />
                <select
                  value={editingDoc.status}
                  onChange={(e) => setEditingDoc({ ...editingDoc, status: e.target.value })}
                  className="flex-1 rounded-xl border border-slate-300 px-2 py-2 text-xs font-semibold"
                >
                  <option value="PUBLISHED">PUBLISHED</option>
                  <option value="DRAFT">DRAFT</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div>
              <label className="block text-xs font-semibold mb-1">Effective Date</label>
              <input
                type="date"
                value={
                  editingDoc.effectiveDate
                    ? new Date(editingDoc.effectiveDate).toISOString().slice(0, 10)
                    : new Date().toISOString().slice(0, 10)
                }
                onChange={(e) => setEditingDoc({ ...editingDoc, effectiveDate: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold pt-4">
              <input
                type="checkbox"
                checked={Boolean(editingDoc.isPublic)}
                onChange={(e) => setEditingDoc({ ...editingDoc, isPublic: e.target.checked })}
              />
              Publish Publicly at /legal/[slug]
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold pt-4">
              <input
                type="checkbox"
                checked={Boolean(editingDoc.isTemplate)}
                onChange={(e) => setEditingDoc({ ...editingDoc, isTemplate: e.target.checked })}
              />
              Private E-Sign Template Library
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Document Content</label>
            <RichTextEditor
              value={editingDoc.contentHtml}
              onChange={(v) => setEditingDoc({ ...editingDoc, contentHtml: v })}
            />
          </div>

          <button
            type="submit"
            className="rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white"
          >
            Save Legal Record &amp; Version
          </button>
        </form>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
              Public Policies &amp; Private Template Library ({documents.length})
            </h3>
            <button
              type="button"
              onClick={() =>
                setEditingDoc({
                  typeId: types[0]?.id || "",
                  title: "",
                  version: "1.0",
                  effectiveDate: new Date().toISOString().slice(0, 10),
                  contentHtml: "<h2>Agreement Terms</h2><p></p>",
                  status: "PUBLISHED",
                  isPublic: false,
                  isTemplate: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> New Legal Document / Template
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {documents.map((d) => (
              <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-[#0A0F1A]">{d.title}</span>
                    <span className="font-mono text-[11px] text-slate-500">v{d.version}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        d.isTemplate
                          ? "bg-indigo-100 text-indigo-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {d.isTemplate ? "PRIVATE TEMPLATE" : "PUBLIC POLICY"}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Type: {d.type?.name} · Effective {new Date(d.effectiveDate).toLocaleDateString()} ·{" "}
                    {d.status}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVersionTarget({ id: d.id, title: d.title })}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600"
                    title="Version History & Rollback"
                  >
                    <History className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDoc(d)}
                    className="rounded-full bg-[#0A192F] px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Active & Signed E-Sign Requests */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
        <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
          E-Signature Dispatch &amp; Signed PDFs ({signatureRequests.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {signatureRequests.map((s) => {
            const isEngContract =
              String(s.createdBy || "").startsWith("engineer-engagement:") ||
              String(s.createdBy || "").startsWith("careers-registration:");
            return (
            <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isEngContract
                        ? "bg-indigo-100 text-indigo-800"
                        : "bg-sky-100 text-[#1D4ED8]"
                    }`}
                  >
                    {isEngContract ? "ENGINEER / EMPLOYEE" : "CLIENT"}
                  </span>
                  <span className="font-bold text-[#0A0F1A]">
                    {s.documentTitle} — {s.clientName} ({s.clientEmail})
                  </span>
                </div>
                <div className="text-slate-500 mt-0.5">
                  Status: <strong>{s.status}</strong>{" "}
                  {s.signedAt && `· Signed ${new Date(s.signedAt).toLocaleString()}`}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {s.status !== "SIGNED" && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingSigReq({
                        id: s.id,
                        documentTitle: s.documentTitle,
                        renderedHtml: s.renderedHtml,
                        clientName: s.clientName,
                        clientEmail: s.clientEmail,
                        resendEmail: false,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-3 py-1.5 font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <FileEdit className="h-3 w-3" /> Edit Contract
                  </button>
                )}
                <Link
                  href={`/sign/${s.token}`}
                  target="_blank"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1.5 font-semibold"
                >
                  Open Link <ExternalLink className="h-3 w-3" />
                </Link>
                {s.signedPdfPath && (
                  <a
                    href={`/api/sign/${s.token}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-emerald-700 px-3 py-1.5 font-bold text-white"
                  >
                    Signed PDF
                  </a>
                )}
              </div>
            </div>
            );
          })}
        </div>
      </div>

      {editingSigReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveSigReqEdit}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Edit Dispatched Contract (Unsigned)
                </div>
                <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                  {editingSigReq.clientName} ({editingSigReq.clientEmail})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSigReq(null)}
                className="text-slate-500 hover:text-slate-800 font-semibold"
              >
                Close
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Contract Title</label>
              <input
                required
                value={editingSigReq.documentTitle}
                onChange={(e) =>
                  setEditingSigReq({ ...editingSigReq, documentTitle: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1">Contract Content</label>
              <RichTextEditor
                value={editingSigReq.renderedHtml}
                onChange={(html) =>
                  setEditingSigReq({ ...editingSigReq, renderedHtml: html })
                }
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={editingSigReq.resendEmail}
                onChange={(e) =>
                  setEditingSigReq({ ...editingSigReq, resendEmail: e.target.checked })
                }
              />
              Re-send email notification to {editingSigReq.clientEmail} with signing link
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSigReq(null)}
                className="rounded-full border border-slate-300 px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSigReq}
                className="rounded-full bg-[#0A192F] px-5 py-2 font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {savingSigReq ? "Saving..." : "Save Contract Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {versionTarget && (
        <VersionHistoryModal
          entityType="LegalDocument"
          entityId={versionTarget.id}
          title={versionTarget.title}
          onClose={() => setVersionTarget(null)}
          onRolledBack={onReload}
        />
      )}
    </div>
  );
}


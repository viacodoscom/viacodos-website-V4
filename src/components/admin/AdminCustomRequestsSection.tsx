"use client";

import React, { useState } from "react";
import { FileText, Mail, Phone, Building2 } from "lucide-react";
import { sanitizePhoneInput } from "@/lib/sanitize";

const DOMAIN_OPTIONS = [
  "Software Engineering",
  "AI, ML & Data",
  "Cloud, DevOps & Cybersecurity",
  "Enterprise ERP / Mainframe",
  "UI/UX & Product Design",
  "Finance & Accounting",
  "Operations & Management",
  "Digital Marketing & Growth",
];

const MODEL_OPTIONS = [
  "Dedicated Full-Time",
  "Fractional",
  "Pod",
  "Project",
  "Task Unit",
];

/** Single un-promoted Custom Client Request row inside Profile Requests & 6-Stage Pipeline. */
export function CustomInquiryCard({
  inq,
  onUpdateStatus,
  onOpenSendCustomCv,
}: {
  inq: any;
  onUpdateStatus: (inquiryId: string, status: string) => Promise<void>;
  onOpenSendCustomCv: (inquiry: any) => void;
}) {
  return (
    <div className="py-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4 text-xs">
      <div className="space-y-2 flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-bold bg-[#1D4ED8]/10 text-[#1D4ED8] px-2.5 py-0.5 rounded">
            {inq.referenceCode}
          </span>
          <strong className="text-sm text-[#0A0F1A]">{inq.name}</strong>
          {inq.company && (
            <span className="inline-flex items-center gap-1 text-slate-600 font-semibold">
              <Building2 className="h-3.5 w-3.5 text-slate-400" />
              {inq.company}
            </span>
          )}
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              inq.engagementModel === "PROJECT_BASED"
                ? "bg-amber-100 text-amber-900 border border-amber-200"
                : "bg-indigo-100 text-indigo-800"
            }`}
          >
            {inq.engagementModel === "PROJECT_BASED" ? "Project Quote" : "Custom Request"}
          </span>
          {inq.engagementModel && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-[#0A192F]">
              {inq.engagementModel}
            </span>
          )}
          {inq.ndaRequired && (
            <span className="rounded-full bg-indigo-50 text-indigo-700 px-2 py-0.5 text-[10px] font-bold">
              Mutual NDA
            </span>
          )}
          {inq.matchedClientId ? (
            <span className="rounded-full bg-emerald-50 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
              Client Account ({inq.matchedClientVerification || "LINKED"})
            </span>
          ) : (
            <span className="rounded-full bg-amber-50 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
              Auto-Creates Portal on CV Release
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Mail className="h-3 w-3 text-slate-400" />
            {inq.email}
          </span>
          {inq.phone && (
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3 w-3 text-slate-400" />
              {inq.phone}
            </span>
          )}
          <span className="text-slate-400">
            {new Date(inq.createdAt).toLocaleString()}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-3 text-[11px]">
          <div>
            <span className="text-slate-400 block">Domain / Role</span>
            <strong className="text-[#0A0F1A]">
              {inq.domain || "General"} · {inq.roleNeeded || inq.serviceLine}
            </strong>
          </div>
          <div>
            <span className="text-slate-400 block">Headcount / Stack</span>
            <strong className="text-[#0A0F1A]">
              {inq.engagementModel?.includes("Task Unit")
                ? `${inq.headcount} Task Units`
                : `${inq.headcount} Specialist(s)`}
              {inq.skillsText ? ` · ${inq.skillsText}` : ""}
            </strong>
          </div>
          <div>
            <span className="text-slate-400 block">Timeline</span>
            <strong className="text-[#0A0F1A]">{inq.timeline || "Flexible"}</strong>
          </div>
          <div>
            <span className="text-slate-400 block">Timezone Overlap</span>
            <strong className="text-[#0A0F1A]">
              {inq.timezoneOverlap || "Standard Overlap"}
            </strong>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-700 whitespace-pre-wrap">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
            Project Scope &amp; Technical Requirements
          </span>
          {inq.message}
        </div>
      </div>

      <div className="flex flex-wrap lg:flex-col items-stretch lg:items-end gap-2 shrink-0">
        <select
          value={inq.status}
          onChange={(e) => onUpdateStatus(inq.id, e.target.value)}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-semibold bg-white"
        >
          <option value="NEW">NEW</option>
          <option value="CONTACTED">CONTACTED</option>
          <option value="QUALIFIED">QUALIFIED</option>
          <option value="IN_PIPELINE">IN_PIPELINE</option>
          <option value="CLOSED">CLOSED</option>
        </select>
        <button
          type="button"
          onClick={() => onOpenSendCustomCv(inq)}
          className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 font-bold text-white hover:bg-[#0A192F] transition"
        >
          <FileText className="h-3.5 w-3.5" />
          {inq.engagementModel === "PROJECT_BASED"
            ? "Approve & Release CV + Project Plan →"
            : "Customize & Send Custom CV →"}
        </button>
      </div>
    </div>
  );
}

/** Modal for Admin to manually add a Custom Client Request directly inside Client Pipeline. */
export function AddCustomRequestModal({
  clients,
  onClose,
  onReload,
  notify,
  onCreatedOpenCustomCv,
}: {
  clients: any[];
  onClose: () => void;
  onReload: () => void;
  notify: (msg: string) => void;
  onCreatedOpenCustomCv: (inquiry: any) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    company: "",
    phone: "",
    domain: "Software Engineering",
    engagementModel: "Dedicated Full-Time",
    headcount: 1,
    roleNeeded: "",
    skillsText: "",
    timeline: "Immediate (1–2 weeks)",
    timezoneOverlap: "4–8 Hours UK / EU / US Overlap",
    message: "",
    ndaRequired: true,
  });

  const handlePrefillClient = (clientId: string) => {
    setSelectedClientId(clientId);
    const c = clients.find((item) => item.id === clientId);
    if (!c) return;
    setForm((prev) => ({
      ...prev,
      name: c.name || prev.name,
      email: c.email || prev.email,
      company: c.companyName || prev.company,
      phone: c.phone || prev.phone,
    }));
  };

  const submitCustomRequest = async (andOpenCustomCv: boolean) => {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_CUSTOM_REQUEST",
          ...form,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to add custom request.");
        return;
      }
      notify(`Added Custom Request ${data.inquiry?.referenceCode || ""}.`);
      const created = data.inquiry;
      onClose();
      await onReload();
      if (andOpenCustomCv && created) {
        onCreatedOpenCustomCv({
          ...created,
          linkedRequests: [],
          matchedClientId: selectedClientId || null,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs">
        <div className="flex items-start justify-between border-b border-slate-200 pb-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
              Client Pipeline — New Custom Request
            </div>
            <h3 className="font-heading text-lg font-extrabold text-[#0A0F1A]">
              Add Custom Client Request
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600"
          >
            Close
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-700 font-semibold">
            {error}
          </div>
        )}

        {clients.length > 0 && (
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Optional: Pre-fill from Registered Client Account
            </label>
            <select
              value={selectedClientId}
              onChange={(e) => handlePrefillClient(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="">-- Enter client details manually --</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} — {c.name} ({c.email})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Work Email *</label>
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Company Name</label>
            <input
              value={form.company}
              onChange={(e) => setForm({ ...form, company: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Phone / WhatsApp</label>
            <input
              value={form.phone}
              onChange={(e) =>
                setForm({ ...form, phone: sanitizePhoneInput(e.target.value, true) })
              }
              placeholder="+94 77 123 4567"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Primary Domain</label>
            <select
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
            >
              {DOMAIN_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Engagement Model</label>
            <select
              value={form.engagementModel}
              onChange={(e) => setForm({ ...form, engagementModel: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
            >
              {MODEL_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Headcount Needed</label>
            <input
              type="number"
              min={1}
              max={50}
              value={form.headcount}
              onChange={(e) => setForm({ ...form, headcount: Number(e.target.value || 1) })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Target Role Title(s)</label>
            <input
              value={form.roleNeeded}
              onChange={(e) => setForm({ ...form, roleNeeded: e.target.value })}
              placeholder="e.g. Senior Next.js Engineer"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Required Skills &amp; Stack
            </label>
            <input
              value={form.skillsText}
              onChange={(e) => setForm({ ...form, skillsText: e.target.value })}
              placeholder="TypeScript, AWS, PostgreSQL"
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Start Timeline</label>
            <input
              value={form.timeline}
              onChange={(e) => setForm({ ...form, timeline: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Timezone Overlap</label>
            <input
              value={form.timezoneOverlap}
              onChange={(e) => setForm({ ...form, timezoneOverlap: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Project Scope &amp; Technical Requirements *
          </label>
          <textarea
            required
            rows={4}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            placeholder="Describe client architecture, deliverables, and specialist criteria..."
            className="w-full rounded-xl border border-slate-300 p-3"
          />
        </div>

        <label className="inline-flex items-center gap-2 font-semibold text-[#0A0F1A] cursor-pointer">
          <input
            type="checkbox"
            checked={form.ndaRequired}
            onChange={(e) => setForm({ ...form, ndaRequired: e.target.checked })}
            className="h-4 w-4 accent-[#1D4ED8]"
          />
          Mutual NDA Required prior to discovery
        </label>

        <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 px-4 py-2 font-semibold text-slate-600"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submitCustomRequest(false)}
            className="rounded-full border border-[#0A192F] px-4 py-2 font-bold text-[#0A192F] hover:bg-slate-100 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Custom Request"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submitCustomRequest(true)}
            className="rounded-full bg-[#1D4ED8] px-5 py-2 font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save & Customize Custom CV →"}
          </button>
        </div>
      </div>
    </div>
  );
}

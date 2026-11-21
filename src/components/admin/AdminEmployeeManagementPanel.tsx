"use client";

import React, { useMemo, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";

export function AdminEmployeeManagementPanel({
  engineers = [],
  onReload,
  notify,
}: {
  engineers?: any[];
  onReload?: () => void;
  notify?: (msg: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [placementFilter, setPlacementFilter] = useState<"ALL" | "AVAILABLE" | "PLACED">("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [uploadingTalentId, setUploadingTalentId] = useState<string | null>(null);
  const [releasingTalentId, setReleasingTalentId] = useState<string | null>(null);
  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const handleUploadEngineerCv = async (talentId: string, profileCode: string, file: File) => {
    setUploadingTalentId(talentId);
    try {
      const fd = new FormData();
      fd.append("cvFile", file);
      const res = await fetch(`/api/admin/engineers/${talentId}/cv`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok) {
        notify?.(`Uploaded CV "${data.cvOriginalName}" for ${profileCode}.`);
        onReload?.();
      } else {
        notify?.(data.error || "Failed to upload engineer CV.");
      }
    } finally {
      setUploadingTalentId(null);
    }
  };

  const handleReleaseEngineer = async (talentId: string, profileCode: string, name?: string) => {
    if (
      !window.confirm(
        `Release engineer "${profileCode}${name ? ` (${name})` : ""}" back to the Available Bench? Active billing cycles will pause and new clients will be able to request this engineer again.`
      )
    ) {
      return;
    }
    setReleasingTalentId(talentId);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RELEASE_ENGINEER", talentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify?.(`Released ${profileCode} — now Available for new client requests again.`);
        onReload?.();
      } else {
        notify?.(data.error || "Failed to release engineer.");
      }
    } finally {
      setReleasingTalentId(null);
    }
  };

  const handleDeleteEngineer = async (talentId: string, profileCode: string, name?: string) => {
    if (
      !window.confirm(
        `Permanently delete engineer "${profileCode}${name ? ` (${name})` : ""}"? This removes their profile, portal credentials, tasks, linked application, and pipeline requests.`
      )
    ) {
      return;
    }
    const res = await fetch("/api/admin/engineers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DELETE_ENGINEER", talentId }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      notify?.(`Deleted engineer ${profileCode}.`);
      onReload?.();
    } else {
      notify?.(d.error || "Failed to delete engineer.");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return engineers.filter((eng) => {
      if (placementFilter !== "ALL" && eng.placementStatus !== placementFilter) return false;
      if (!q) return true;
      const skillsText = Array.isArray(eng.skills) ? eng.skills.join(" ") : "";
      return (
        String(eng.profileCode || "").toLowerCase().includes(q) ||
        String(eng.name || "").toLowerCase().includes(q) ||
        String(eng.email || "").toLowerCase().includes(q) ||
        String(eng.roleTitle || "").toLowerCase().includes(q) ||
        String(eng.domainName || "").toLowerCase().includes(q) ||
        skillsText.toLowerCase().includes(q)
      );
    });
  }, [engineers, placementFilter, search]);

  return (
    <div className="space-y-6">
      {/* KPI Header */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Engineers
          </div>
          <div className="font-heading text-2xl font-extrabold text-[#0A192F] mt-1">
            {engineers.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Active Portal Logins
          </div>
          <div className="font-heading text-2xl font-extrabold text-emerald-700 mt-1">
            {engineers.filter((e) => e.portalStatus === "ACTIVE").length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Placed with Clients
          </div>
          <div className="font-heading text-2xl font-extrabold text-[#1D4ED8] mt-1">
            {engineers.filter((e) => e.placementStatus === "PLACED").length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Uploaded CVs on File
          </div>
          <div className="font-heading text-2xl font-extrabold text-[#0A192F] mt-1">
            {engineers.filter((e) => Boolean(e.uploadedCvUrl || e.application?.cvFileUrl)).length}
          </div>
        </div>
      </div>

      {/* Directory */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
              Employee / Engineer Management Directory ({filtered.length})
            </h2>
            <p className="text-xs text-slate-500">
              Full internal personnel details: identity, contacts, NIC/address, portfolio, portal access, signed employment contracts, assignments, tasks, interviews, and submitted CVs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="font-semibold text-slate-600">Report Month:</label>
            <input
              type="month"
              value={reportMonth}
              onChange={(e) => setReportMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
            />
            {(["ALL", "AVAILABLE", "PLACED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPlacementFilter(st)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  placementFilter === st
                    ? "bg-[#0A192F] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by profile code (e.g. VC-IT-104), name, email, domain, role, or skill..."
            className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] pl-9 pr-4 py-2 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            No matching employees or engineers found.
          </p>
        ) : (
          <div className="space-y-4">
            {filtered.map((eng) => {
              const app = eng.application;
              const isExpanded = expandedId === eng.talentId || filtered.length === 1;
              const hasActivePipeline = (eng.assignments || []).some(
                (a: any) => !["REJECTED", "RELEASED"].includes(a.stage)
              );
              const isBusyOrPlaced = eng.placementStatus === "PLACED" || hasActivePipeline;
              return (
                <div
                  key={eng.talentId}
                  className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 space-y-4"
                >
                  {/* Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold bg-[#0A192F] text-white px-2.5 py-0.5 rounded text-xs">
                          {eng.profileCode}
                        </span>
                        <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                          {eng.name}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            eng.portalStatus === "ACTIVE"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          Portal: {eng.portalStatus}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            isBusyOrPlaced
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {eng.placementStatus === "PLACED"
                            ? "ALREADY ASSIGNED (PLACED)"
                            : hasActivePipeline
                              ? "IN ACTIVE PIPELINE"
                              : eng.placementStatus}
                        </span>
                        {isBusyOrPlaced && (
                          <button
                            type="button"
                            disabled={releasingTalentId === eng.talentId}
                            onClick={() =>
                              void handleReleaseEngineer(eng.talentId, eng.profileCode, eng.name)
                            }
                            className="rounded-full border border-amber-600 bg-white px-2.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-50 disabled:opacity-50 transition"
                          >
                            {releasingTalentId === eng.talentId ? "Releasing..." : "Release Engineer"}
                          </button>
                        )}
                        {eng.contractStatus && (
                          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800">
                            Contract: {eng.contractStatus}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#0A0F1A]">
                          <Briefcase className="h-3.5 w-3.5 text-[#1D4ED8]" />
                          {eng.roleTitle} ({eng.domainName})
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          {eng.email}
                        </span>
                        {app?.applicantPhone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-slate-400" />
                            {app.applicantPhone}
                          </span>
                        )}
                        <span>
                          {eng.yearsExperience} yrs exp · ${eng.hourlyRateUsd}/hr · $
                          {Number(eng.monthlyRateUsd || 0).toLocaleString()}/mo ·{" "}
                          {eng.availability}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {(() => {
                        const cvUrl = eng.uploadedCvUrl || app?.cvFileUrl || null;
                        const cvName = eng.uploadedCvName || app?.cvOriginalName || null;
                        const isUploading = uploadingTalentId === eng.talentId;
                        return (
                          <>
                            {cvUrl ? (
                              <>
                                <a
                                  href={`${cvUrl}?inline=1`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-bold text-white hover:bg-[#0A192F] transition"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  View Uploaded CV{cvName ? ` (${cvName})` : ""}
                                </a>
                                <a
                                  href={cvUrl}
                                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-[#0A192F]"
                                  title="Download Uploaded CV File"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </a>
                              </>
                            ) : (
                              <a
                                href={`/api/admin/engineers/${eng.talentId}/cv`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#1D4ED8] bg-white px-3.5 py-1.5 font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white transition"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                View CV (PDF)
                              </a>
                            )}
                            <label className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-[#0A192F] cursor-pointer">
                              <Upload className="h-3.5 w-3.5" />
                              {isUploading ? "Uploading..." : cvUrl ? "Replace CV" : "Upload CV"}
                              <input
                                type="file"
                                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                disabled={isUploading}
                                className="sr-only"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) {
                                    void handleUploadEngineerCv(eng.talentId, eng.profileCode, f);
                                  }
                                  e.target.value = "";
                                }}
                              />
                            </label>
                          </>
                        );
                      })()}
                      {eng.employmentContract?.pdfUrl && (
                        <a
                          href={eng.employmentContract.pdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-white px-3 py-1.5 font-semibold text-indigo-800 hover:bg-indigo-50"
                        >
                          <FileText className="h-3.5 w-3.5" /> Employment Contract
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : eng.talentId)}
                        className="rounded-full border border-[#0A192F] bg-white px-3.5 py-1.5 font-bold text-[#0A192F] hover:bg-[#0A192F] hover:text-white transition"
                      >
                        {isExpanded ? "Hide Details" : "View Full Details"}
                      </button>
                      {isBusyOrPlaced && (
                        <button
                          type="button"
                          disabled={releasingTalentId === eng.talentId}
                          onClick={() =>
                            void handleReleaseEngineer(eng.talentId, eng.profileCode, eng.name)
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-amber-600 bg-amber-50 px-3.5 py-1.5 font-bold text-amber-900 hover:bg-amber-600 hover:text-white disabled:opacity-50 transition"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {releasingTalentId === eng.talentId
                            ? "Releasing..."
                            : "Release to Available"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleDeleteEngineer(eng.talentId, eng.profileCode, eng.name)
                        }
                        className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-white px-3 py-1.5 font-bold text-red-700 hover:bg-red-600 hover:text-white transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </div>

                  {/* Quick Summary Strip */}
                  <div className="flex flex-wrap gap-1.5">
                    {(eng.skills || []).map((skill: string) => (
                      <span
                        key={skill}
                        className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>

                  {/* Expanded Full Record */}
                  {isExpanded && (
                    <div className="space-y-4 pt-3 border-t border-slate-200 text-xs">
                      {/* Identity, HR & Submitted CV Box */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
                          <div className="font-bold text-[#0A192F] uppercase tracking-wider text-[11px] inline-flex items-center gap-1.5">
                            <ShieldCheck className="h-3.5 w-3.5 text-[#1D4ED8]" />
                            Personal, HR &amp; Submitted Application Details
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                            <div>
                              <strong>Full Name:</strong> {eng.name}
                            </div>
                            <div>
                              <strong>Email:</strong> {eng.email}
                            </div>
                            <div>
                              <strong>Phone:</strong> {app?.applicantPhone || "Not on file"}
                            </div>
                            <div>
                              <strong>NIC / Passport:</strong> {app?.nicNumber || "Not on file"}
                            </div>
                            <div>
                              <strong>Country:</strong> {app?.country || "Not specified"}
                            </div>
                            <div className="sm:col-span-2">
                              <strong>Residential Address:</strong>{" "}
                              {app?.residentialAddress || "Not on file"}
                            </div>
                            <div>
                              <strong>Category / Visibility:</strong> {eng.category} (
                              {eng.visibilityFlag})
                            </div>
                            <div>
                              <strong>Expected Monthly Rate:</strong>{" "}
                              {app?.expectedMonthlyRateUsd
                                ? `$${app.expectedMonthlyRateUsd.toLocaleString()}/mo`
                                : `$${Number(eng.monthlyRateUsd || 0).toLocaleString()}/mo`}
                            </div>
                            {app?.linkedinUrl && (
                              <div>
                                <strong>LinkedIn:</strong>{" "}
                                <a
                                  href={app.linkedinUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#1D4ED8] hover:underline inline-flex items-center gap-1 break-all"
                                >
                                  {app.linkedinUrl} <ExternalLink className="h-3 w-3 shrink-0" />
                                </a>
                              </div>
                            )}
                            {app?.githubUrl && (
                              <div>
                                <strong>GitHub:</strong>{" "}
                                <a
                                  href={app.githubUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#1D4ED8] hover:underline inline-flex items-center gap-1 break-all"
                                >
                                  {app.githubUrl} <ExternalLink className="h-3 w-3 shrink-0" />
                                </a>
                              </div>
                            )}
                            {app?.portfolioUrl && !app?.linkedinUrl && !app?.githubUrl && (
                              <div className="sm:col-span-2">
                                <strong>Portfolio / GitHub:</strong>{" "}
                                <a
                                  href={app.portfolioUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                                >
                                  {app.portfolioUrl} <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            )}
                            {app?.screeningNotes && (
                              <div className="sm:col-span-2 text-slate-600">
                                <strong>Screening Notes:</strong> {app.screeningNotes}
                              </div>
                            )}
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">
                              Engineer Uploaded CV:{" "}
                              <strong>
                                {eng.uploadedCvName || app?.cvOriginalName || "None uploaded yet"}
                              </strong>
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              {eng.uploadedCvUrl || app?.cvFileUrl ? (
                                <>
                                  <a
                                    href={`${eng.uploadedCvUrl || app?.cvFileUrl}?inline=1`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
                                  >
                                    <ExternalLink className="h-3 w-3" /> View Uploaded CV
                                  </a>
                                  <a
                                    href={eng.uploadedCvUrl || app?.cvFileUrl}
                                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#0A192F]"
                                  >
                                    <Download className="h-3 w-3" /> Download
                                  </a>
                                </>
                              ) : (
                                <a
                                  href={`/api/admin/engineers/${eng.talentId}/cv`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-full border border-[#1D4ED8] bg-white px-3 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white"
                                >
                                  <FileText className="h-3 w-3" /> View Profile CV (PDF)
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Bio, Industries & Projects */}
                        <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2.5">
                          <div className="font-bold text-[#0A192F] uppercase tracking-wider text-[11px] inline-flex items-center gap-1.5">
                            <Globe className="h-3.5 w-3.5 text-[#1D4ED8]" />
                            Profile Summary, Industries &amp; Projects
                          </div>
                          <p className="text-slate-700 leading-relaxed">{eng.summary}</p>
                          {app?.summary && app.summary !== eng.summary && (
                            <p className="text-[11px] text-slate-500">
                              <strong>Applicant Note:</strong> {app.summary}
                            </p>
                          )}
                          {eng.industries && eng.industries.length > 0 && (
                            <div className="text-[11px] text-slate-600">
                              <strong>Industries:</strong> {eng.industries.join(", ")}
                            </div>
                          )}
                          {(eng.projects || []).length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {eng.projects.map((p: any, i: number) => (
                                <div
                                  key={i}
                                  className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-[11px]"
                                >
                                  <div className="font-bold text-[#0A0F1A]">{p.title}</div>
                                  <div className="text-slate-600">{p.scope}</div>
                                  {p.outcome && (
                                    <div className="text-emerald-700 font-medium">{p.outcome}</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Client Assignments, Interviews & Tasks */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
                          <div className="font-bold text-[#0A192F] uppercase tracking-wider text-[11px] inline-flex items-center gap-1.5">
                            <UserCheck className="h-3.5 w-3.5 text-[#1D4ED8]" />
                            Client Assignments &amp; Interviews ({eng.assignments?.length || 0})
                          </div>
                          {(!eng.assignments || eng.assignments.length === 0) ? (
                            <p className="text-slate-500">No client pipeline assignments yet.</p>
                          ) : (
                            <div className="space-y-2">
                              {eng.assignments.map((asg: any) => (
                                <div
                                  key={asg.pipelineRequestId}
                                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1 text-[11px]"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <strong className="text-xs text-[#0A0F1A]">
                                      {asg.clientCompany} ({asg.clientName})
                                    </strong>
                                    <span className="rounded-full bg-sky-100 text-[#1D4ED8] px-2 py-0.5 font-bold text-[10px]">
                                      {asg.stage}
                                    </span>
                                  </div>
                                  <div className="text-slate-600">
                                    {asg.clientEmail} · {asg.clientCountry || "Global"} · Interviews:{" "}
                                    {asg.interviewsCount} · Meetings: {asg.meetingsCount}
                                    {asg.hasReleasedCustomCv ? " · Custom CV Released ✓" : ""}
                                  </div>
                                  {(asg.interviews || []).map((iv: any) => (
                                    <div
                                      key={iv.id}
                                      className="rounded bg-white border border-slate-200 px-2 py-1 text-[10px]"
                                    >
                                      Interview ({iv.status})
                                      {iv.overallScore != null ? ` · Score: ${iv.overallScore}/100` : ""}
                                      {iv.aiSummary ? ` — ${iv.aiSummary}` : ""}
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
                          <div className="font-bold text-[#0A192F] uppercase tracking-wider text-[11px] inline-flex items-center gap-1.5">
                            <ClipboardList className="h-3.5 w-3.5 text-[#1D4ED8]" />
                            Portal Tasks ({eng.taskStats?.done || 0} Done ·{" "}
                            {eng.taskStats?.inProgress || 0} Active · {eng.taskStats?.todo || 0} Todo)
                          </div>
                          {(!eng.tasks || eng.tasks.length === 0) ? (
                            <p className="text-slate-500">No assigned portal tasks yet.</p>
                          ) : (
                            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                              {eng.tasks.map((t: any) => (
                                <div
                                  key={t.id}
                                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <span className="font-medium text-[#0A0F1A] truncate">
                                    {t.title}
                                  </span>
                                  <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                      t.status === "DONE"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    {t.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Reports Download Strip */}
                          <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                            <a
                              href={`/api/admin/engineers/${eng.talentId}/report?type=FULL_WORK_DOSSIER&month=${encodeURIComponent(reportMonth)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#1E3A8A]"
                            >
                              <Download className="h-3 w-3" /> Full Work PDF
                            </a>
                            <a
                              href={`/api/admin/engineers/${eng.talentId}/report?type=MONTHLY_REPORT&month=${encodeURIComponent(reportMonth)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#0A192F]"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Report (05)
                            </a>
                            <a
                              href={`/api/admin/engineers/${eng.talentId}/report?type=ONBOARDING`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                            >
                              Onboarding (07)
                            </a>
                            <a
                              href={`/api/admin/engineers/${eng.talentId}/report?type=OFFBOARDING`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              Offboarding (08)
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}


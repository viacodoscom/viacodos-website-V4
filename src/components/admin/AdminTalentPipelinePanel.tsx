"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  UserCheck,
  Sparkles,
  Download,
  Plus,
  Users,
} from "lucide-react";

export function AdminTalentPipelinePanel({
  clients,
  requests,
  inquiries,
  billingPlans = [],
  projectUnits = [],
  engineers = [],
  talentData,
  onReload,
  notify,
}: {
  clients: any[];
  requests: any[];
  inquiries: any[];
  billingPlans?: any[];
  projectUnits?: any[];
  engineers?: any[];
  talentData: { profiles: any[]; metrics: any };
  onReload: () => void;
  notify: (msg: string) => void;
}) {
  const [planDrafts, setPlanDrafts] = useState<Record<string, any>>({});
  const [unitDrafts, setUnitDrafts] = useState<Record<string, any>>({});
  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const getPlanDraft = (p: any) =>
    planDrafts[p.id] ?? {
      fullMonthlyRateUsd: p.fullMonthlyRateUsd,
      initialDepositUsd: p.initialDepositUsd,
      firstMonthBalanceUsd: p.firstMonthBalanceUsd,
      nextDueDate: p.nextDueDate,
      currentCycleNumber: p.currentCycleNumber,
      status: p.status,
    };

  const getUnitDraft = (u: any) =>
    unitDrafts[u.id] ?? {
      unitPriceUsd: u.unitPriceUsd,
      taskUnitsCount: u.taskUnitsCount,
      status: u.status,
    };

  const saveBillingPlan = async (p: any) => {
    const draft = getPlanDraft(p);
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPDATE_BILLING_PLAN",
        planId: p.id,
        fullMonthlyRateUsd: Number(draft.fullMonthlyRateUsd),
        initialDepositUsd: Number(draft.initialDepositUsd),
        firstMonthBalanceUsd: Number(draft.firstMonthBalanceUsd),
        nextDueDate: draft.nextDueDate,
        currentCycleNumber: Number(draft.currentCycleNumber),
        status: draft.status,
      }),
    });
    if (res.ok) {
      notify(`Updated recurring schedule & pricing for ${p.profileCode}.`);
      onReload();
    } else {
      notify("Failed to update billing schedule.");
    }
  };

  const notifyBillingDue = async (p: any) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "NOTIFY_BILLING_DUE", planId: p.id }),
    });
    if (res.ok) {
      notify(`Recurring payment notification emailed & posted to Client Portal for ${p.profileCode}.`);
      onReload();
    } else {
      notify("Failed to send payment due notification.");
    }
  };

  const saveProjectUnit = async (u: any) => {
    const draft = getUnitDraft(u);
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "UPDATE_PROJECT_UNIT",
        unitId: u.id,
        unitPriceUsd: Number(draft.unitPriceUsd),
        taskUnitsCount: Number(draft.taskUnitsCount),
        status: draft.status,
      }),
    });
    if (res.ok) {
      notify(`Updated task unit pricing for "${u.title}".`);
      onReload();
    } else {
      notify("Failed to update project task unit.");
    }
  };
  const verifyClient = async (clientId: string, status: "VERIFIED" | "REJECTED") => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "VERIFY_CLIENT",
        clientId,
        status,
        notes: status === "VERIFIED" ? "Company verified by Admin." : "Verification declined.",
      }),
    });
    if (res.ok) {
      notify(`Client marked ${status}`);
      onReload();
    }
  };

  const approveRequest = async (requestId: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "APPROVE_PROFILE_REQUEST",
        requestId,
      }),
    });
    if (res.ok) {
      notify("Approved full profile dossier release & enabled AI interview scheduling.");
      onReload();
    }
  };

  const markPlaced = async (requestId: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_PLACED", requestId }),
    });
    if (res.ok) {
      notify("Engineer marked PLACED.");
      onReload();
    }
  };

  const updateInquiry = async (inquiryId: string, status: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_INQUIRY_STATUS", inquiryId, status }),
    });
    if (res.ok) {
      notify(`Inquiry status updated to ${status}`);
      onReload();
    }
  };

  return (
    <div className="space-y-8">
      {/* Sample vs Real Ratio Tracker */}
      <div className="rounded-2xl border border-[#0A192F]/20 bg-[#0A192F] text-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
              Talent Bench Composition (Sample vs Real Ratio)
            </div>
            <div className="font-heading text-2xl font-extrabold mt-1">
              {talentData.metrics?.realCount || 0} Real Profiles /{" "}
              {talentData.metrics?.sampleCount || 0} Sample Profiles (
              {talentData.metrics?.realRatioPct || 0}% Real)
            </div>
          </div>
          <div className="text-xs text-slate-300">
            Total Published Bench: <strong>{talentData.metrics?.totalPublished || 0}</strong>
          </div>
        </div>
        <div className="mt-4 h-3 w-full rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full bg-emerald-400 transition-all"
            style={{ width: `${talentData.metrics?.realRatioPct || 0}%` }}
          />
        </div>
      </div>

      {/* 1. Client Verification Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
          Client Company Verification ({clients.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {clients.map((c) => (
            <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-sm text-[#0A0F1A]">
                  {c.companyName} — {c.name} ({c.email})
                </div>
                <div className="text-slate-500">
                  {c.companyCountry || "Global"} · {c.companyWebsite || "No website"} · Status:{" "}
                  <strong>{c.verificationStatus}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => verifyClient(c.id, "VERIFIED")}
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1.5 font-bold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                </button>
                <button
                  type="button"
                  onClick={() => verifyClient(c.id, "REJECTED")}
                  className="inline-flex items-center gap-1 rounded-full border border-red-300 px-3 py-1.5 font-semibold text-red-700"
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. Client Profile Requests & Hiring Pipeline */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
          Profile Requests &amp; 6-Stage Pipeline ({requests.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {requests.map((r) => (
            <div key={r.id} className="py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded">
                    {r.talent.profileCode}
                  </span>
                  <strong className="text-sm text-[#0A0F1A]">{r.client.companyName}</strong>
                  <span className="rounded-full bg-sky-100 text-sky-800 px-2.5 py-0.5 font-bold">
                    {r.stage}
                  </span>
                  {r.talent.placementStatus === "PLACED" && (
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-bold">
                      PLACED
                    </span>
                  )}
                </div>
                <div className="text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Role: {r.talent.roleTitle} · Interviews: {r.interviews?.length || 0} · Meetings:{" "}
                    {r.meetings?.length || 0}
                  </span>
                  {r.meetings?.[0]?.meetingLink && (
                    <a
                      href={r.meetings[0].meetingLink}
                      target={/^https?:\/\//i.test(r.meetings[0].meetingLink) ? "_blank" : undefined}
                      rel={
                        /^https?:\/\//i.test(r.meetings[0].meetingLink)
                          ? "noopener noreferrer"
                          : undefined
                      }
                      className="inline-flex items-center gap-1 font-bold text-[#1D4ED8] hover:underline"
                    >
                      Join 3-Way Meeting →
                    </a>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {r.stage === "REQUESTED" && (
                  <button
                    type="button"
                    onClick={() => approveRequest(r.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-4 py-1.5 font-bold text-white"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Approve Profile Release
                  </button>
                )}
                {r.stage !== "HIRED" && r.stage !== "REQUESTED" && (
                  <button
                    type="button"
                    onClick={() => markPlaced(r.id)}
                    className="rounded-full border border-emerald-700 px-3.5 py-1.5 font-bold text-emerald-800 hover:bg-emerald-50"
                  >
                    Mark Placed
                  </button>
                )}
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=FULL_WORK_DOSSIER&month=${encodeURIComponent(reportMonth)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-3 py-1.5 font-bold text-white hover:bg-[#1E3A8A]"
                >
                  <Download className="h-3 w-3" /> Full Work PDF
                </a>
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=MONTHLY_REPORT&month=${encodeURIComponent(reportMonth)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-[#0A192F]"
                >
                  Report (05)
                </a>
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=ONBOARDING`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Onboarding (07)
                </a>
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=OFFBOARDING`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Offboarding (08)
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2B. Assigned Engineers — Full Work Details, Onboarding/Offboarding Checklists & Monthly Performance Reports */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
              Assigned Engineers &amp; Website Work Reports ({engineers.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Download each assigned employee&apos;s complete work dossier alongside Monthly Performance Report (05), Onboarding Checklist (07), and Offboarding Checklist (08) populated with live portal tasks, website assignment, contract, and billing data.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="font-semibold text-slate-600">Report Month:</label>
            <input
              type="month"
              value={reportMonth}
              onChange={(e) => setReportMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        {engineers.length === 0 ? (
          <p className="text-xs text-slate-500">
            No registered or client-assigned engineers found yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {engineers.map((eng: any) => (
              <div
                key={eng.talentId}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded">
                      {eng.profileCode}
                    </span>
                    <strong className="text-sm text-[#0A0F1A]">{eng.name}</strong>
                    <span className="text-slate-500">({eng.email})</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        eng.portalStatus === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      Portal: {eng.portalStatus}
                    </span>
                    {eng.contractStatus && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                        Contract: {eng.contractStatus}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-600">
                    {eng.roleTitle} · {eng.domainName} · Tasks:{" "}
                    <strong>
                      {eng.taskStats?.done || 0} Done / {eng.taskStats?.inProgress || 0} Active /{" "}
                      {eng.taskStats?.todo || 0} Todo
                    </strong>
                  </div>
                  {eng.assignments && eng.assignments.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {eng.assignments.map((asg: any) => (
                        <span
                          key={asg.pipelineRequestId}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] text-[#0A192F]"
                        >
                          <strong>{asg.clientCompany}</strong>
                          {asg.clientWebsite ? (
                            <span className="text-[#1D4ED8] font-mono">
                              ({asg.clientWebsite})
                            </span>
                          ) : (
                            <span className="text-slate-500">(No website on file)</span>
                          )}
                          · {asg.stage}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      Not yet assigned to a client website engagement.
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=FULL_WORK_DOSSIER&month=${encodeURIComponent(reportMonth)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-bold text-white hover:bg-[#0A192F] transition"
                  >
                    <Download className="h-3.5 w-3.5" /> Full Work Detail PDF
                  </a>
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=MONTHLY_REPORT&month=${encodeURIComponent(reportMonth)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-[#0A192F] hover:border-[#0A192F]"
                  >
                    <Download className="h-3 w-3" /> Monthly Report (05)
                  </a>
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=ONBOARDING`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Download className="h-3 w-3" /> Onboarding (07)
                  </a>
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=OFFBOARDING`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <Download className="h-3 w-3" /> Offboarding (08)
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Structured Staff Augmentation Inquiries */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
          Structured Staff Augmentation Inquiries ({inquiries.length})
        </h3>
        {inquiries.length === 0 ? (
          <p className="text-xs text-slate-500">No inquiries submitted yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {inquiries.map((inq) => (
              <div key={inq.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono font-bold text-[#1D4ED8] mr-2">
                    {inq.referenceCode}
                  </span>
                  <strong>{inq.name}</strong> ({inq.email}) — {inq.company || "Individual"}
                  {inq.engagementModel && (
                    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-[#0A192F]">
                      {inq.engagementModel}
                    </span>
                  )}
                  <div className="text-slate-500 mt-0.5">
                    {inq.domain} · {inq.roleNeeded || inq.serviceLine} ·{" "}
                    {inq.engagementModel?.includes("Task Unit")
                      ? `Task Units: ${inq.headcount}`
                      : `Headcount: ${inq.headcount}`}
                  </div>
                </div>
                <select
                  value={inq.status}
                  onChange={(e) => updateInquiry(inq.id, e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold"
                >
                  <option value="NEW">NEW</option>
                  <option value="CONTACTED">CONTACTED</option>
                  <option value="QUALIFIED">QUALIFIED</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Editable Monthly Recurring Payment Dates & Prices (1st Month Balance -> Full Monthly) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div>
          <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
            Monthly Recurring Dates &amp; Pricing ({billingPlans.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Edit recurring payment dates, 1st month initial deposit / remaining balance, and full monthly price (applies Month 2 onward). Send due-date alerts directly to the client.
          </p>
        </div>

        {billingPlans.length === 0 ? (
          <p className="text-xs text-slate-500">
            No active contract/payment/placed billing schedules yet.
          </p>
        ) : (
          <div className="space-y-4">
            {billingPlans.map((p: any) => {
              const draft = getPlanDraft(p);
              return (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded mr-2">
                        {p.profileCode}
                      </span>
                      <strong className="text-[#0A0F1A]">{p.clientCompany}</strong>
                      <span className="text-slate-500 ml-2">({p.clientEmail})</span>
                    </div>
                    <span className="rounded-full bg-sky-100 text-[#1D4ED8] px-3 py-0.5 font-bold">
                      Current Due: ${Number(p.amountDueNowUsd || 0).toLocaleString()} ({p.cycleLabel})
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Full Monthly Price ($)
                      </label>
                      <input
                        type="number"
                        min={50}
                        value={draft.fullMonthlyRateUsd}
                        onChange={(e) =>
                          setPlanDrafts({
                            ...planDrafts,
                            [p.id]: { ...draft, fullMonthlyRateUsd: e.target.value },
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        1st Payment Deposit ($)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draft.initialDepositUsd}
                        onChange={(e) =>
                          setPlanDrafts({
                            ...planDrafts,
                            [p.id]: { ...draft, initialDepositUsd: e.target.value },
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        1st Month Balance ($)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={draft.firstMonthBalanceUsd}
                        onChange={(e) =>
                          setPlanDrafts({
                            ...planDrafts,
                            [p.id]: { ...draft, firstMonthBalanceUsd: e.target.value },
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Next Recurring Due Date
                      </label>
                      <input
                        type="date"
                        value={draft.nextDueDate}
                        onChange={(e) =>
                          setPlanDrafts({
                            ...planDrafts,
                            [p.id]: { ...draft, nextDueDate: e.target.value },
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Billing Cycle
                      </label>
                      <select
                        value={draft.currentCycleNumber}
                        onChange={(e) =>
                          setPlanDrafts({
                            ...planDrafts,
                            [p.id]: { ...draft, currentCycleNumber: Number(e.target.value) },
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                      >
                        <option value={0}>0 · Onboarding Deposit</option>
                        <option value={1}>1 · 1st Month Balance</option>
                        <option value={2}>2 · Month 2 Full</option>
                        <option value={3}>3 · Month 3 Full</option>
                        <option value={4}>4 · Month 4 Full</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-slate-500 space-y-0.5">
                      <div>
                        {p.reminderSentAt
                          ? `Last client due notice sent: ${new Date(p.reminderSentAt).toLocaleString()}`
                          : "No due reminder sent yet for current cycle."}
                      </div>
                      {p.activeInvoiceNo && (
                        <div>
                          Auto Invoice:{" "}
                          <a
                            href={`/api/portal/payments/invoice/${encodeURIComponent(p.activeInvoiceNo)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono font-bold text-[#1D4ED8] hover:underline"
                          >
                            {p.activeInvoiceNo} (PDF) →
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void saveBillingPlan(p)}
                        className="rounded-full bg-[#0A192F] px-4 py-1.5 font-bold text-white hover:bg-[#1E3A8A]"
                      >
                        Save Dates &amp; Prices
                      </button>
                      <button
                        type="button"
                        onClick={() => void notifyBillingDue(p)}
                        className="rounded-full border border-[#1D4ED8] bg-white px-4 py-1.5 font-bold text-[#1D4ED8] hover:bg-sky-50"
                      >
                        Notify Client Due Date
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. Editable Project Outsourcing Task-Unit Pricing & Status */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div>
          <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
            Project Task-Unit Pricing &amp; Status ({projectUnits.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Adjust per-unit pricing, task unit count, and delivery status for project-only outsourcing clients.
          </p>
        </div>

        {projectUnits.length === 0 ? (
          <p className="text-xs text-slate-500">No project task units created yet.</p>
        ) : (
          <div className="space-y-3">
            {projectUnits.map((u: any) => {
              const draft = getUnitDraft(u);
              return (
                <div
                  key={u.id}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-[#0A0F1A]">
                      {u.projectName} — {u.title}
                    </div>
                    <div className="text-slate-500">
                      {u.clientCompany} · Total: <strong>${u.totalAmountUsd}</strong> · Payment:{" "}
                      <strong>{u.paymentStatus}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-[10px] font-semibold text-slate-600">$/Unit</label>
                    <input
                      type="number"
                      min={10}
                      value={draft.unitPriceUsd}
                      onChange={(e) =>
                        setUnitDrafts({
                          ...unitDrafts,
                          [u.id]: { ...draft, unitPriceUsd: e.target.value },
                        })
                      }
                      className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <label className="text-[10px] font-semibold text-slate-600">Units</label>
                    <input
                      type="number"
                      min={1}
                      value={draft.taskUnitsCount}
                      onChange={(e) =>
                        setUnitDrafts({
                          ...unitDrafts,
                          [u.id]: { ...draft, taskUnitsCount: e.target.value },
                        })
                      }
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setUnitDrafts({
                          ...unitDrafts,
                          [u.id]: { ...draft, status: e.target.value },
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value="SCOPED">SCOPED</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="DELIVERED">DELIVERED</option>
                      <option value="PAID">PAID</option>
                    </select>
                    <button
                      type="button"
                      disabled={u.paymentStatus === "PAID"}
                      onClick={() => void saveProjectUnit(u)}
                      className="rounded-full bg-[#0A192F] px-3.5 py-1 font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-45"
                    >
                      Save Price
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

export function AdminCareersScreeningPanel({
  careersData,
  talentMetrics,
  onReload,
  notify,
}: {
  careersData: { domains: any[]; postings: any[]; applications: any[]; sampleProfiles: any[] };
  talentMetrics: any;
  onReload: () => void;
  notify: (msg: string) => void;
}) {
  const [newDomainName, setNewDomainName] = useState("");
  const [newDomainCat, setNewDomainCat] = useState("IT");

  const [jobTitle, setJobTitle] = useState("");
  const [jobDomainSlug, setJobDomainSlug] = useState(careersData.domains[0]?.slug || "software-engineering");
  const [jobExp, setJobExp] = useState("3+ years experience");
  const [jobSkills, setJobSkills] = useState("");

  // Conversion modal
  const [convertApp, setConvertApp] = useState<any | null>(null);
  const [convertRoleTitle, setConvertRoleTitle] = useState("");
  const [convertRate, setConvertRate] = useState("4800");
  const [replaceSampleId, setReplaceSampleId] = useState("");

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE_DOMAIN", name: newDomainName, category: newDomainCat }),
    });
    if (res.ok) {
      setNewDomainName("");
      notify("Job & Talent domain added.");
      onReload();
    }
  };

  const handleAddJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_JOB",
        title: jobTitle,
        domainSlug: jobDomainSlug,
        experienceRequired: jobExp,
        skills: jobSkills.split(",").map((s) => s.trim()).filter(Boolean),
        responsibilities: ["Collaborate directly inside client engineering pods"],
      }),
    });
    if (res.ok) {
      setJobTitle("");
      setJobSkills("");
      notify("Open role published to Careers board.");
      onReload();
    }
  };

  const updateScreeningStatus = async (applicationId: string, screeningStatus: string) => {
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_SCREENING", applicationId, screeningStatus }),
    });
    const d = await res.json();
    if (res.ok) {
      notify(
        d.signUrl
          ? `Accepted applicant and sent Contract of Employment E-Sign (${d.signUrl})`
          : `Applicant moved to ${d.application?.screeningStatus || screeningStatus}`
      );
      onReload();
    } else {
      notify(d.error || "Failed to update applicant status.");
    }
  };

  const acceptAndSendContract = async (app: any) => {
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ACCEPT_AND_SEND_CONTRACT", applicationId: app.id }),
    });
    const d = await res.json();
    if (res.ok) {
      notify(
        `Accepted ${app.applicantName} and sent Contract of Employment E-Sign (${d.signUrl})!`
      );
      onReload();
    } else {
      notify(d.error || "Failed to send Employment Contract.");
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertApp) return;
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CONVERT_TO_PROFILE",
        applicationId: convertApp.id,
        roleTitle: convertRoleTitle,
        monthlyRateUsd: Number(convertRate || 4500),
        replaceSampleProfileId: replaceSampleId || null,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setConvertApp(null);
      notify(`Converted applicant to live REAL anonymized profile ${d.profile.profileCode}!`);
      onReload();
    } else {
      alert(d.error || "Conversion failed.");
    }
  };

  return (
    <div className="space-y-8">
      {/* Sample vs Real Bench Tracker */}
      <div className="rounded-2xl border border-[#0A192F]/20 bg-[#0A192F] text-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-sky-300" />
          <div>
            <div className="text-xs uppercase tracking-wider text-sky-300 font-bold">
              Real-Candidate Conversion Ratio
            </div>
            <div className="font-heading text-lg font-bold">
              {talentMetrics?.realCount || 0} Real · {talentMetrics?.sampleCount || 0} Sample (
              {talentMetrics?.realRatioPct || 0}% Live Real Talent)
            </div>
          </div>
        </div>
        <span className="text-xs text-slate-300">
          Convert approved consented applicants below to replace Sample profiles.
        </span>
      </div>

      {/* Add Job Domain + Publish Open Role */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAddDomain} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="text-xs font-bold uppercase text-[#1D4ED8]">Add Job Domain</div>
          <div className="flex gap-2">
            <input
              required
              value={newDomainName}
              onChange={(e) => setNewDomainName(e.target.value)}
              placeholder="Domain Name"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={newDomainCat}
              onChange={(e) => setNewDomainCat(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="IT">IT</option>
              <option value="MANAGEMENT">MANAGEMENT</option>
            </select>
            <button type="submit" className="rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white">
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {careersData.domains.map((d) => (
              <span key={d.id} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px]">
                {d.name} {d.isAutoCreated && "(Auto)"}
              </span>
            ))}
          </div>
        </form>

        <form onSubmit={handleAddJob} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="text-xs font-bold uppercase text-[#1D4ED8]">Publish Open Career Role</div>
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Role Title *"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={jobDomainSlug}
              onChange={(e) => setJobDomainSlug(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              {careersData.domains.map((d) => (
                <option key={d.id} value={d.slug}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              value={jobExp}
              onChange={(e) => setJobExp(e.target.value)}
              placeholder="Experience (e.g. 4+ years)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={jobSkills}
              onChange={(e) => setJobSkills(e.target.value)}
              placeholder="Skills (comma separated)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Publish Role
          </button>
        </form>
      </div>

      {/* Candidate Screening Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
          Candidate Screening Queue ({careersData.applications.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {careersData.applications.map((app) => (
            <div key={app.id} className="py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-[#0A0F1A]">{app.applicantName}</strong>
                  <span className="text-slate-500">({app.applicantEmail})</span>
                  <span className="rounded-full bg-[#0A192F]/10 px-2.5 py-0.5 font-semibold text-[#0A192F]">
                    {app.domainName}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-bold ${
                      app.screeningStatus === "CONVERTED"
                        ? "bg-emerald-100 text-emerald-800"
                        : app.screeningStatus === "APPROVED"
                        ? "bg-sky-100 text-sky-800"
                        : app.screeningStatus === "PENDING" ||
                          app.screeningStatus === "CONTRACT_PENDING"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {app.screeningStatus}
                  </span>
                  {app.portalAccountStatus && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        app.portalAccountStatus === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                      }`}
                    >
                      Portal: {app.portalAccountStatus}
                    </span>
                  )}
                  {app.employmentContract && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        app.employmentContract.status === "SIGNED"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                    >
                      Contract: {app.employmentContract.status}
                    </span>
                  )}
                </div>
                <div className="text-slate-600">
                  {app.yearsExperience} yrs exp · Consent to Anonymize:{" "}
                  <strong>{app.consentToProfile ? "YES" : "NO"}</strong> · Skills:{" "}
                  {JSON.parse(app.skillsJson || "[]").join(", ")}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {app.cvFileUrl && (
                  <a
                    href={app.cvFileUrl}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1.5 font-semibold"
                  >
                    <Download className="h-3 w-3" /> CV
                  </a>
                )}
                {app.employmentContract?.status === "SIGNED" && app.employmentContract.pdfUrl && (
                  <a
                    href={app.employmentContract.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Download className="h-3 w-3" /> Employment Contract PDF
                  </a>
                )}
                {app.employmentContract && app.employmentContract.status !== "SIGNED" && (
                  <a
                    href={`/sign/${app.employmentContract.token}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Pending Sign Link →
                  </a>
                )}
                {!app.employmentContract &&
                  (app.screeningStatus === "PENDING" ||
                    app.screeningStatus === "NEW" ||
                    app.screeningStatus === "SCREENING") && (
                    <button
                      type="button"
                      onClick={() => acceptAndSendContract(app)}
                      className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-bold text-white hover:bg-[#0A192F]"
                    >
                      <UserCheck className="h-3.5 w-3.5" /> Accept &amp; Send Contract
                    </button>
                  )}
                {app.screeningStatus !== "CONVERTED" && (
                  <>
                    <select
                      value={app.screeningStatus}
                      onChange={(e) => updateScreeningStatus(app.id, e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-semibold"
                    >
                      <option value="PENDING">PENDING</option>
                      <option value="CONTRACT_PENDING">CONTRACT_PENDING</option>
                      <option value="NEW">NEW</option>
                      <option value="SCREENING">SCREENING</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="REJECTED">REJECTED</option>
                    </select>
                    {app.consentToProfile && (
                      <button
                        type="button"
                        disabled={
                          app.screeningStatus === "PENDING" ||
                          app.screeningStatus === "CONTRACT_PENDING" ||
                          (Boolean(app.employmentContract) &&
                            app.employmentContract.status !== "SIGNED")
                        }
                        title={
                          app.screeningStatus === "PENDING" ||
                          app.screeningStatus === "CONTRACT_PENDING" ||
                          (Boolean(app.employmentContract) &&
                            app.employmentContract.status !== "SIGNED")
                            ? "Admin must accept and engineer must sign Contract of Employment before profile conversion"
                            : "Convert applicant into a live anonymized profile"
                        }
                        onClick={() => {
                          setConvertApp(app);
                          setConvertRoleTitle(`Senior ${app.domainName} Specialist`);
                          setConvertRate(String(app.expectedMonthlyRateUsd || 4800));
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Convert to Live Profile
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal: Convert Consented Applicant into Anonymized Real Profile */}
      {convertApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConvertSubmit}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-heading text-lg font-bold text-[#0A0F1A]">
              Convert Applicant to Live Anonymized Profile
            </h3>
            <p className="text-xs text-slate-600">
              Strips <strong>{convertApp.applicantName}</strong>&apos;s name, email, phone, and CV. Publishes strictly anonymized skills, experience, and domain under a new Profile ID flagged <strong>REAL</strong>.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Anonymized Role Title</label>
              <input
                required
                value={convertRoleTitle}
                onChange={(e) => setConvertRoleTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Client Monthly Rate (USD)</label>
              <input
                required
                type="number"
                value={convertRate}
                onChange={(e) => setConvertRate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Replace a Sample Profile (optional — improves Real/Sample ratio)
              </label>
              <select
                value={replaceSampleId}
                onChange={(e) => setReplaceSampleId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Keep all sample profiles (add alongside)</option>
                {careersData.sampleProfiles.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    Retire {sp.profileCode} — {sp.roleTitle}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConvertApp(null)}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white"
              >
                Publish Anonymized REAL Profile
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}


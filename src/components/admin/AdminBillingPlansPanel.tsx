"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Landmark,
  Lock,
  Unlock,
  XCircle,
} from "lucide-react";
import {
  INITIAL_DEPOSIT_CAP_USD,
  INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD,
  computeInitialDepositUsd,
  isCappedInitialDeposit,
} from "@/lib/billing-math";

interface AdminBillingPlansPanelProps {
  billingPlans: any[];
  projectUnits?: any[];
  paymentTransactions?: any[];
  onReload: () => void;
  notify: (msg: string) => void;
  showExtras?: boolean;
}

export function AdminBillingPlansPanel({
  billingPlans = [],
  projectUnits = [],
  paymentTransactions = [],
  onReload,
  notify,
  showExtras = true,
}: AdminBillingPlansPanelProps) {
  const [planDrafts, setPlanDrafts] = useState<Record<string, any>>({});
  const [unitDrafts, setUnitDrafts] = useState<Record<string, any>>({});
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<"ALL" | "BILLING" | "PLANS" | "UNITS">("ALL");

  const pendingApprovals = paymentTransactions.filter(
    (tx: any) => tx.status === "PENDING_APPROVAL"
  );

  const getPlanDraft = (p: any) =>
    planDrafts[p.id] ?? {
      planType: p.planType || "MONTHLY",
      totalDurationCycles:
        Number(p.totalDurationCycles) > 0
          ? Number(p.totalDurationCycles)
          : !p.priceConfigured
            ? 1
            : 0,
      fullMonthlyRateUsd: p.priceConfigured && p.fullMonthlyRateUsd > 0 ? p.fullMonthlyRateUsd : "",
      initialDepositUsd: p.priceConfigured ? p.initialDepositUsd || 0 : 0,
      firstMonthBalanceUsd: p.priceConfigured ? p.firstMonthBalanceUsd || 0 : 0,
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
    const fullRateNum = Number(draft.fullMonthlyRateUsd);
    if (!Number.isFinite(fullRateNum) || fullRateNum <= 0) {
      notify("Enter a valid Agreed Price ($ > 0) before saving.");
      return;
    }
    setBusyPlanId(p.id);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_BILLING_PLAN",
          planId: p.id,
          planType: draft.planType || "MONTHLY",
          totalDurationCycles:
            draft.planType === "TASK_BASED" ? 0 : Math.max(1, Math.round(Number(draft.totalDurationCycles) || 1)),
          fullMonthlyRateUsd: fullRateNum,
          initialDepositUsd: Number(draft.initialDepositUsd),
          firstMonthBalanceUsd: Number(draft.firstMonthBalanceUsd),
          nextDueDate: draft.nextDueDate,
          currentCycleNumber:
            draft.planType === "TASK_BASED" ? Number(draft.currentCycleNumber) : undefined,
          status: draft.status,
        }),
      });
      if (res.ok) {
        notify(
          `Saved & published ${draft.planType || "MONTHLY"} pricing for ${p.profileCode} (5% / 95% / 100%).`
        );
        onReload();
      } else {
        const err = await res.json().catch(() => ({}));
        notify(err.error || "Failed to update billing schedule.");
      }
    } finally {
      setBusyPlanId(null);
    }
  };

  const notifyBillingDue = async (p: any) => {
    setBusyPlanId(p.id);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "NOTIFY_BILLING_DUE",
          planId: p.id,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(`Informed ${p.clientCompany} to complete payment for ${p.profileCode}.`);
        onReload();
      } else {
        notify(data.error || "Failed to send payment due notification.");
      }
    } finally {
      setBusyPlanId(null);
    }
  };

  const toggleBillingLock = async (p: any) => {
    const nextLocked = !Boolean(p.paymentGateLocked);
    setBusyPlanId(p.id);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE_BILLING_LOCK",
          planId: p.id,
          locked: nextLocked,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(
          nextLocked
            ? `Locked task assignment & direct engineer chat for ${p.profileCode}.`
            : `Unlocked task assignment & direct engineer chat for ${p.profileCode}.`
        );
        onReload();
      } else {
        notify(data.error || "Failed to update lock status.");
      }
    } finally {
      setBusyPlanId(null);
    }
  };

  const markCyclePaid = async (p: any) => {
    if (!p.reminderSentAt) {
      notify("Please click 'Request Client to Pay' first so the client is notified and receives their invoice.");
      return;
    }
    const confirmed = window.confirm(
      `Confirm you have checked Invoice ${p.activeInvoiceNo || "(current cycle)"} ($${Number(p.amountDueNowUsd || 0).toLocaleString()} USD) and verified payment from ${p.clientCompany}?\n\nThis will mark the cycle PAID and advance ${p.profileCode} to HIRED.`
    );
    if (!confirmed) return;

    setBusyPlanId(p.id);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "MARK_PLAN_CYCLE_PAID",
          planId: p.id,
          invoiceVerified: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(
          `Payment settled for ${p.profileCode} (${p.cycleLabel}) — Payslip issued & task/engineer chat unlocked!`
        );
        onReload();
      } else {
        notify(data.error || "Failed to mark payment settled.");
      }
    } finally {
      setBusyPlanId(null);
    }
  };

  const approveTransaction = async (tx: any) => {
    setBusyPlanId(tx.id);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "APPROVE_PAYMENT_TRANSACTION",
          orderRef: tx.orderRef,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(
          `Approved payslip & marked ${tx.orderRef} PAID ($${tx.amountUsd}) — tasks & engineer chat unlocked!`
        );
        onReload();
      } else {
        notify(data.error || "Failed to approve payment transaction.");
      }
    } finally {
      setBusyPlanId(null);
    }
  };

  const rejectTransaction = async (tx: any) => {
    const reason = window.prompt(
      `Optional reason for declining bank slip ${tx.orderRef}:`,
      "Unreadable or mismatched amount"
    );
    if (reason === null) return;
    setBusyPlanId(tx.id);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REJECT_PAYMENT_TRANSACTION",
          orderRef: tx.orderRef,
          reason,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        notify(`Declined bank slip ${tx.orderRef} and notified client.`);
        onReload();
      } else {
        notify(data.error || "Failed to reject bank slip.");
      }
    } finally {
      setBusyPlanId(null);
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

  return (
    <div id="admin-billing-plans-section" className="space-y-6">
      {showExtras && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
          {[
            { id: "ALL" as const, label: "All Payments & Billing" },
            {
              id: "BILLING" as const,
              label: `Billing (${paymentTransactions.length})`,
              badge: pendingApprovals.length,
            },
            { id: "PLANS" as const, label: `Payment Plans (${billingPlans.length})` },
            { id: "UNITS" as const, label: `Project Task-Units (${projectUnits.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                subTab === item.id
                  ? "bg-[#0A192F] text-white shadow-sm"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <span>{item.label}</span>
              {typeof item.badge === "number" && item.badge > 0 && (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {showExtras && (subTab === "ALL" || subTab === "BILLING") && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-heading text-base font-bold text-[#0A0F1A] flex items-center gap-2">
                <Landmark className="h-4 w-4 text-[#1D4ED8]" />
                Billing — Bank Transfer Payslip Verification &amp; Receipts ({paymentTransactions.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Inspect client-uploaded bank payslips / digital slips, approve to mark payment <strong>PAID</strong> &amp; automatically unlock task assignment, or review settled payslips.
              </p>
            </div>
            {pendingApprovals.length > 0 && (
              <span className="rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-3 py-1 text-xs font-bold">
                {pendingApprovals.length} Payslip{pendingApprovals.length > 1 ? "s" : ""} Awaiting Approval
              </span>
            )}
          </div>

          {paymentTransactions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No bank transfers or gateway transactions recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {paymentTransactions.slice(0, 40).map((tx: any) => {
                const isPendingApproval = tx.status === "PENDING_APPROVAL";
                const isPaid = tx.status === "PAID";
                const isManualProvider =
                  tx.provider === "BANK_TRANSFER" ||
                  tx.provider === "WESTERN_UNION" ||
                  tx.provider === "BANK_DEPOSIT";
                const isBankAwaitingUpload =
                  isManualProvider && tx.status === "PENDING" && !tx.bankSlipPath;
                const isBankExpired =
                  isManualProvider && !tx.bankSlipPath && tx.status === "FAILED";
                const slipUrl = tx.bankSlipPath
                  ? `/api/portal/payments/bank-slip/${encodeURIComponent(tx.orderRef)}`
                  : null;
                const isSlipPdf = Boolean(
                  slipUrl && String(tx.bankSlipPath || tx.bankSlipName || "").toLowerCase().endsWith(".pdf")
                );
                return (
                  <div
                    key={tx.id}
                    className={`rounded-xl border p-4 space-y-3 text-xs ${
                      isPendingApproval
                        ? "border-amber-300 bg-amber-50/60"
                        : isPaid
                          ? "border-emerald-200 bg-emerald-50/20"
                          : "border-slate-200 bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded">
                            {tx.orderRef}
                          </span>
                          {tx.clientCompany && (
                            <strong className="text-[#0A0F1A]">{tx.clientCompany}</strong>
                          )}
                          <span className="font-semibold text-slate-800">{tx.itemLabel}</span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Method:{" "}
                          <strong>
                            {tx.provider === "BANK_TRANSFER"
                              ? "Bank Transfer"
                              : tx.provider === "WESTERN_UNION"
                                ? "Western Union"
                                : tx.provider === "BANK_DEPOSIT"
                                  ? "Bank Deposit"
                                  : tx.provider}
                          </strong>
                          {tx.externalRef ? ` · ${tx.externalRef}` : ""}
                          {tx.bankSlipName ? ` · Uploaded File: ${tx.bankSlipName}` : ""}
                          {tx.bankSlipUploadedAt
                            ? ` (${new Date(tx.bankSlipUploadedAt).toLocaleString()})`
                            : ""}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm text-[#0A0F1A]">
                          ${Number(tx.amountUsd || 0).toLocaleString()} USD
                        </strong>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            isPaid
                              ? "bg-emerald-100 text-emerald-800"
                              : isPendingApproval
                                ? "bg-amber-200 text-amber-950"
                                : isBankAwaitingUpload
                                  ? "bg-sky-100 text-[#1D4ED8]"
                                  : tx.status === "FAILED"
                                    ? "bg-red-100 text-red-700"
                                    : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {isPendingApproval
                            ? "AWAITING ADMIN APPROVAL"
                            : isBankAwaitingUpload
                              ? "WAITING CLIENT PAYSLIP UPLOAD"
                              : isBankExpired
                                ? "EXPIRED (NO PAYSLIP)"
                                : tx.status}
                        </span>
                        {isPaid && (
                          <a
                            href={`/api/portal/payments/payslip/${encodeURIComponent(tx.orderRef)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-700 bg-white px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                          >
                            <ExternalLink className="h-3 w-3" /> Official Receipt PDF
                          </a>
                        )}
                        {(isPendingApproval || (tx.status === "PENDING" && (!isManualProvider || Boolean(tx.bankSlipPath)))) && (
                          <>
                            <button
                              type="button"
                              disabled={busyPlanId === tx.id}
                              onClick={() => void approveTransaction(tx)}
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Success &amp; Unlock Tasks ✓
                            </button>
                            <button
                              type="button"
                              disabled={busyPlanId === tx.id}
                              onClick={() => void rejectTransaction(tx)}
                              className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Decline
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {slipUrl && (
                      <div className="rounded-lg border border-sky-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {isSlipPdf ? (
                            <a
                              href={slipUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 h-20 w-28 rounded-lg border border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-[11px] font-bold text-[#1D4ED8] hover:bg-sky-50"
                            >
                              <span>PDF Payslip</span>
                              <span className="text-[10px] font-normal text-slate-500">Click to View</span>
                            </a>
                          ) : (
                            <a
                              href={slipUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="shrink-0 block rounded-lg border border-slate-200 overflow-hidden bg-slate-100 hover:opacity-90"
                            >
                              <img
                                src={slipUrl}
                                alt={`Uploaded payslip for ${tx.orderRef}`}
                                className="h-20 w-32 object-cover"
                              />
                            </a>
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-bold text-[#0A0F1A]">
                              Uploaded Bank Payslip / Digital Payslip
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">
                              {tx.bankSlipName || tx.orderRef}
                              {tx.bankSlipUploadedAt
                                ? ` · Uploaded ${new Date(tx.bankSlipUploadedAt).toLocaleString()}`
                                : ""}
                            </div>
                          </div>
                        </div>
                        <a
                          href={slipUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-4 py-1.5 text-[11px] font-bold text-white hover:bg-[#0A192F]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open Full Payslip →
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {(!showExtras || subTab === "ALL" || subTab === "PLANS") && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div>
          <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
            Payment Plans, Admin Pricing &amp; Payment Requests ({billingPlans.length})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Appears after the Client Management Meeting. Admin chooses{" "}
            <strong>Monthly</strong> (enter how many months — cycle automates 5% up to $3,600 / $135 flat above $3,600 → Remaining Balance → 100% until completed),{" "}
            <strong>Weekly</strong> (enter how many weeks — cycle automates weekly), or{" "}
            <strong>Task-Based</strong> (stays manual after each task finishes). Due dates lock task assignment automatically and unlock automatically once payment succeeds; Admin can also manually Lock/Unlock tasks or inform the client anytime.
          </p>
        </div>

        {billingPlans.length === 0 ? (
          <p className="text-xs text-slate-500">
            No post-meeting engagements in billing yet. Finish a Step 4 Client Management Meeting (&ldquo;Done Meeting ✓&rdquo;) to configure payment pricing here.
          </p>
        ) : (
          <div className="space-y-4">
            {billingPlans.map((p: any) => {
              const draft = getPlanDraft(p);
              const unitLabel =
                draft.planType === "WEEKLY"
                  ? "Week"
                  : draft.planType === "TASK_BASED"
                    ? "Task"
                    : "Month";
              const isBusy = busyPlanId === p.id;
              return (
                <div
                  key={p.id}
                  className={`rounded-xl border p-4 space-y-3 text-xs ${
                    !p.priceConfigured
                      ? "border-amber-300 bg-amber-50/40"
                      : p.paymentGateLocked
                        ? "border-rose-300 bg-rose-50/30"
                        : "border-slate-200 bg-[#F8FAFC]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded">
                        {p.profileCode}
                      </span>
                      <strong className="text-[#0A0F1A]">{p.clientCompany}</strong>
                      <span className="text-slate-500">({p.clientEmail})</span>
                      {!p.priceConfigured && (
                        <span className="rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 font-bold">
                          Price Not Set Yet
                        </span>
                      )}
                      {p.paymentGateLocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 font-bold">
                          <Lock className="h-3 w-3" /> Tasks &amp; Engineer Chat Locked Until Paid
                        </span>
                      ) : p.currentCycleNumber >= 1 ? (
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-bold">
                          Tasks &amp; Engineer Chat Unlocked ✓
                        </span>
                      ) : null}
                    </div>
                    <span className="rounded-full bg-sky-100 text-[#1D4ED8] px-3 py-0.5 font-bold">
                      {p.priceConfigured
                        ? `Current Due: $${Number(p.amountDueNowUsd || 0).toLocaleString()} (${p.cycleLabel})`
                        : "Enter Plan & Price"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Plan Type
                      </label>
                      <select
                        value={draft.planType || "MONTHLY"}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setPlanDrafts({
                            ...planDrafts,
                            [p.id]: {
                              ...draft,
                              planType: nextType,
                              totalDurationCycles:
                                nextType === "TASK_BASED" ? 0 : draft.totalDurationCycles || 0,
                            },
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold"
                      >
                        <option value="MONTHLY">Monthly (Auto Cycle)</option>
                        <option value="WEEKLY">Weekly (Auto Cycle)</option>
                        <option value="TASK_BASED">Task-Based (Manual)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        Agreed Price ($)
                      </label>
                      <input
                        type="number"
                        min={10}
                        placeholder="Set price..."
                        value={draft.fullMonthlyRateUsd}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const num = Math.max(0, Math.round(Number(raw) || 0));
                          const initDep = computeInitialDepositUsd(num);
                          const balRem = Math.max(0, num - initDep);
                          setPlanDrafts({
                            ...planDrafts,
                            [p.id]: {
                              ...draft,
                              fullMonthlyRateUsd: raw,
                              initialDepositUsd: initDep,
                              firstMonthBalanceUsd: balRem,
                            },
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                        {isCappedInitialDeposit(Number(draft.fullMonthlyRateUsd))
                          ? `Initial $${INITIAL_DEPOSIT_CAP_USD} Cap (> $${INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD.toLocaleString()})`
                          : `Initial 5% (≤ $${INITIAL_DEPOSIT_PERCENT_THRESHOLD_USD.toLocaleString()}) ($)`}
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
                        {isCappedInitialDeposit(Number(draft.fullMonthlyRateUsd))
                          ? `After 1st ${unitLabel} Balance ($)`
                          : `After 1st ${unitLabel} 95% ($)`}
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
                        Due Date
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
                    {draft.planType === "TASK_BASED" ? (
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          Billing Cycle (Manual)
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
                          <option value={0}>0 · Initial 5% Deposit</option>
                          <option value={1}>1 · After 1st Task (95%)</option>
                          <option value={2}>2 · Task 2 Full (100%)</option>
                          <option value={3}>3 · Task 3 Full (100%)</option>
                          <option value={4}>4 · Task 4 Full (100%)</option>
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          How Many {draft.planType === "WEEKLY" ? "Weeks" : "Months"}
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          placeholder="1"
                          value={draft.totalDurationCycles ?? 1}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setPlanDrafts({
                              ...planDrafts,
                              [p.id]: {
                                ...draft,
                                totalDurationCycles:
                                  raw === ""
                                    ? ""
                                    : Math.max(1, Math.min(120, Math.round(Number(raw) || 1))),
                              },
                            });
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {p.status === "COMPLETED"
                            ? `Completed (${p.totalDurationCycles} ${unitLabel}s Paid ✓)`
                              : p.currentCycleNumber <= 0
                                ? `Now: Pipeline ${isCappedInitialDeposit(Number(draft.fullMonthlyRateUsd)) ? `$${INITIAL_DEPOSIT_CAP_USD} Cap` : "5%"} Deposit`
                                : p.currentCycleNumber === 1
                                  ? `Now: 1st ${unitLabel} End (${isCappedInitialDeposit(Number(draft.fullMonthlyRateUsd)) ? "Balance" : "95%"})`
                                  : Number(draft.totalDurationCycles) > 0
                                    ? `Now: ${unitLabel} ${p.currentCycleNumber}/${draft.totalDurationCycles} (100%)`
                                    : `Now: ${unitLabel} ${p.currentCycleNumber} (100%)`}
                        </div>
                      </div>
                    )}
                  </div>

                  {draft.planType !== "TASK_BASED" && Number(draft.fullMonthlyRateUsd) > 0 && (() => {
                    const tot = Math.max(0, Math.round(Number(draft.totalDurationCycles) || 0));
                    const fullAmt = Math.round(Number(draft.fullMonthlyRateUsd));
                    const isCapped = isCappedInitialDeposit(fullAmt);
                    const initAmt = Math.round(Number(draft.initialDepositUsd) || computeInitialDepositUsd(fullAmt));
                    const balAmt = Math.round(Number(draft.firstMonthBalanceUsd) || Math.max(0, fullAmt - initAmt));
                    const uLower = unitLabel.toLowerCase();
                    return (
                      <div className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] text-[#0A192F] flex flex-wrap items-center gap-x-3 gap-y-1">
                        <strong>Auto Schedule:</strong>
                        <span>
                          <strong>1st {unitLabel}:</strong>{" "}
                          {isCapped ? `$${INITIAL_DEPOSIT_CAP_USD} fixed cap` : "5%"} (${initAmt.toLocaleString()}) in Pipeline →{" "}
                          {isCapped ? "Balance" : "95%"} (${balAmt.toLocaleString()}) at {uLower} 1 end
                        </span>
                        {tot === 1 ? (
                          <span className="text-emerald-800 font-semibold">→ Completes after {uLower} 1 ✓</span>
                        ) : (
                          <span>
                            → <strong>2nd {unitLabel} onward{tot >= 2 ? ` (${tot === 2 ? `${unitLabel} 2` : `${unitLabel}s 2–${tot}`})` : ""}:</strong> Full 100% (${fullAmt.toLocaleString()}/{uLower})
                          </span>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="text-[11px] text-slate-500 space-y-0.5">
                      <div>
                        {p.reminderSentAt
                          ? `Last payment request sent: ${new Date(p.reminderSentAt).toLocaleString()}`
                          : "No payment request sent yet for current cycle."}
                      </div>
                      {p.activeInvoiceNo && p.priceConfigured && (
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
                        disabled={isBusy}
                        onClick={() => void saveBillingPlan(p)}
                        className="rounded-full bg-[#0A192F] px-4 py-1.5 font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
                      >
                        Save &amp; Publish Price
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !p.priceConfigured || p.status === "COMPLETED"}
                        onClick={() => void notifyBillingDue(p)}
                        className="rounded-full bg-[#1D4ED8] px-4 py-1.5 font-bold text-white hover:bg-[#0A192F] disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        1. Request Client to Pay
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void toggleBillingLock(p)}
                        className={`inline-flex items-center gap-1 rounded-full px-4 py-1.5 font-bold transition disabled:opacity-45 ${
                          p.paymentGateLocked
                            ? "bg-amber-600 text-white hover:bg-amber-700"
                            : "border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100"
                        }`}
                      >
                        {p.paymentGateLocked ? (
                          <>
                            <Unlock className="h-3.5 w-3.5" /> Unlock Tasks
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5" /> Lock Tasks
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={
                          isBusy ||
                          !p.priceConfigured ||
                          p.status === "COMPLETED" ||
                          !p.reminderSentAt
                        }
                        title={
                          !p.reminderSentAt
                            ? "Blocked: Click '1. Request Client to Pay' and review the invoice before marking paid."
                            : "Confirm invoice checked & mark payment cycle as paid"
                        }
                        onClick={() => void markCyclePaid(p)}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-600 bg-emerald-50 px-4 py-1.5 font-bold text-emerald-800 hover:bg-emerald-600 hover:text-white disabled:opacity-45 disabled:cursor-not-allowed transition"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {p.status === "COMPLETED"
                          ? "All Cycles Paid ✓"
                          : !p.reminderSentAt
                            ? "2. Confirm Paid (Request First)"
                            : "2. Confirm Invoice Paid ✓"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      )}

      {showExtras && (subTab === "ALL" || subTab === "UNITS") && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
              Project Task-Unit Pricing &amp; Status ({projectUnits.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Update task-unit pricing and delivery status for client project deliverables.
            </p>
          </div>
          {projectUnits.length === 0 ? (
            <p className="text-xs text-slate-500">No project task-units submitted yet.</p>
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
      )}
    </div>
  );
}

export function CompleteThreeWayMeetingModal({
  title,
  onClose,
  onSubmit,
}: {
  title: string;
  onClose: () => void;
  onSubmit: (payload: {
    planType: "MONTHLY" | "WEEKLY" | "TASK_BASED";
    totalDurationCycles?: number;
    fullPriceUsd?: number;
    nextDueDate?: string;
  }) => Promise<void>;
}) {
  const [planType, setPlanType] = useState<"MONTHLY" | "WEEKLY" | "TASK_BASED">("MONTHLY");
  const [durationCount, setDurationCount] = useState("2");
  const [fullPrice, setFullPrice] = useState("");
  const [nextDueDate, setNextDueDate] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [submitting, setSubmitting] = useState(false);

  const handlePlanTypeChange = (next: "MONTHLY" | "WEEKLY" | "TASK_BASED") => {
    setPlanType(next);
    const daysAhead = next === "WEEKLY" ? 7 : 30;
    setNextDueDate(new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const priceNum = fullPrice.trim() ? Number(fullPrice) : 0;
      const durNum = planType === "TASK_BASED" ? 0 : Math.max(1, Math.round(Number(durationCount) || 1));
      await onSubmit({
        planType,
        totalDurationCycles: durNum,
        fullPriceUsd: Number.isFinite(priceNum) && priceNum > 0 ? priceNum : undefined,
        nextDueDate: nextDueDate || undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
      >
        <div className="border-b border-slate-200 pb-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            Complete Step 4 Management Meeting &amp; Set Payment Plan
          </div>
          <h3 className="font-heading text-base font-extrabold text-[#0A0F1A] mt-0.5">{title}</h3>
          <p className="text-[11px] text-slate-500 mt-1">
            End the client management meeting and set the agreed price &amp; plan now (or update it later in{" "}
            <strong>Payments &amp; Billing</strong>).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Pricing Plan Type
            </label>
            <select
              value={planType}
              onChange={(e) => handlePlanTypeChange(e.target.value as "MONTHLY" | "WEEKLY" | "TASK_BASED")}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="MONTHLY">Monthly Plan (Auto Cycle)</option>
              <option value="WEEKLY">Weekly Plan (Auto Cycle)</option>
              <option value="TASK_BASED">Task-Based (Manual After Finish)</option>
            </select>
          </div>
          {planType === "TASK_BASED" ? (
            <div className="flex items-end">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 w-full">
                Task-Based cycles are triggered <strong>manually</strong> as tasks finish.
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                How Many {planType === "WEEKLY" ? "Weeks" : "Months"}?
              </label>
              <input
                type="number"
                min={1}
                max={120}
                placeholder="e.g. 2"
                value={durationCount}
                onChange={(e) => setDurationCount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Agreed Full Price ($ USD)
            </label>
            <input
              type="number"
              min={0}
              placeholder="e.g. 2000"
              value={fullPrice}
              onChange={(e) => setFullPrice(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              Next Due Date
            </label>
            <input
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        {Number(fullPrice) > 0 && (() => {
          const p = Math.round(Number(fullPrice));
          const init5 = Math.round(p * 0.05);
          const bal95 = Math.max(0, p - init5);
          const tot = planType === "TASK_BASED" ? 0 : Math.max(0, Math.round(Number(durationCount) || 0));
          const u = planType === "WEEKLY" ? "week" : planType === "TASK_BASED" ? "task" : "month";
          return (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-[11px] text-[#0A192F] space-y-1">
              <div>
                <strong>
                  Automatic Payment Split ({planType.replace("_", "-")}
                  {planType !== "TASK_BASED" && tot > 0 ? ` · ${tot} ${u}${tot === 1 ? "" : "s"}` : ""}):
                </strong>
              </div>
              <div>
                • 1st {u} initial in Pipeline (<strong>5%</strong>): <strong>${init5.toLocaleString()}</strong>
              </div>
              <div>
                • End of 1st {u} remaining (<strong>95%</strong>): <strong>${bal95.toLocaleString()}</strong>
              </div>
              {tot !== 1 && (
                <div>
                  • 2nd {u} onward{tot >= 2 ? ` (up to ${u} ${tot})` : ""} (<strong>100%</strong>):{" "}
                  <strong>${p.toLocaleString()}/{u}</strong>
                </div>
              )}
            </div>
          );
        })()}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 px-4 py-2 font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-full bg-emerald-600 px-5 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Mark Done Meeting ✓"}
          </button>
        </div>
      </form>
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Mail,
  Phone,
  Search,
  Trash2,
  UserCheck,
  XCircle,
} from "lucide-react";

export function AdminClientManagementPanel({
  clients,
  requests,
  inquiries,
  billingPlans = [],
  projectUnits = [],
  invoices = [],
  paymentTransactions = [],
  onReload,
  notify,
}: {
  clients: any[];
  requests: any[];
  inquiries: any[];
  billingPlans?: any[];
  projectUnits?: any[];
  invoices?: any[];
  paymentTransactions?: any[];
  onReload: () => void;
  notify: (msg: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "VERIFIED" | "PENDING" | "REJECTED">(
    "ALL"
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);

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
      notify(`Client marked ${status}.`);
      onReload();
    } else {
      notify("Failed to update client verification status.");
    }
  };

  const deleteClient = async (clientId: string, companyName: string) => {
    if (
      !window.confirm(
        `Permanently delete client "${companyName}"? This removes their account, pipeline requests, billing records, and rooms, and releases any engineers assigned solely to them.`
      )
    ) {
      return;
    }
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "DELETE_CLIENT", clientId }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      notify(`Deleted client "${companyName}".`);
      onReload();
    } else {
      notify(d.error || "Failed to delete client.");
    }
  };

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== "ALL" && c.verificationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        String(c.companyName || "").toLowerCase().includes(q) ||
        String(c.name || "").toLowerCase().includes(q) ||
        String(c.email || "").toLowerCase().includes(q) ||
        String(c.companyCountry || "").toLowerCase().includes(q) ||
        String(c.phone || "").toLowerCase().includes(q)
      );
    });
  }, [clients, search, statusFilter]);

  const totalPaidUsd = useMemo(
    () =>
      paymentTransactions
        .filter((tx) => tx.status === "PAID")
        .reduce((acc, tx) => acc + Number(tx.amountUsd || 0), 0),
    [paymentTransactions]
  );

  return (
    <div className="space-y-6">
      {/* Summary Header */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Clients
          </div>
          <div className="font-heading text-2xl font-extrabold text-[#0A192F] mt-1">
            {clients.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Verified Companies
          </div>
          <div className="font-heading text-2xl font-extrabold text-emerald-700 mt-1">
            {clients.filter((c) => c.verificationStatus === "VERIFIED").length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Pending Verification
          </div>
          <div className="font-heading text-2xl font-extrabold text-amber-600 mt-1">
            {clients.filter((c) => c.verificationStatus === "PENDING").length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Total Settled USD
          </div>
          <div className="font-heading text-2xl font-extrabold text-[#1D4ED8] mt-1">
            ${totalPaidUsd.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
              Client Management Directory ({filteredClients.length})
            </h2>
            <p className="text-xs text-slate-500">
              Complete company profile, contacts, verification records, pipeline requests, custom CV releases, billing plans, invoices, payments, and project task units.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "VERIFIED", "PENDING", "REJECTED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  statusFilter === st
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
            placeholder="Search by company name, contact name, email, country, or phone..."
            className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] pl-9 pr-4 py-2 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
        </div>

        {filteredClients.length === 0 ? (
          <p className="text-xs text-slate-500 py-8 text-center">
            No matching client organizations found.
          </p>
        ) : (
          <div className="space-y-4">
            {filteredClients.map((client) => {
              const clientReqs = requests.filter((r) => r.clientId === client.id);
              const clientPlans = billingPlans.filter((p) => p.clientId === client.id);
              const clientUnits = projectUnits.filter((u) => u.clientId === client.id);
              const clientInvoices = invoices.filter((i) => i.clientId === client.id);
              const clientPayments = paymentTransactions.filter((t) => t.clientId === client.id);
              const clientInquiries = inquiries.filter(
                (inq) =>
                  String(inq.email || "").toLowerCase() ===
                  String(client.email || "").toLowerCase()
              );
              const isExpanded = expandedId === client.id || filteredClients.length === 1;

              return (
                <div
                  key={client.id}
                  className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 space-y-4"
                >
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="h-4 w-4 text-[#1D4ED8]" />
                        <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                          {client.companyName}
                        </h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            client.verificationStatus === "VERIFIED"
                              ? "bg-emerald-100 text-emerald-800"
                              : client.verificationStatus === "REJECTED"
                                ? "bg-red-100 text-red-700"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {client.verificationStatus}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Registered {new Date(client.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#0A0F1A]">
                          <UserCheck className="h-3.5 w-3.5 text-[#1D4ED8]" />
                          {client.name}
                          {client.jobTitle ? ` (${client.jobTitle})` : ""}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          {client.email}
                        </span>
                        {client.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-slate-400" />
                            {client.phone}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Globe className="h-3.5 w-3.5 text-slate-400" />
                          {client.companyCountry || "Global"}
                        </span>
                        {client.companyWebsite && (
                          <a
                            href={client.companyWebsite}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline"
                          >
                            Website <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      {client.verificationNotes && (
                        <div className="text-[11px] text-slate-500">
                          <strong>Verification Notes:</strong> {client.verificationNotes}
                          {client.verifiedAt
                            ? ` (Verified ${new Date(client.verifiedAt).toLocaleString()})`
                            : ""}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {client.verificationStatus !== "VERIFIED" && (
                        <button
                          type="button"
                          onClick={() => void verifyClient(client.id, "VERIFIED")}
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verify Client
                        </button>
                      )}
                      {client.verificationStatus !== "REJECTED" && (
                        <button
                          type="button"
                          onClick={() => void verifyClient(client.id, "REJECTED")}
                          className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : client.id)}
                        className="rounded-full border border-[#0A192F] bg-white px-3.5 py-1.5 font-bold text-[#0A192F] hover:bg-[#0A192F] hover:text-white transition"
                      >
                        {isExpanded ? "Hide Details" : "View Full Details"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteClient(client.id, client.companyName)}
                        className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-white px-3 py-1.5 font-bold text-red-700 hover:bg-red-600 hover:text-white transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </div>

                  {/* Quick Counts Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                    <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                      Pipeline Requests: <strong>{clientReqs.length}</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                      Billing Plans: <strong>{clientPlans.length}</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                      Invoices: <strong>{clientInvoices.length}</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                      Payments: <strong>{clientPayments.length}</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                      Project Units: <strong>{clientUnits.length}</strong>
                    </div>
                  </div>

                  {/* Expanded Full Record */}
                  {isExpanded && (
                    <div className="space-y-4 pt-2 border-t border-slate-200">
                      {/* Requests & Released Custom CVs */}
                      <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2.5 text-xs">
                        <div className="font-bold text-[#0A192F] uppercase tracking-wider text-[11px]">
                          Talent Requests, Pipeline Stages &amp; Released Custom CVs ({clientReqs.length})
                        </div>
                        {clientReqs.length === 0 ? (
                          <p className="text-slate-500">No engineer profile requests yet.</p>
                        ) : (
                          <div className="divide-y divide-slate-100">
                            {clientReqs.map((r) => (
                              <div
                                key={r.id}
                                className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded text-[10px]">
                                      {r.talent.profileCode}
                                    </span>
                                    <span className="font-semibold text-[#0A0F1A]">
                                      {r.talent.roleTitle}
                                    </span>
                                    <span className="rounded-full bg-sky-100 text-[#1D4ED8] px-2 py-0.5 text-[10px] font-bold">
                                      {r.stage}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Interviews: {r.interviews?.length || 0} · Meetings:{" "}
                                    {r.meetings?.length || 0} · Contracts:{" "}
                                    {(r.signatureRequests || []).filter((s: any) => s.status === "SIGNED").length}
                                    /{(r.signatureRequests || []).length}
                                    {r.requestNotes ? ` · Note: "${r.requestNotes}"` : ""}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {(r.signatureRequests || [])
                                    .filter((s: any) => s.status === "SIGNED" && s.signedPdfPath)
                                    .map((s: any) => (
                                      <a
                                        key={s.id}
                                        href={`/api/sign/${s.token}/pdf?portal=admin&download=1`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-800 transition"
                                        title={`Download ${s.documentTitle}`}
                                      >
                                        <Download className="h-3 w-3" />
                                        {s.documentTitle.includes("NDA")
                                          ? "NDA PDF"
                                          : s.documentTitle.includes("MSA")
                                            ? "MSA PDF"
                                            : "SOW PDF"}
                                      </a>
                                    ))}
                                  {r.releasedDossierJson && (
                                    <a
                                      href={`/api/portal/requests/${r.id}/cv`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 rounded-full border border-[#1D4ED8] px-3 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white transition"
                                    >
                                      <FileText className="h-3 w-3" />
                                      Released Custom CV PDF
                                    </a>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Billing Plans, Invoices & Transactions */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                        <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
                          <div className="font-bold text-[#0A192F] uppercase tracking-wider text-[11px]">
                            Billing Plans &amp; Invoices ({clientPlans.length} plans · {clientInvoices.length} invoices)
                          </div>
                          {clientPlans.length === 0 && clientInvoices.length === 0 ? (
                            <p className="text-slate-500">No active billing schedules or invoices.</p>
                          ) : (
                            <div className="space-y-2">
                              {clientPlans.map((bp) => {
                                const pType = bp.planType || "MONTHLY";
                                const unitWord = pType === "WEEKLY" ? "wk" : pType === "TASK_BASED" ? "task" : "mo";
                                return (
                                <div
                                  key={bp.id}
                                  className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 space-y-0.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="font-bold text-[#0A0F1A]">
                                      {bp.profileCode} — {pType.replace("_", "-")} Plan
                                      {pType !== "TASK_BASED" && Number(bp.totalDurationCycles ?? 0) > 0
                                        ? ` (${bp.totalDurationCycles} ${pType === "WEEKLY" ? "wks" : "mos"})`
                                        : ""}{" "}
                                      {bp.priceConfigured
                                        ? `($${bp.fullMonthlyRateUsd}/${unitWord})`
                                        : "(Awaiting Admin Price)"}
                                    </div>
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        bp.paymentGateLocked
                                          ? "bg-rose-100 text-rose-800"
                                          : "bg-emerald-100 text-emerald-800"
                                      }`}
                                    >
                                      {bp.paymentGateLocked ? "Tasks Locked Until Paid" : bp.status}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-600">
                                    Cycle #{bp.currentCycleNumber}: {bp.cycleLabel} · Initial 20%:{" "}
                                    <strong>${bp.initialDepositUsd}</strong> · 80% Balance:{" "}
                                    <strong>${bp.firstMonthBalanceUsd}</strong> · Due:{" "}
                                    <strong>${bp.amountDueNowUsd}</strong> on {bp.nextDueDate}
                                  </div>
                                </div>
                                );
                              })}
                              {clientInvoices.slice(0, 5).map((inv) => (
                                <div
                                  key={inv.id}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-1.5"
                                >
                                  <span>
                                    <strong>{inv.invoiceNo}</strong> · ${inv.amountUsd} ({inv.status})
                                  </span>
                                  <a
                                    href={`/api/portal/payments/invoice/${inv.invoiceNo}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-[#1D4ED8] hover:underline"
                                  >
                                    PDF →
                                  </a>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
                          <div className="font-bold text-[#0A192F] uppercase tracking-wider text-[11px] inline-flex items-center gap-1.5">
                            <CreditCard className="h-3.5 w-3.5 text-[#1D4ED8]" />
                            Payments, Project Task Units &amp; Inquiries
                          </div>
                          {clientPayments.length === 0 &&
                          clientUnits.length === 0 &&
                          clientInquiries.length === 0 ? (
                            <p className="text-slate-500">
                              No payments, project task units, or staffing inquiries on record.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {clientPayments.slice(0, 5).map((tx) => (
                                <div
                                  key={tx.id}
                                  className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 flex items-center justify-between"
                                >
                                  <span>
                                    {tx.orderRef} ({tx.provider}) · ${tx.amountUsd}
                                  </span>
                                  <span
                                    className={`font-bold ${
                                      tx.status === "PAID" ? "text-emerald-700" : "text-amber-700"
                                    }`}
                                  >
                                    {tx.status}
                                  </span>
                                </div>
                              ))}
                              {clientUnits.map((u) => (
                                <div
                                  key={u.id}
                                  className="rounded-lg border border-slate-200 px-3 py-1.5"
                                >
                                  Project Unit: <strong>{u.title}</strong> · {u.taskUnitsCount} × $
                                  {u.unitPriceUsd} = <strong>${u.totalAmountUsd}</strong> ({u.status})
                                </div>
                              ))}
                              {clientInquiries.map((inq) => (
                                <div
                                  key={inq.id}
                                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px]"
                                >
                                  Inquiry <strong>{inq.referenceCode}</strong> ({inq.status}):{" "}
                                  {inq.roleNeeded || inq.serviceLine}
                                </div>
                              ))}
                            </div>
                          )}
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


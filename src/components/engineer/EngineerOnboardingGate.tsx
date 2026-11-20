"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  FileSignature,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

interface EngineerOnboardingGateProps {
  name: string;
  email: string;
  profileCode: string;
  domainName?: string | null;
  accountStatus: string;
  signToken?: string | null;
  contractStatus?: string | null;
}

export function EngineerOnboardingGate({
  name,
  email,
  profileCode,
  domainName,
  accountStatus,
  signToken,
  contractStatus,
}: EngineerOnboardingGateProps) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  // Auto-refresh onboarding status so Admin acceptance & contract links appear live
  useEffect(() => {
    const timer = setInterval(() => {
      router.refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [router]);

  const handleRefresh = () => {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 600);
  };

  const handleSignOut = async () => {
    await fetch("/api/engineer/auth/logout", { method: "POST" });
    router.push("/engineer/login");
    router.refresh();
  };

  const adminAccepted =
    accountStatus === "CONTRACT_PENDING" ||
    accountStatus === "ACTIVE" ||
    Boolean(signToken);
  const contractSigned = contractStatus === "SIGNED" && accountStatus === "ACTIVE";

  return (
    <div className="min-h-[75vh] bg-[#F8FAFC] py-12 px-4">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xl space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#1D4ED8]">
                <ShieldCheck className="h-4 w-4" />
                Employer &amp; Engineer Portal Verification Gate
              </div>
              <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-[#0A0F1A]">
                Welcome, {name}
              </h1>
              <p className="text-xs text-slate-600">
                Account: <strong>{email}</strong> · ID: <strong>{profileCode}</strong>
                {domainName ? ` · Discipline: ${domainName}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                  adminAccepted
                    ? "bg-sky-100 text-sky-900 border border-sky-300"
                    : "bg-amber-100 text-amber-900 border border-amber-300"
                }`}
              >
                {adminAccepted ? "ADMIN ACCEPTED · SIGN CONTRACT" : "STATUS: PENDING"}
              </span>
            </div>
          </div>

          {/* 3-Step Onboarding Progress */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                Step 1 · Registered
              </div>
              <p className="text-[11px] text-emerald-700">
                Employer / Engineer Portal account created and saved.
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-1 ${
                adminAccepted
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-amber-300 bg-amber-50"
              }`}
            >
              <div
                className={`flex items-center gap-1.5 text-xs font-bold ${
                  adminAccepted ? "text-emerald-800" : "text-amber-900"
                }`}
              >
                {adminAccepted ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <Clock className="h-4 w-4" />
                )}
                Step 2 · Admin Review
              </div>
              <p className={`text-[11px] ${adminAccepted ? "text-emerald-700" : "text-amber-800"}`}>
                {adminAccepted
                  ? "Accepted by Via Codos Admin."
                  : "Currently in Pending state awaiting Admin acceptance."}
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 space-y-1 ${
                contractSigned
                  ? "border-emerald-200 bg-emerald-50"
                  : adminAccepted
                  ? "border-[#1D4ED8] bg-sky-50"
                  : "border-slate-200 bg-slate-50"
              }`}
            >
              <div
                className={`flex items-center gap-1.5 text-xs font-bold ${
                  contractSigned
                    ? "text-emerald-800"
                    : adminAccepted
                    ? "text-[#1D4ED8]"
                    : "text-slate-600"
                }`}
              >
                {adminAccepted ? (
                  <FileSignature className="h-4 w-4" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                Step 3 · Contract E-Sign
              </div>
              <p
                className={`text-[11px] ${
                  adminAccepted ? "text-slate-700" : "text-slate-500"
                }`}
              >
                {adminAccepted
                  ? "Sign Contract of Employment to unlock portal."
                  : "Unlocks after Admin accepts your registration."}
              </p>
            </div>
          </div>

          {adminAccepted && signToken ? (
            <div className="rounded-2xl border-2 border-[#1D4ED8] bg-gradient-to-r from-sky-50 via-white to-indigo-50 p-6 space-y-4">
              <div className="flex items-start gap-3">
                <FileSignature className="h-6 w-6 text-[#1D4ED8] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
                    Your Application Was Accepted — Sign Your Contract of Employment
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Via Codos Admin has accepted your account and issued your{" "}
                    <strong>Via Codos Contract of Employment (06_Employment_Contract.docx)</strong> for electronic signature. Portal tasks, client engagements, and management workspace access remain locked until you complete signing.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={`/sign/${signToken}`}
                  className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-6 py-3 text-sm font-bold text-white hover:bg-[#0A192F] transition shadow-md"
                >
                  <FileSignature className="h-4 w-4" />
                  Review &amp; Sign Contract of Employment →
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-6 space-y-3">
              <div className="flex items-start gap-3">
                <Clock className="h-6 w-6 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-heading text-lg font-bold text-[#0A0F1A]">
                    Account Currently in Pending State
                  </h2>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Your Employer / Engineer Portal account has been created and is currently{" "}
                    <strong>Pending Admin Review</strong>. Once an administrator accepts your registration, your{" "}
                    <strong>Contract of Employment</strong> E-Sign link will be dispatched here and to your email. You cannot access the Employer / Engineer Portal until Admin accepts and you sign the contract.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0A192F] hover:border-[#0A192F] transition disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                {refreshing ? "Checking status..." : "Refresh Approval Status"}
              </button>
              <Link
                href="/company/careers"
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Back to Careers
              </Link>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-red-300 hover:text-red-700 transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}


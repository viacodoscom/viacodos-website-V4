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

  const adminAccepted = accountStatus === "ACTIVE";
  const contractSigned = contractStatus === "SIGNED";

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
              <span className="rounded-full px-3.5 py-1.5 text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                STATUS: PENDING ADMIN APPROVAL
              </span>
            </div>
          </div>

          {/* 3-Step Onboarding Progress */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                Step 1 · Registered (Pending)
              </div>
              <p className="text-[11px] text-emerald-700">
                Application and portal credentials submitted successfully.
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
                Step 2 · Admin Approval
              </div>
              <p className={`text-[11px] ${adminAccepted ? "text-emerald-700" : "text-amber-800"}`}>
                {adminAccepted
                  ? "Approved — Employer Portal unlocked."
                  : "Awaiting Via Codos Admin approval to unlock your Employer Portal."}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                <FileSignature className="h-4 w-4" />
                Step 3 · Client Meeting &amp; Contract
              </div>
              <p className="text-[11px] text-slate-500">
                {contractSigned
                  ? "Employment agreement signed."
                  : "After client interviews & the Management meeting finish, Management releases your Employment Contract inside your portal."}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 flex items-start gap-3">
            <Lock className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-amber-950">
              <div className="font-bold text-sm">
                Pending Via Codos Admin Review
              </div>
              <p className="leading-relaxed">
                Your application is currently in the <strong>PENDING</strong> stage. Once a Via Codos Admin approves your registration request, you can log right into your Employer / Engineer Portal, join client interviews and meetings, and sign your Employment Agreement once Management releases it after the client meeting.
              </p>
              {signToken && contractStatus !== "SIGNED" && (
                <div className="pt-2">
                  <Link
                    href={`/sign/${signToken}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-1.5 font-bold text-white hover:bg-[#0A192F]"
                  >
                    <FileSignature className="h-3.5 w-3.5" />
                    Sign Released Employment Agreement →
                  </Link>
                </div>
              )}
            </div>
          </div>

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


"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { ViaCodosLogo } from "@/components/ViaCodosLogo";
import { ForgotPasswordOtpPanel } from "@/components/auth/ForgotPasswordOtpPanel";

export function AdminLoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(mfaRequired ? { totpCode } : {}),
        }),
      });
      const data = await res.json();
      if (data.mfaRequired && !res.ok) {
        setMfaRequired(true);
        setError(data.error || "Invalid authenticator code.");
      } else if (data.mfaRequired) {
        setMfaRequired(true);
      } else if (!res.ok) {
        setError(data.error || "Invalid credentials");
      } else {
        window.location.assign("/admin");
      }
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#0A192F] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <Link href="/" className="inline-block">
            <ViaCodosLogo dark size={42} />
          </Link>
          <h1 className="font-heading mt-5 text-2xl font-extrabold text-white">
            Via Codos Admin Control Center
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            Protected CMS, Legal &amp; E-Sign Governance, Talent Pipeline &amp; Audit Console
          </p>
        </div>

        {forgotMode ? (
          <div className="rounded-2xl border border-white/15 bg-white p-7 shadow-2xl">
            <ForgotPasswordOtpPanel
              role="ADMIN"
              initialIdentifier={email}
              onCancel={() => {
                setForgotMode(false);
                setError(null);
              }}
              onSuccess={(resolvedEmail, msg) => {
                setEmail(resolvedEmail);
                setPassword("");
                setForgotMode(false);
                setError(null);
                setNotice(msg);
              }}
            />
          </div>
        ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-white/15 bg-white p-7 shadow-2xl space-y-4"
        >
          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              ✓ {notice}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">Admin Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-[#0A0F1A]">Password</label>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(true);
                  setError(null);
                  setNotice(null);
                }}
                className="text-[11px] font-bold text-[#1D4ED8] hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
            />
          </div>

          {mfaRequired && (
            <div>
              <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                6-Digit Authenticator Code (MFA)
              </label>
              <input
                required
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                className="w-full rounded-xl border border-[#1D4ED8] bg-sky-50/40 px-3.5 py-2.5 text-sm font-mono tracking-widest focus:border-[#0A192F] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A192F] py-3 text-sm font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            <Shield className="h-4 w-4" />
            {loading ? "Authenticating..." : "Sign In to /admin"}
          </button>

          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
            <div className="font-bold text-[#0A192F]">Administrator Access</div>
            <div>Sign in with the administrator credentials configured in your `.env` setup.</div>
          </div>
        </form>
        )}

        <div className="text-center text-xs text-slate-300">
          <Link href="/" className="hover:text-white">
            ← Return to Via Codos Corporate Website
          </Link>
        </div>
      </div>
    </div>
  );
}


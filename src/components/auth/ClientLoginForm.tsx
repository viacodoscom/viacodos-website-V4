"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, ArrowRight } from "lucide-react";
import { ViaCodosLogo } from "@/components/ViaCodosLogo";
import { ForgotPasswordOtpPanel } from "@/components/auth/ForgotPasswordOtpPanel";

export function ClientLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [forgotMode, setForgotMode] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid credentials");
      } else {
        const nextParam =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("next")
            : null;
        const safeNext =
          nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
            ? nextParam
            : "/portal";
        router.push(safeNext);
        router.refresh();
      }
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#F8FAFC] flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <Link href="/" className="inline-block">
            <ViaCodosLogo size={40} />
          </Link>
          <h1 className="font-heading mt-5 text-2xl font-extrabold text-[#0A0F1A]">
            Client Portal Sign In
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            Access approved talent dossiers, Agent interviews, 3-way management meetings &amp; contracts.
          </p>
        </div>

        {forgotMode ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <ForgotPasswordOtpPanel
              role="CLIENT"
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
          className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm space-y-4"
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
            <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">Work Email</label>
            <input
              required
              suppressHydrationWarning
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
              suppressHydrationWarning
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            suppressHydrationWarning
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A192F] py-3 text-sm font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {loading ? "Signing In..." : "Sign In to Client Portal"}
          </button>

          <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3 text-[11px] text-slate-600">
            Sign in with your verified organization credentials, or register a new client account below.
          </div>
        </form>
        )}

        <div className="text-center text-xs text-slate-600">
          New organization?{" "}
          <Link
            href="/portal/register"
            className="font-bold text-[#0A0F1A] hover:text-[#1D4ED8] inline-flex items-center gap-1"
          >
            Register &amp; Verify Company <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}


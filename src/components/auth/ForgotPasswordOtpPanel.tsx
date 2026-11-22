"use client";

import React, { useState } from "react";
import { ArrowLeft, CheckCircle2, KeyRound, Lock, Mail } from "lucide-react";

interface ForgotPasswordOtpPanelProps {
  role: "ADMIN" | "CLIENT" | "ENGINEER";
  initialIdentifier?: string;
  onCancel: () => void;
  onSuccess: (resolvedEmail: string, successMessage: string) => void;
}

export function ForgotPasswordOtpPanel({
  role,
  initialIdentifier = "",
  onCancel,
  onSuccess,
}: ForgotPasswordOtpPanelProps) {
  const [step, setStep] = useState<"REQUEST" | "VERIFY_OTP" | "RESET">("REQUEST");
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [otpCode, setOtpCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!identifier.trim()) {
      setError(
        role === "ENGINEER"
          ? "Enter your registered email or Staff ID."
          : "Enter your registered email address."
      );
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          action: "REQUEST_OTP",
          identifier: identifier.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to send OTP key.");
        return;
      }
      setInfo(data.message || "6-digit OTP verification key sent to your email.");
      setStep("VERIFY_OTP");
    } catch {
      setError("Network error while sending OTP key.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.trim().length !== 6) {
      setError("Enter the 6-digit OTP key sent to your email.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          action: "VERIFY_OTP",
          identifier: identifier.trim(),
          otpCode: otpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid or expired OTP key.");
        return;
      }
      setResetToken(String(data.resetToken || ""));
      setInfo(data.message || "OTP verified. Enter your new password below.");
      setStep("RESET");
    } catch {
      setError("Network error while verifying OTP key.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          action: "RESET_PASSWORD",
          identifier: identifier.trim(),
          resetToken,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update password.");
        return;
      }
      onSuccess(
        String(data.identifier || identifier.trim()),
        data.message || "Password updated! Sign in with your new password."
      );
    } catch {
      setError("Network error while updating password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            {step === "REQUEST"
              ? "Step 1 of 3 · Request Email OTP"
              : step === "VERIFY_OTP"
                ? "Step 2 of 3 · Enter Email OTP Key"
                : "Step 3 of 3 · Set New Password"}
          </div>
          <h2 className="font-heading text-base font-extrabold text-[#0A0F1A]">
            Reset Password via Email OTP
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-[#0A192F]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
        </button>
      </div>

      {info && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-[#0A192F]">
          {info}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {step === "REQUEST" && (
        <form onSubmit={handleRequestOtp} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
              {role === "ENGINEER" ? "Registered Email or Staff ID" : "Registered Email Address"}
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                required
                type={role === "ENGINEER" ? "text" : "email"}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  role === "ENGINEER" ? "VC-IT-102 or engineer@viacodos.com" : "name@company.com"
                }
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A192F] py-3 text-sm font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {loading ? "Sending OTP Key..." : "Send OTP Key to Email →"}
          </button>
        </form>
      )}

      {step === "VERIFY_OTP" && (
        <form onSubmit={handleVerifyOtp} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
              6-Digit OTP Key (Sent to Your Email)
            </label>
            <input
              required
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="w-full rounded-xl border border-[#1D4ED8] bg-sky-50/40 px-4 py-3 text-center font-mono text-lg tracking-[0.4em] font-bold text-[#0A192F] focus:border-[#0A192F] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || otpCode.length !== 6}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#1D4ED8] py-3 text-sm font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {loading ? "Verifying OTP..." : "Verify OTP Key →"}
          </button>
          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <button
              type="button"
              onClick={() => {
                setStep("REQUEST");
                setOtpCode("");
                setError(null);
              }}
              className="hover:underline font-semibold"
            >
              Change email / ID
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRequestOtp()}
              className="text-[#1D4ED8] font-bold hover:underline"
            >
              Resend OTP Key
            </button>
          </div>
        </form>
      )}

      {step === "RESET" && (
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
              New Password (min 8 characters)
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
              Confirm New Password
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                required
                minLength={8}
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {loading ? "Saving Password..." : "Change Password & Return to Login →"}
          </button>
        </form>
      )}
    </div>
  );
}


"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Globe2,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { WORLD_COUNTRIES } from "@/lib/countries";
import { sanitizePhoneInput } from "@/lib/sanitize";

const EXPERTISE_LEVELS = [
  {
    id: "Junior (1–2 yrs)",
    title: "Junior Specialist (1–2 yrs)",
    desc: "Implementation, UI components, QA automation & guided feature delivery.",
  },
  {
    id: "Mid-Level (3–5 yrs)",
    title: "Mid-Level Engineer (3–5 yrs)",
    desc: "Independent full-stack, backend APIs, cloud workflows & sprint ownership.",
  },
  {
    id: "Senior (5–8 yrs)",
    title: "Senior Architect / Lead (5–8 yrs)",
    desc: "System design, high-scale APIs, legacy modernization & code leadership.",
  },
  {
    id: "Principal / Staff (8+ yrs)",
    title: "Principal / Staff Architect (8+ yrs)",
    desc: "Enterprise architecture, multi-region scalability, AI/ML & mainframe cores.",
  },
  {
    id: "Full Managed Project Pod",
    title: "Full Managed Project Pod",
    desc: "Cross-functional team (Architect + Developers + QA + PM) delivering end-to-end.",
  },
];

const COST_SAVING_PRESETS = [
  "40% cost savings vs local market",
  "50% cost savings vs local market",
  "60%+ cost savings vs local market",
  "Fixed milestone budget optimization",
];

export interface ProjectQuoteClientPrefill {
  name?: string | null;
  email?: string | null;
  company?: string | null;
  phone?: string | null;
  verificationStatus?: string | null;
}

export function ProjectQuotePipelineForm({
  onClose,
  isClientLoggedIn = false,
  clientPrefill = null,
  onLoginSuccess,
}: {
  onClose?: () => void;
  isClientLoggedIn?: boolean;
  clientPrefill?: ProjectQuoteClientPrefill | null;
  onLoginSuccess?: (client: ProjectQuoteClientPrefill) => void;
}) {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(Boolean(isClientLoggedIn));
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Client Info
  const [name, setName] = useState(clientPrefill?.name || "");
  const [email, setEmail] = useState(clientPrefill?.email || "");
  const [company, setCompany] = useState(clientPrefill?.company || "");
  const [phone, setPhone] = useState(clientPrefill?.phone || "");

  useEffect(() => {
    setIsAuthenticated(Boolean(isClientLoggedIn));
  }, [isClientLoggedIn]);

  useEffect(() => {
    if (!clientPrefill) return;
    if (clientPrefill.name) setName((prev) => prev || clientPrefill.name || "");
    if (clientPrefill.email) setEmail((prev) => prev || clientPrefill.email || "");
    if (clientPrefill.company) setCompany((prev) => prev || clientPrefill.company || "");
    if (clientPrefill.phone) setPhone((prev) => prev || clientPrefill.phone || "");
  }, [clientPrefill]);

  const handleInlineClientLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginLoading) return;
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await fetch("/api/portal/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Invalid email or password.");
        return;
      }
      const signedClient: ProjectQuoteClientPrefill = {
        name: data.client?.name || "",
        email: data.client?.email || loginEmail.trim(),
        company: data.client?.companyName || "",
        verificationStatus: data.client?.verificationStatus || null,
      };
      if (signedClient.name) setName(signedClient.name);
      if (signedClient.email) setEmail(signedClient.email);
      if (signedClient.company) setCompany(signedClient.company);
      setIsAuthenticated(true);
      onLoginSuccess?.(signedClient);
      router.refresh();
    } catch {
      setLoginError("Network error signing in. Please try again.");
    } finally {
      setLoginLoading(false);
    }
  };

  // Step 2: Project Details (Deadline, Country, Cost Saving Expectations)
  const [projectTitle, setProjectTitle] = useState("");
  const [projectDeadline, setProjectDeadline] = useState("");
  const [targetCountry, setTargetCountry] = useState("United States");
  const [costSavingExpectation, setCostSavingExpectation] = useState(
    "50% cost savings vs local market"
  );
  const [message, setMessage] = useState("");

  // Step 3: Expertise Level -> Request a Quote
  const [expertiseLevel, setExpertiseLevel] = useState("Senior (5–8 yrs)");
  const [skillsText, setSkillsText] = useState("");
  const [headcount, setHeadcount] = useState("1");
  const [ndaRequired, setNdaRequired] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [referenceCode, setReferenceCode] = useState<string | null>(null);

  const goNextFromStep1 = () => {
    setErrorMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setErrorMsg("Please enter a valid business email address.");
      return;
    }
    setStep(2);
  };

  const goNextFromStep2 = () => {
    setErrorMsg(null);
    if (!projectTitle.trim()) {
      setErrorMsg("Please enter your project title or goal.");
      return;
    }
    if (!projectDeadline.trim()) {
      setErrorMsg("Please specify your target project deadline.");
      return;
    }
    if (!targetCountry.trim()) {
      setErrorMsg("Please select your target country market.");
      return;
    }
    if (message.trim().length < 10) {
      setErrorMsg("Please describe your project scope & deliverables (at least 10 characters).");
      return;
    }
    setStep(3);
  };

  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/staffing-inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          company: company.trim(),
          phone: phone.trim(),
          serviceLine: "Project-Based Software & Engineering Delivery",
          engagementModel: "PROJECT_BASED",
          projectTitle: projectTitle.trim(),
          projectDeadline: projectDeadline.trim(),
          targetCountry: targetCountry.trim(),
          costSavingExpectation: costSavingExpectation.trim(),
          expertiseLevel,
          skillsText: skillsText.trim(),
          headcount: Number(headcount || 1),
          message: message.trim(),
          ndaRequired,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to submit project quote request.");
        return;
      }
      setReferenceCode(data.referenceCode || "VC-REQ-SUBMITTED");
    } catch {
      setErrorMsg("Network error submitting quote request.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="space-y-5">
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 flex items-start gap-3 text-xs text-amber-950">
          <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <strong>Client Portal Login Required First:</strong> Please sign in with your Via Codos client account (or register your company) before sharing your project details and requesting a custom quote. Your quote and tailored CVs will sync directly into your Client Portal pipeline.
          </div>
        </div>

        <form onSubmit={handleInlineClientLogin} className="space-y-4">
          {loginError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {loginError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Business Email *
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Password *
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <Link
                href="/portal/register?next=/project-quote"
                className="font-bold text-[#1D4ED8] hover:underline"
              >
                New organization? Register Company →
              </Link>
              <Link
                href="/portal/login?next=/project-quote"
                className="text-slate-500 hover:text-[#0A0F1A] underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="flex items-center gap-2">
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={loginLoading}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition"
              >
                <Lock className="h-3.5 w-3.5" />
                {loginLoading ? "Signing In..." : "Sign In & Proceed →"}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  if (referenceCode) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 sm:p-8 space-y-4 text-center">
        <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" />
        <div className="inline-flex items-center gap-1.5 rounded-full bg-white border border-emerald-200 px-3 py-1 text-xs font-mono font-bold text-emerald-800">
          Quote Reference: {referenceCode}
        </div>
        <h3 className="font-heading text-xl font-extrabold text-[#0A0F1A]">
          Project Quote Request Received
        </h3>
        <p className="text-sm text-slate-700 max-w-xl mx-auto leading-relaxed">
          Thank you, <strong>{name}</strong>. Your project brief (<strong>{projectTitle}</strong> · Deadline:{" "}
          <strong>{projectDeadline}</strong> · Market: <strong>{targetCountry}</strong>) has entered our delivery pipeline.
          Via Codos Management will release tailored specialist CVs together with your{" "}
          <strong>Project Delivery Plan &amp; Deadline</strong> inside your Client Portal.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/portal"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
          >
            Open Client Portal Pipeline →
          </Link>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:border-[#0A192F]"
            >
              Back to Talent Bench
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmitQuote} className="space-y-5">
      {/* Pipeline Stepper */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { num: 1 as const, label: "1. Client Info", icon: User },
          { num: 2 as const, label: "2. Project Details", icon: Globe2 },
          { num: 3 as const, label: "3. Expertise Level", icon: Layers },
        ].map((item) => {
          const Icon = item.icon;
          const active = step === item.num;
          const passed = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => {
                if (item.num < step) setStep(item.num);
              }}
              className={`rounded-xl border px-3 py-2.5 text-left transition flex items-center gap-2 text-xs font-bold ${
                active
                  ? "border-[#1D4ED8] bg-sky-50 text-[#0A192F] ring-2 ring-[#1D4ED8]/20"
                  : passed
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 cursor-pointer"
                    : "border-slate-200 bg-slate-50 text-slate-400 cursor-default"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Step 1: Client Info */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Business Email *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jane@company.com"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Company / Organization
              </label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Acme Systems Inc."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Phone / WhatsApp
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                placeholder="+1 415 555 0199"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={goNextFromStep1}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
            >
              Next: Project Details <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Project Details (Deadline, Country, Cost Saving Expectations) */}
      {step === 2 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Project Title / Objective *
              </label>
              <input
                type="text"
                required
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                placeholder="e.g. Multi-tenant SaaS Portal MVP / Legacy ERP Modernization"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                <Calendar className="inline h-3.5 w-3.5 text-[#1D4ED8] mr-1" />
                Target Deadline *
              </label>
              <input
                type="text"
                required
                value={projectDeadline}
                onChange={(e) => setProjectDeadline(e.target.value)}
                placeholder="e.g. 2026-08-30 or 10 Weeks"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                <Globe2 className="inline h-3.5 w-3.5 text-[#1D4ED8] mr-1" />
                Your Country Market *
              </label>
              <select
                value={targetCountry}
                onChange={(e) => setTargetCountry(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
              >
                {WORLD_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.name}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#0A0F1A]">
              Cost Saving Expectations for Your Country Market *
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COST_SAVING_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCostSavingExpectation(preset)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                    costSavingExpectation === preset
                      ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:border-[#1D4ED8]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              required
              value={costSavingExpectation}
              onChange={(e) => setCostSavingExpectation(e.target.value)}
              placeholder="e.g. 50% cost saving vs US onshore rate / target total budget"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
              Project Scope, Features &amp; Deliverables *
            </label>
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe key deliverables, integrations, milestone expectations, and timeline constraints..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="flex justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
            <button
              type="button"
              onClick={goNextFromStep2}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
            >
              Next: Expertise Level <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Expertise Level -> Request a Quote */}
      {step === 3 && (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#0A0F1A] mb-2">
              Required Expertise Level *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {EXPERTISE_LEVELS.map((lvl) => {
                const selected = expertiseLevel === lvl.id;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setExpertiseLevel(lvl.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-[#1D4ED8] bg-sky-50 ring-2 ring-[#1D4ED8]/20"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="text-xs font-bold text-[#0A0F1A]">{lvl.title}</div>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{lvl.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Preferred Stack / Technologies (optional)
              </label>
              <input
                type="text"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                placeholder="e.g. Next.js, Node.js, PostgreSQL, AWS, AI"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#0A0F1A] mb-1">
                Team Size (Engineers)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={headcount}
                onChange={(e) => setHeadcount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-700 pt-1">
            <input
              type="checkbox"
              checked={ndaRequired}
              onChange={(e) => setNdaRequired(e.target.checked)}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              <ShieldCheck className="inline h-3.5 w-3.5 text-[#1D4ED8] mr-1" />
              Protect my project brief and intellectual property under Via Codos Mutual NDA-first governance.
            </span>
          </label>

          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-[11px] text-slate-700 space-y-1">
            <div className="font-bold text-[#0A192F]">Summary Before Quote Request:</div>
            <div>
              <strong>Client:</strong> {name} ({company || email}) · <strong>Project:</strong>{" "}
              {projectTitle}
            </div>
            <div>
              <strong>Deadline:</strong> {projectDeadline} · <strong>Market:</strong> {targetCountry} ·{" "}
              <strong>Savings Target:</strong> {costSavingExpectation}
            </div>
            <div>
              <strong>Expertise Level:</strong> {expertiseLevel} ({headcount} specialist(s))
            </div>
          </div>

          <div className="flex justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-full bg-[#1D4ED8] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50 transition shadow-sm"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {submitting ? "Submitting Quote Request..." : "Request a Quote →"}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

export function ProjectQuotePipelineModal({
  open,
  onClose,
  isClientLoggedIn = false,
  clientPrefill = null,
  onLoginSuccess,
}: {
  open: boolean;
  onClose: () => void;
  isClientLoggedIn?: boolean;
  clientPrefill?: ProjectQuoteClientPrefill | null;
  onLoginSuccess?: (client: ProjectQuoteClientPrefill) => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
              Project-Based Quote Pipeline
            </div>
            <h2 className="font-heading text-xl font-extrabold text-[#0A0F1A] mt-0.5">
              Let Us Know Your Project &amp; Get a Quote
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Share your project deadline, market cost-saving expectations, and required expertise level. Via Codos will respond with tailored CVs plus your project delivery plan &amp; deadline interface.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ProjectQuotePipelineForm
          onClose={onClose}
          isClientLoggedIn={isClientLoggedIn}
          clientPrefill={clientPrefill}
          onLoginSuccess={onLoginSuccess}
        />
      </div>
    </div>
  );
}

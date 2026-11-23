"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload, CheckCircle2, Sparkles, Briefcase, MapPin, FileSignature } from "lucide-react";
import {
  validateEmailAddress,
  validateNicOrPassport,
  validatePhoneNumber,
  validateRequiredHttpUrl,
} from "@/lib/sanitize";
import { findCountryByCode, WORLD_COUNTRIES } from "@/lib/countries";
import {
  CountryDropdown,
  PhoneCountryCodeInput,
} from "@/components/CountryPhoneSelectors";

interface JobPostingView {
  id: string;
  title: string;
  domainSlug: string;
  domainName: string;
  employmentType: string;
  location: string;
  experienceRequired: string;
  skills: string[];
  responsibilities: string[];
}

interface JobDomainView {
  slug: string;
  name: string;
  category: string;
}

export function CareersApplyClient({
  jobs,
  domains,
}: {
  jobs: JobPostingView[];
  domains: JobDomainView[];
}) {
  const router = useRouter();
  const [selectedJobId, setSelectedJobId] = useState<string>("");
  const [applicantName, setApplicantName] = useState("");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [countryCode, setCountryCode] = useState("LK");
  const [phoneCountryCode, setPhoneCountryCode] = useState("LK");
  const [phoneCodeSynced, setPhoneCodeSynced] = useState(true);
  const [applicantPhone, setApplicantPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [nicNumber, setNicNumber] = useState("");
  const [residentialAddress, setResidentialAddress] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [selectedDomain, setSelectedDomain] = useState(domains[0]?.name || "Software Engineering");
  const [isNewDomain, setIsNewDomain] = useState(false);
  const [customDomainName, setCustomDomainName] = useState("");
  const [domainCategory, setDomainCategory] = useState<"IT" | "MANAGEMENT">("IT");
  const [skills, setSkills] = useState("");
  const [yearsExperience, setYearsExperience] = useState(3);
  const [expectedMonthlyRateUsd, setExpectedMonthlyRateUsd] = useState("");
  const [summary, setSummary] = useState("");
  const [consentToProfile, setConsentToProfile] = useState(true);
  const [cvFile, setCvFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successInfo, setSuccessInfo] = useState<{
    domainName: string;
    autoCreatedDomain: boolean;
    profileCode?: string;
    redirectUrl?: string;
  } | null>(null);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const buildFullPhone = (rawLocal: string, codeOverride?: string) => {
    const trimmed = rawLocal.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("+")) return trimmed;
    const dial =
      (findCountryByCode(codeOverride || phoneCountryCode) ?? WORLD_COUNTRIES[0]).dialCode;
    return `${dial} ${trimmed.replace(/^0+/, "")}`.trim();
  };

  const validateSingleField = (field: string, value: string, phoneCodeOverride?: string) => {
    let msg = "";
    if (field === "applicantName" && value.trim().length < 2) {
      msg = "Enter your full name (at least 2 characters).";
    } else if (field === "applicantEmail") {
      msg = validateEmailAddress(value).error || "";
    } else if (field === "applicantPhone") {
      const full = buildFullPhone(value, phoneCodeOverride);
      msg = validatePhoneNumber(full, true).error || "";
    } else if (field === "country" && !value.trim()) {
      msg = "Please select your country.";
    } else if (field === "nicNumber") {
      msg = validateNicOrPassport(value).error || "";
    } else if (field === "residentialAddress" && value.trim().length < 5) {
      msg = "Enter your full residential address (at least 5 characters).";
    } else if (field === "linkedinUrl") {
      msg =
        validateRequiredHttpUrl(
          value,
          "LinkedIn Profile URL",
          ["linkedin.com"],
          "https://linkedin.com/in/username"
        ).error || "";
    } else if (field === "githubUrl") {
      msg =
        validateRequiredHttpUrl(
          value,
          "GitHub Profile URL",
          ["github.com"],
          "https://github.com/username"
        ).error || "";
    } else if (field === "password" && value.length < 8) {
      msg = "Password must be at least 8 characters.";
    } else if (field === "confirmPassword" && value !== password) {
      msg = "Passwords do not match.";
    } else if (field === "skills" && value.split(",").map((s) => s.trim()).filter(Boolean).length === 0) {
      msg = "Enter at least one skill (comma separated).";
    }
    setFieldErrors((prev) => {
      if (!msg) {
        const next = { ...prev };
        delete next[field];
        return next;
      }
      return { ...prev, [field]: msg };
    });
    return !msg;
  };

  const handleApplyToRole = (job: JobPostingView) => {
    setSelectedJobId(job.id);
    setIsNewDomain(false);
    setSelectedDomain(job.domainName);
    setSkills(job.skills.join(", "));
    const el = document.getElementById("candidate-application-form");
    el?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const nextErrors: Record<string, string> = {};
    if (applicantName.trim().length < 2) {
      nextErrors.applicantName = "Enter your full name (at least 2 characters).";
    }
    const emailRes = validateEmailAddress(applicantEmail);
    if (!emailRes.valid && emailRes.error) nextErrors.applicantEmail = emailRes.error;

    const selectedCountry = findCountryByCode(countryCode) ?? WORLD_COUNTRIES[0];
    const fullPhoneValue = buildFullPhone(applicantPhone);
    const phoneRes = validatePhoneNumber(fullPhoneValue, true);
    if (!phoneRes.valid && phoneRes.error) nextErrors.applicantPhone = phoneRes.error;
    if (!selectedCountry) nextErrors.country = "Please select your country.";

    const nicRes = validateNicOrPassport(nicNumber);
    if (!nicRes.valid && nicRes.error) nextErrors.nicNumber = nicRes.error;

    if (residentialAddress.trim().length < 5) {
      nextErrors.residentialAddress = "Enter your full residential address (at least 5 characters).";
    }
    const linkedinRes = validateRequiredHttpUrl(
      linkedinUrl,
      "LinkedIn Profile URL",
      ["linkedin.com"],
      "https://linkedin.com/in/username"
    );
    if (!linkedinRes.valid && linkedinRes.error) nextErrors.linkedinUrl = linkedinRes.error;

    const githubRes = validateRequiredHttpUrl(
      githubUrl,
      "GitHub Profile URL",
      ["github.com"],
      "https://github.com/username"
    );
    if (!githubRes.valid && githubRes.error) nextErrors.githubUrl = githubRes.error;

    if (password.length < 8) {
      nextErrors.password = "Portal account password must be at least 8 characters long.";
    }
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Portal passwords do not match.";
    }
    if (isNewDomain && customDomainName.trim().length < 2) {
      nextErrors.customDomainName = "Enter the new domain name.";
    }
    if (skills.split(",").map((s) => s.trim()).filter(Boolean).length === 0) {
      nextErrors.skills = "Enter at least one technical or domain skill.";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setError("Please fix the highlighted validation errors before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("applicantName", applicantName.trim());
      fd.append("applicantEmail", emailRes.normalized);
      fd.append("country", selectedCountry.name);
      fd.append("countryCode", selectedCountry.code);
      fd.append("applicantPhone", phoneRes.normalized);
      fd.append("password", password);
      fd.append("nicNumber", nicRes.normalized);
      fd.append("residentialAddress", residentialAddress.trim());
      fd.append("linkedinUrl", linkedinRes.normalized);
      fd.append("githubUrl", githubRes.normalized);
      if (selectedJobId) fd.append("jobPostingId", selectedJobId);
      fd.append("selectedDomain", selectedDomain);
      if (isNewDomain && customDomainName.trim()) {
        fd.append("customDomainName", customDomainName.trim());
      }
      fd.append("domainCategory", domainCategory);
      fd.append("skills", skills);
      fd.append("yearsExperience", String(yearsExperience));
      if (expectedMonthlyRateUsd) fd.append("expectedMonthlyRateUsd", expectedMonthlyRateUsd);
      fd.append("summary", summary);
      fd.append("consentToProfile", consentToProfile ? "true" : "false");
      if (cvFile) fd.append("cv", cvFile);

      const res = await fetch("/api/careers/apply", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Application failed.");
      } else {
        setSuccessInfo({
          domainName: data.domainName,
          autoCreatedDomain: data.autoCreatedDomain,
          profileCode: data.profileCode,
          redirectUrl: data.redirectUrl || "/engineer",
        });
        router.push(data.redirectUrl || "/engineer");
        router.refresh();
      }
    } catch {
      setError("Network error submitting application.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-16">
      {/* Open Positions */}
      <div>
        <div className="mb-6">
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#1D4ED8]">
            Open Positions
          </span>
          <h2 className="font-heading mt-1 text-2xl sm:text-3xl font-extrabold text-[#0A0F1A]">
            Current Opportunities Across Domains
          </h2>
        </div>

        <div className="space-y-4">
          {jobs.map((job) => (
            <div
              key={job.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:border-[#0A192F] transition"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <span className="inline-block rounded-full bg-[#0A192F]/5 px-3 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                    {job.domainName}
                  </span>
                  <h3 className="font-heading mt-2 text-xl font-bold text-[#0A0F1A]">
                    {job.title}
                  </h3>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Briefcase className="h-3.5 w-3.5" /> {job.employmentType}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {job.location}
                    </span>
                    <span>• {job.experienceRequired}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleApplyToRole(job)}
                  className="rounded-full bg-[#0A192F] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1E3A8A] shrink-0"
                >
                  Apply for This Role →
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {job.skills.map((s, idx) => (
                  <span key={`${s}-${idx}`} className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                    {s}
                  </span>
                ))}
              </div>

              {job.responsibilities.length > 0 && (
                <ul className="mt-4 space-y-1 text-xs text-slate-600 list-disc list-inside">
                  {job.responsibilities.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Candidate Application Form (CV Upload, Skills, Experience, Auto-Domain Creation, Consent) */}
      <div id="candidate-application-form" className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-10">
        {successInfo ? (
          <div className="text-center max-w-xl mx-auto py-8 space-y-4">
            <div className="mx-auto h-14 w-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h3 className="font-heading text-2xl font-extrabold text-[#0A0F1A]">
              Portal Account Created — Status: Pending Admin Acceptance
            </h3>
            <p className="text-sm text-slate-600">
              Thank you, <strong>{applicantName}</strong>. Your Employer / Engineer Portal account (
              <strong>{successInfo.profileCode || "PENDING"}</strong>) under{" "}
              <strong>{successInfo.domainName}</strong> has been created and is now in a{" "}
              <strong>Pending</strong> state awaiting Via Codos Admin review. Once accepted, your Contract of Employment E-Sign link will be sent before full portal access unlocks.
              {successInfo.autoCreatedDomain &&
                " (A new domain was automatically registered for your specialization!)"}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href={successInfo.redirectUrl || "/engineer"}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-6 py-3 text-xs font-bold text-white hover:bg-[#0A192F]"
              >
                <FileSignature className="h-4 w-4" />
                Open Employer / Engineer Portal Status →
              </Link>
              <button
                type="button"
                onClick={() => {
                  setSuccessInfo(null);
                  setApplicantName("");
                  setApplicantEmail("");
                  setPassword("");
                  setConfirmPassword("");
                  setNicNumber("");
                  setResidentialAddress("");
                  setSkills("");
                  setSummary("");
                  setCvFile(null);
                }}
                className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-[#0A192F]"
              >
                Submit Another Application
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#1D4ED8]">
                <Sparkles className="h-4 w-4" />
                Candidate Application &amp; Talent Pool Pipeline
              </span>
              <h2 className="font-heading mt-1 text-2xl font-extrabold text-[#0A0F1A]">
                Apply to Join Via Codos
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Don&apos;t see your exact domain? Choose &ldquo;Create New Domain&rdquo; below — our system automatically registers new domains as candidates apply.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Full Name *
                </label>
                <input
                  required
                  type="text"
                  value={applicantName}
                  onChange={(e) => {
                    setApplicantName(e.target.value);
                    clearFieldError("applicantName");
                  }}
                  onBlur={(e) => validateSingleField("applicantName", e.target.value)}
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.applicantName
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.applicantName && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.applicantName}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Email Address *
                </label>
                <input
                  required
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={applicantEmail}
                  onChange={(e) => {
                    setApplicantEmail(e.target.value);
                    clearFieldError("applicantEmail");
                  }}
                  onBlur={(e) => validateSingleField("applicantEmail", e.target.value)}
                  placeholder="e.g. engineer@domain.com"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.applicantEmail
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.applicantEmail && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.applicantEmail}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Country *
                </label>
                <CountryDropdown
                  valueCode={countryCode}
                  hasError={Boolean(fieldErrors.country)}
                  onSelect={(c) => {
                    setCountryCode(c.code);
                    clearFieldError("country");
                    if (phoneCodeSynced) {
                      setPhoneCountryCode(c.code);
                    }
                  }}
                />
                {fieldErrors.country && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.country}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Phone / WhatsApp *
                </label>
                <PhoneCountryCodeInput
                  phoneCountryCode={phoneCountryCode}
                  hasError={Boolean(fieldErrors.applicantPhone)}
                  onCountryCodeChange={(c) => {
                    setPhoneCountryCode(c.code);
                    setPhoneCodeSynced(false);
                    if (applicantPhone.trim()) {
                      validateSingleField("applicantPhone", applicantPhone, c.code);
                    }
                  }}
                  phoneNumber={applicantPhone}
                  onPhoneNumberChange={(val) => {
                    setApplicantPhone(val);
                    clearFieldError("applicantPhone");
                  }}
                  onBlur={() => validateSingleField("applicantPhone", applicantPhone)}
                />
                {fieldErrors.applicantPhone && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.applicantPhone}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  National ID / NIC Number *
                </label>
                <input
                  required
                  type="text"
                  value={nicNumber}
                  onChange={(e) => {
                    setNicNumber(e.target.value);
                    clearFieldError("nicNumber");
                  }}
                  onBlur={(e) => validateSingleField("nicNumber", e.target.value)}
                  placeholder="e.g. 199812345678 / 981234567V"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.nicNumber
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.nicNumber && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.nicNumber}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Residential Address *
                </label>
                <input
                  required
                  type="text"
                  value={residentialAddress}
                  onChange={(e) => {
                    setResidentialAddress(e.target.value);
                    clearFieldError("residentialAddress");
                  }}
                  onBlur={(e) => validateSingleField("residentialAddress", e.target.value)}
                  placeholder="City / Street address for Employment Contract"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.residentialAddress
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.residentialAddress && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.residentialAddress}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  LinkedIn Profile URL *
                </label>
                <input
                  required
                  type="url"
                  value={linkedinUrl}
                  onChange={(e) => {
                    setLinkedinUrl(e.target.value);
                    clearFieldError("linkedinUrl");
                  }}
                  onBlur={(e) => validateSingleField("linkedinUrl", e.target.value)}
                  placeholder="https://linkedin.com/in/username"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.linkedinUrl
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.linkedinUrl && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.linkedinUrl}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  GitHub Profile URL *
                </label>
                <input
                  required
                  type="url"
                  value={githubUrl}
                  onChange={(e) => {
                    setGithubUrl(e.target.value);
                    clearFieldError("githubUrl");
                  }}
                  onBlur={(e) => validateSingleField("githubUrl", e.target.value)}
                  placeholder="https://github.com/username"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.githubUrl
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.githubUrl && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.githubUrl}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Employer / Engineer Portal Password *
                </label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearFieldError("password");
                  }}
                  onBlur={(e) => validateSingleField("password", e.target.value)}
                  placeholder="Create a password (min. 8 characters)"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.password
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.password && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.password}
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Confirm Portal Password *
                </label>
                <input
                  required
                  minLength={8}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    clearFieldError("confirmPassword");
                  }}
                  onBlur={(e) => validateSingleField("confirmPassword", e.target.value)}
                  placeholder="Re-enter portal password"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none ${
                    fieldErrors.confirmPassword
                      ? "border-red-500 focus:border-red-600"
                      : "border-slate-300 focus:border-[#0A192F]"
                  }`}
                />
                {fieldErrors.confirmPassword && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>
            </div>

            {/* Domain Selection or Auto-Create New Domain */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#0A0F1A]">Job Domain *</label>
                <button
                  type="button"
                  onClick={() => setIsNewDomain(!isNewDomain)}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  {isNewDomain ? "Select existing domain" : "+ Apply under a new domain"}
                </button>
              </div>

              {isNewDomain ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    type="text"
                    value={customDomainName}
                    onChange={(e) => setCustomDomainName(e.target.value)}
                    placeholder="Enter new domain (e.g. SAP ABAP, Embedded Rust)"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0A192F] focus:outline-none"
                  />
                  <select
                    value={domainCategory}
                    onChange={(e) => setDomainCategory(e.target.value as "IT" | "MANAGEMENT")}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-[#0A192F] focus:outline-none"
                  >
                    <option value="IT">IT &amp; Engineering Category</option>
                    <option value="MANAGEMENT">Management &amp; Operations Category</option>
                  </select>
                </div>
              ) : (
                <select
                  value={selectedDomain}
                  onChange={(e) => setSelectedDomain(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
                >
                  {domains.map((d) => (
                    <option key={d.slug} value={d.name}>
                      {d.name} ({d.category})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Key Skills (comma separated) *
                </label>
                <input
                  required
                  type="text"
                  value={skills}
                  onChange={(e) => setSkills(e.target.value)}
                  placeholder="e.g. TypeScript, Next.js, AWS, COBOL, IFRS"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Years of Experience *
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  max={45}
                  value={yearsExperience}
                  onChange={(e) => setYearsExperience(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Expected Monthly Rate (USD, optional)
                </label>
                <input
                  type="number"
                  value={expectedMonthlyRateUsd}
                  onChange={(e) => setExpectedMonthlyRateUsd(e.target.value)}
                  placeholder="e.g. 4500"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                  Upload CV / Resume (PDF, DOC, DOCX)
                </label>
                <label className="flex items-center gap-2 rounded-xl border border-dashed border-slate-400 bg-white px-3.5 py-2.5 text-xs text-slate-600 cursor-pointer hover:border-[#0A192F]">
                  <Upload className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                  <span className="truncate">
                    {cvFile ? cvFile.name : "Choose CV file..."}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setCvFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0F1A] mb-1">
                Professional Summary &amp; Key Projects
              </label>
              <textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Summarize your core systems, notable achievements, and industries..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#0A192F] focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={consentToProfile}
                onChange={(e) => setConsentToProfile(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0A192F]"
              />
              <span>
                <strong>Anonymized Talent Bench Consent:</strong> I consent to Via Codos screening my application and, upon approval, publishing an anonymized talent profile (Profile ID, skills, experience, and project track record — with my name, photo, and contact details removed).
              </span>
            </label>

            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-[#0A192F] flex items-center gap-2">
              <FileSignature className="h-4 w-4 text-[#1D4ED8] shrink-0" />
              <span>
                <strong>Portal Onboarding Flow:</strong> Submitting creates your Employer / Engineer Portal account in a{" "}
                <strong>Pending</strong> state. Once Via Codos Admin accepts your application, you will receive your{" "}
                <strong>Contract of Employment (06_Employment_Contract.docx)</strong> for electronic signature before portal access unlocks.
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto rounded-full bg-[#0A192F] px-8 py-3.5 text-sm font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50 transition"
            >
              {submitting ? "Creating Portal Account..." : "Register & Create Portal Account →"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}


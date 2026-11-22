import type { TalentProfile } from "@prisma/client";

export function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface PublicTalentProfile {
  id: string;
  profileCode: string;
  displayName: string | null;
  category: string;
  domainSlug: string;
  domainName: string;
  roleTitle: string;
  summary: string;
  skills: string[];
  yearsExperience: number;
  projects: Array<{
    title: string;
    scope: string;
    outcome: string;
    stack?: string[];
  }>;
  industries: string[];
  availability: string;
  hourlyRateUsd: number;
  monthlyRateUsd: number;
  visibilityFlag: string;
  placementStatus: string;
  inActivePipeline?: boolean;
}

/**
 * Strips any internal/private candidate linkage and exposes only anonymized
 * engineering/management attributes under the public Profile ID.
 */
export function anonymizeTalentProfile(p: TalentProfile): PublicTalentProfile {
  return {
    id: p.id,
    profileCode: p.profileCode,
    displayName: null,
    category: p.category,
    domainSlug: p.domainSlug,
    domainName: p.domainName,
    roleTitle: p.roleTitle,
    summary: p.summary,
    skills: safeJsonParse<string[]>(p.skillsJson, []),
    yearsExperience: p.yearsExperience,
    projects: safeJsonParse<PublicTalentProfile["projects"]>(p.projectsJson, []),
    industries: safeJsonParse<string[]>(p.industriesJson, []),
    availability: p.availability,
    hourlyRateUsd: p.hourlyRateUsd,
    monthlyRateUsd: p.monthlyRateUsd,
    visibilityFlag: p.visibilityFlag,
    placementStatus: p.placementStatus,
  };
}

/**
 * Browser- and server-safe rich HTML sanitizer for stored/rendered CMS & contract HTML.
 * Strips active tags, inline event handlers, and dangerous URI schemes.
 */
export function sanitizeRichHtml(html: string | null | undefined): string {
  return String(html ?? "")
    .replace(/<\s*(script|iframe|object|embed|form|meta|link|base)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|iframe|object|embed|form|meta|link|base)[^>]*\/?\s*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript:|vbscript:|data:text\/html)/gi, "$1=$2#blocked-");
}

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const PHONE_ALLOWED_CHARS_RE = /^\+?[\d\s().-]+$/;
const NIC_PASSPORT_RE = /^(?:\d{9}[VX]|\d{12}|[A-Z0-9-]{5,20})$/;

/**
 * Strips letters and disallowed characters from phone inputs as the user types or pastes.
 */
export function sanitizePhoneInput(raw: string, allowLeadingPlus = true): string {
  const value = String(raw || "");
  if (!allowLeadingPlus) {
    return value.replace(/[^\d\s().-]/g, "");
  }
  const hasLeadingPlus = value.trimStart().startsWith("+");
  const stripped = value.replace(/[^\d\s().-]/g, "");
  return hasLeadingPlus ? `+${stripped}` : stripped;
}

export function validateEmailAddress(raw: string | null | undefined): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = String(raw || "").trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: "Email address is required." };
  }
  if (normalized.length > 254 || !EMAIL_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Please enter a valid email address (e.g. name@domain.com).",
    };
  }
  return { valid: true, normalized };
}

export function validatePhoneNumber(
  raw: string | null | undefined,
  required = false
): { valid: boolean; normalized: string; error?: string } {
  const normalized = String(raw || "").trim();
  if (!normalized) {
    if (required) {
      return { valid: false, normalized, error: "Phone / WhatsApp number is required." };
    }
    return { valid: true, normalized };
  }
  if (!PHONE_ALLOWED_CHARS_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Phone number may only contain digits, spaces, +, -, and parentheses.",
    };
  }
  const digits = normalized.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return {
      valid: false,
      normalized,
      error: "Please enter a valid phone number (7 to 15 digits, e.g. +94 77 123 4567).",
    };
  }
  return { valid: true, normalized };
}

export function validateNicOrPassport(raw: string | null | undefined): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = String(raw || "").trim().toUpperCase();
  if (!normalized) {
    return { valid: false, normalized, error: "National ID / NIC number is required." };
  }
  if (!NIC_PASSPORT_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Enter a valid NIC (e.g. 199812345678 or 981234567V) or Passport ID.",
    };
  }
  return { valid: true, normalized };
}

export function validateOptionalHttpUrl(
  raw: string | null | undefined,
  label = "URL"
): { valid: boolean; normalized: string; error?: string } {
  const normalized = String(raw || "").trim();
  if (!normalized) return { valid: true, normalized };
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, normalized, error: `${label} must start with http:// or https://` };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized, error: `Please enter a valid ${label} (e.g. https://...).` };
  }
}

export function validateRequiredHttpUrl(
  raw: string | null | undefined,
  label = "URL",
  allowedHostSuffixes?: string[],
  example?: string
): { valid: boolean; normalized: string; error?: string } {
  const normalized = String(raw || "").trim();
  if (!normalized) {
    return { valid: false, normalized, error: `${label} is required.` };
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, normalized, error: `${label} must start with http:// or https://` };
    }
    if (allowedHostSuffixes && allowedHostSuffixes.length > 0) {
      const host = parsed.hostname.toLowerCase();
      const hostOk = allowedHostSuffixes.some(
        (domain) => host === domain || host.endsWith(`.${domain}`)
      );
      if (!hostOk) {
        return {
          valid: false,
          normalized,
          error: `${label} must be a valid ${allowedHostSuffixes[0]} link${example ? ` (e.g. ${example})` : ""}.`,
        };
      }
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return {
      valid: false,
      normalized,
      error: `Please enter a valid ${label}${example ? ` (e.g. ${example})` : " (e.g. https://...)"}.`,
    };
  }
}


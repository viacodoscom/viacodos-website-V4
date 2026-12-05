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

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const NON_NAME_WORDS = new Set([
  "a",
  "an",
  "administration",
  "administrator",
  "ai",
  "analyst",
  "anonymized",
  "architect",
  "assurance",
  "audit",
  "backend",
  "bank",
  "base",
  "best",
  "bill",
  "black",
  "brown",
  "business",
  "call",
  "candidate",
  "card",
  "care",
  "cash",
  "certified",
  "chain",
  "chat",
  "city",
  "cloud",
  "code",
  "compliance",
  "consultant",
  "coordinator",
  "core",
  "cost",
  "cybersecurity",
  "data",
  "database",
  "dean",
  "dedicated",
  "developer",
  "devops",
  "director",
  "east",
  "edge",
  "engineer",
  "engineering",
  "enterprise",
  "executive",
  "experienced",
  "faith",
  "fast",
  "finance",
  "financial",
  "ford",
  "form",
  "free",
  "frontend",
  "full",
  "fund",
  "generative",
  "gold",
  "good",
  "grace",
  "gray",
  "green",
  "grid",
  "hard",
  "high",
  "hill",
  "hope",
  "host",
  "infrastructure",
  "java",
  "joy",
  "junior",
  "king",
  "lake",
  "lankan",
  "law",
  "lead",
  "leader",
  "line",
  "link",
  "list",
  "llm",
  "loan",
  "logistics",
  "long",
  "mail",
  "mainframe",
  "management",
  "manager",
  "mark",
  "meet",
  "ml",
  "mobile",
  "nest",
  "network",
  "next",
  "node",
  "north",
  "office",
  "officer",
  "open",
  "operations",
  "our",
  "pack",
  "page",
  "park",
  "paul",
  "perl",
  "plan",
  "port",
  "principal",
  "procurement",
  "product",
  "profile",
  "program",
  "project",
  "qa",
  "quality",
  "rate",
  "react",
  "read",
  "real",
  "risk",
  "rock",
  "role",
  "rose",
  "ruby",
  "rule",
  "rust",
  "sale",
  "scientist",
  "seasoned",
  "security",
  "senior",
  "shop",
  "short",
  "silver",
  "soft",
  "software",
  "south",
  "specialist",
  "spring",
  "sri",
  "stack",
  "staff",
  "step",
  "supply",
  "swift",
  "system",
  "systems",
  "talent",
  "task",
  "tax",
  "team",
  "technical",
  "test",
  "the",
  "this",
  "time",
  "town",
  "tree",
  "unit",
  "user",
  "veteran",
  "vetted",
  "view",
  "well",
  "west",
  "white",
  "wood",
  "work",
  "young",
  "zoom",
]);

function looksLikeCandidateNamePhrase(phrase: string): boolean {
  const words = phrase
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  return words.every((w) => {
    const clean = w.toLowerCase().replace(/[^a-z]/g, "");
    if (!clean) return false;
    if (clean === "de" || clean === "del" || clean === "da" || clean === "van" || clean === "von" || clean === "al") {
      return true;
    }
    return !NON_NAME_WORDS.has(clean);
  });
}

/**
 * Redacts candidate personal names and raw email addresses from summary/project copy
 * before exposing talent or management profiles publicly or pre-NDA.
 */
export function anonymizeTalentText(
  rawText: string | null | undefined,
  options?: { displayName?: string | null }
): string {
  let text = String(rawText ?? "").trim();
  if (!text) return "";

  text = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[redacted]");

  const rawName = String(options?.displayName ?? "").trim();
  const hasRealName =
    rawName.length >= 2 &&
    !/^VC-(?:IT|MG)-\d+/i.test(rawName) &&
    !/^(?:candidate|specialist|engineer|unnamed|unknown)$/i.test(rawName);

  if (hasRealName) {
    const nameTokens = rawName.split(/\s+/).filter(Boolean);
    const flexNamePattern = nameTokens.map(escapeRegExp).join("\\s+");
    const fullNameRe = new RegExp(`(^|[.!?]\\s+|\\b)${flexNamePattern}(?:'s|’s)?\\b`, "gi");
    text = text.replace(fullNameRe, (match, prefix = "", offset) => {
      const hasPossessive = /(?:'s|’s)$/i.test(match);
      const isSentenceStart = offset === 0 || /[.!?]\s+$/.test(prefix);
      const base = isSentenceStart ? "This specialist" : "this specialist";
      return `${prefix}${hasPossessive ? `${base}'s` : base}`;
    });

    for (const token of nameTokens) {
      const cleanToken = token.replace(/[^a-zA-Z'’-]/g, "");
      const alpha = cleanToken.toLowerCase().replace(/[^a-z]/g, "");
      if (alpha.length < 4 || NON_NAME_WORDS.has(alpha)) continue;
      const tokenRe = new RegExp(`(^|[.!?]\\s+|\\b)${escapeRegExp(cleanToken)}(?:'s|’s)?\\b`, "gi");
      text = text.replace(tokenRe, (match, prefix = "", offset) => {
        const hasPossessive = /(?:'s|’s)$/i.test(match);
        const isSentenceStart = offset === 0 || /[.!?]\s+$/.test(prefix);
        const base = isSentenceStart ? "This specialist" : "this specialist";
        return `${prefix}${hasPossessive ? `${base}'s` : base}`;
      });
    }
  }

  // Fallback for seeded/imported bios that start with "<Full Name> is a/an ..." even if displayName was null or differs
  const leadingMatch = text.match(
    /^([A-Z][a-zA-Z'’-]{1,24}(?:\s+(?:(?:de|del|da|van|von|al)\s+)?[A-Z][a-zA-Z'’-]{1,24}){1,3})(\s+(?:is\s+(?:a|an)\b|has\s+\d|brings\s+|specializes\s+in\b|holds\s+))/
  );
  if (leadingMatch && looksLikeCandidateNamePhrase(leadingMatch[1])) {
    text = `This specialist${leadingMatch[2]}${text.slice(leadingMatch[0].length)}`;
  }

  return text;
}

/**
 * Strips any internal/private candidate linkage and exposes only anonymized
 * engineering/management attributes under the public Profile ID.
 */
export function anonymizeTalentProfile(p: TalentProfile): PublicTalentProfile {
  const anonymizeOpts = { displayName: p.displayName };
  const projects = safeJsonParse<PublicTalentProfile["projects"]>(p.projectsJson, []).map(
    (proj) => ({
      ...proj,
      title: anonymizeTalentText(proj.title, anonymizeOpts),
      scope: anonymizeTalentText(proj.scope, anonymizeOpts),
      outcome: anonymizeTalentText(proj.outcome, anonymizeOpts),
      stack: Array.isArray(proj.stack) ? uniqueStrings(proj.stack) : proj.stack,
    })
  );
  return {
    id: p.id,
    profileCode: p.profileCode,
    displayName: null,
    category: p.category,
    domainSlug: p.domainSlug,
    domainName: p.domainName,
    roleTitle: anonymizeTalentText(p.roleTitle, anonymizeOpts),
    summary: anonymizeTalentText(p.summary, anonymizeOpts),
    skills: uniqueStrings(safeJsonParse<string[]>(p.skillsJson, [])),
    yearsExperience: p.yearsExperience,
    projects,
    industries: uniqueStrings(safeJsonParse<string[]>(p.industriesJson, [])),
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

/**
 * Sanitizes a CSS object-position value ("X% Y%") for circular avatars,
 * clamping X and Y percentages to [0, 100] and defaulting to "50% 0%".
 */
export function normalizeImagePosition(raw: string | null | undefined): string {
  const value = String(raw || "").trim();
  const match = value.match(/^(\d{1,3})%\s+(\d{1,3})%$/);
  if (!match) return "50% 0%";
  const x = Math.min(100, Math.max(0, Number(match[1])));
  const y = Math.min(100, Math.max(0, Number(match[2])));
  return `${x}% ${y}%`;
}

/** Parses a normalized "X% Y%" object-position string into numeric X and Y percentages. */
export function parseImagePosition(raw: string | null | undefined): { x: number; y: number } {
  const [xStr, yStr] = normalizeImagePosition(raw).split(" ");
  return { x: Number(xStr.replace("%", "")), y: Number(yStr.replace("%", "")) };
}

/** Validates an uploaded or curated image URL for team member cards. */
export function sanitizeTeamImageUrl(raw: string | null | undefined): string | null {
  const value = String(raw || "").trim();
  if (!value) return null;
  if (value.startsWith("/assets/") || value.startsWith("/api/media/")) {
    return value.includes("..") ? null : value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return null;
}


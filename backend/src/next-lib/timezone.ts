export interface TimezoneOption {
  id: string;
  offsetMinutes: number;
  offsetLabel: string;
  label: string;
}

export interface WorldTimeConversion {
  timeZone: string;
  offsetLabel: string;
  formatted: string;
  shortTime: string;
}

export const MAJOR_GLOBAL_TIMEZONES: string[] = [
  "UTC",
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Toronto",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Dubai",
  "Asia/Colombo",
  "Asia/Kolkata",
  "Asia/Dhaka",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
];

const FALLBACK_TIMEZONES: string[] = [
  "UTC",
  "Pacific/Midway",
  "Pacific/Honolulu",
  "America/Anchorage",
  "America/Los_Angeles",
  "America/Phoenix",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Toronto",
  "America/Halifax",
  "America/Sao_Paulo",
  "America/Argentina/Buenos_Aires",
  "Atlantic/Azores",
  "Europe/London",
  "Europe/Dublin",
  "Europe/Lisbon",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Amsterdam",
  "Europe/Madrid",
  "Europe/Rome",
  "Europe/Zurich",
  "Europe/Athens",
  "Europe/Istanbul",
  "Africa/Cairo",
  "Africa/Johannesburg",
  "Asia/Jerusalem",
  "Asia/Riyadh",
  "Asia/Dubai",
  "Asia/Karachi",
  "Asia/Colombo",
  "Asia/Kolkata",
  "Asia/Kathmandu",
  "Asia/Dhaka",
  "Asia/Bangkok",
  "Asia/Jakarta",
  "Asia/Singapore",
  "Asia/Hong_Kong",
  "Asia/Shanghai",
  "Asia/Taipei",
  "Asia/Seoul",
  "Asia/Tokyo",
  "Australia/Perth",
  "Australia/Adelaide",
  "Australia/Sydney",
  "Pacific/Auckland",
];

const validTzCache = new Map<string, boolean>();
const offsetFormatterCache = new Map<string, Intl.DateTimeFormat>();
const slotFormatterCache = new Map<string, Intl.DateTimeFormat>();
const instantFormatterCache = new Map<string, Intl.DateTimeFormat>();
const shortFormatterCache = new Map<string, Intl.DateTimeFormat>();
const allTimezoneOptionsCache = new Map<string, TimezoneOption[]>();
let cachedRawZoneIds: string[] | null = null;
let cachedDetectedTz: string | null = null;

function getCachedFormatter(
  cache: Map<string, Intl.DateTimeFormat>,
  key: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  let fmt = cache.get(key);
  if (!fmt) {
    if (cache.size > 600) cache.clear();
    fmt = new Intl.DateTimeFormat("en-US", options);
    cache.set(key, fmt);
  }
  return fmt;
}

export function isValidIanaTimezone(timeZone: string): boolean {
  const clean = String(timeZone || "").trim();
  if (!clean) return false;
  const cached = validTzCache.get(clean);
  if (cached !== undefined) return cached;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: clean });
    validTzCache.set(clean, true);
    return true;
  } catch {
    validTzCache.set(clean, false);
    return false;
  }
}

export function detectLocalTimezone(): string {
  if (cachedDetectedTz) return cachedDetectedTz;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidIanaTimezone(tz)) {
      cachedDetectedTz = tz;
      return tz;
    }
  } catch {
    // Fallback below
  }
  return "UTC";
}

export function getRawIanaTimezoneIds(): string[] {
  if (cachedRawZoneIds) return cachedRawZoneIds;
  const intlWithSupported = Intl as typeof Intl & {
    supportedValuesOf?: (key: string) => string[];
  };
  let raw: string[] = [];
  try {
    if (typeof intlWithSupported.supportedValuesOf === "function") {
      raw = intlWithSupported.supportedValuesOf("timeZone");
    }
  } catch {
    raw = [];
  }
  const combined = new Set<string>(["UTC", ...(raw.length > 0 ? raw : FALLBACK_TIMEZONES)]);
  cachedRawZoneIds = Array.from(combined);
  return cachedRawZoneIds;
}

/**
 * Computes the signed UTC offset in minutes for `timeZone` at instant `date`.
 * Positive means ahead of UTC (e.g., Asia/Colombo -> +330).
 */
export function getTimeZoneOffsetMinutes(timeZone: string, date: Date = new Date()): number {
  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : "UTC";
  if (safeTz === "UTC" || safeTz === "Etc/UTC" || safeTz === "GMT") return 0;

  const formatter = getCachedFormatter(offsetFormatterCache, safeTz, {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const getNum = (type: string): number => {
    const val = parts.find((p) => p.type === type)?.value;
    return val ? Number.parseInt(val, 10) : 0;
  };

  let hour = getNum("hour");
  if (hour === 24) hour = 0;

  const asUtcMs = Date.UTC(
    getNum("year"),
    Math.max(0, getNum("month") - 1),
    getNum("day"),
    hour,
    getNum("minute"),
    getNum("second")
  );
  const utcSecondsMs = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtcMs - utcSecondsMs) / 60000);
}

export function formatUtcOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "UTC+00:00";
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hours = String(Math.floor(abs / 60)).padStart(2, "0");
  const mins = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hours}:${mins}`;
}

export function getAllTimezoneOptions(referenceDate: Date = new Date()): TimezoneOption[] {
  const safeDate = Number.isNaN(referenceDate.getTime()) ? new Date() : referenceDate;
  const dayKey = safeDate.toISOString().slice(0, 10);
  const cached = allTimezoneOptionsCache.get(dayKey);
  if (cached) return cached;

  const ids = getRawIanaTimezoneIds();
  const list: TimezoneOption[] = ids.map((id) => {
    const offsetMinutes = getTimeZoneOffsetMinutes(id, safeDate);
    const offsetLabel = formatUtcOffsetLabel(offsetMinutes);
    return {
      id,
      offsetMinutes,
      offsetLabel,
      label: `(${offsetLabel}) ${id.replace(/_/g, " ")}`,
    };
  });

  list.sort((a, b) => {
    if (a.offsetMinutes !== b.offsetMinutes) return a.offsetMinutes - b.offsetMinutes;
    if (a.id === "UTC") return -1;
    if (b.id === "UTC") return 1;
    return a.id.localeCompare(b.id);
  });

  if (allTimezoneOptionsCache.size > 12) allTimezoneOptionsCache.clear();
  allTimezoneOptionsCache.set(dayKey, list);
  return list;
}

/**
 * Formats an instant `Date` or ISO string into `YYYY-MM-DDTHH:mm` in `timeZone`
 * suitable for `<input type="datetime-local" />`.
 */
export function getLocalSlotInputValue(dateInput: Date | string, timeZone: string): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return "";
  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : "UTC";

  const parts = getCachedFormatter(slotFormatterCache, safeTz, {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  let hour = get("hour");
  if (hour === "24") hour = "00";
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/**
 * Converts a wall-clock `YYYY-MM-DDTHH:mm` string interpreted in `timeZone`
 * into an exact UTC ISO-8601 timestamp string.
 */
export function localSlotToUtcIso(localSlot: string, timeZone: string): string {
  const clean = String(localSlot || "").trim();
  if (!clean) return new Date().toISOString();

  // If already has explicit timezone offset / Z, normalize to ISO directly
  if (/Z$|[+-]\d{2}:?\d{2}$/i.test(clean)) {
    const parsed = new Date(clean);
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  }

  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) {
    const fallback = new Date(clean);
    return Number.isNaN(fallback.getTime()) ? new Date().toISOString() : fallback.toISOString();
  }

  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  const hour = Number.parseInt(m[4], 10);
  const minute = Number.parseInt(m[5], 10);
  const second = m[6] ? Number.parseInt(m[6], 10) : 0;

  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : "UTC";
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second, 0);

  const offset1Ms = getTimeZoneOffsetMinutes(safeTz, new Date(utcGuess)) * 60_000;
  let resolvedMs = utcGuess - offset1Ms;
  const offset2Ms = getTimeZoneOffsetMinutes(safeTz, new Date(resolvedMs)) * 60_000;
  if (offset2Ms !== offset1Ms) {
    resolvedMs = utcGuess - offset2Ms;
  }
  return new Date(resolvedMs).toISOString();
}

export function formatInstantInTimezone(
  instantInput: Date | string,
  timeZone: string,
  options?: { includeZoneName?: boolean }
): string {
  const date = typeof instantInput === "string" ? new Date(instantInput) : instantInput;
  if (Number.isNaN(date.getTime())) return String(instantInput || "");
  const safeTz = isValidIanaTimezone(timeZone) ? timeZone : "UTC";
  const includeZoneName = options?.includeZoneName !== false;

  return getCachedFormatter(
    instantFormatterCache,
    `${safeTz}|${includeZoneName ? "1" : "0"}`,
    {
      timeZone: safeTz,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      ...(includeZoneName ? { timeZoneName: "short" } : {}),
    }
  ).format(date);
}

export function getWorldTimeConversions(
  instantInput: Date | string,
  zones: string[] = MAJOR_GLOBAL_TIMEZONES
): WorldTimeConversion[] {
  const date = typeof instantInput === "string" ? new Date(instantInput) : instantInput;
  if (Number.isNaN(date.getTime())) return [];

  const uniqueZones = Array.from(new Set(zones.filter((z) => isValidIanaTimezone(z))));
  return uniqueZones.map((tz) => {
    const offsetLabel = formatUtcOffsetLabel(getTimeZoneOffsetMinutes(tz, date));
    const formatted = formatInstantInTimezone(date, tz);
    const shortTime = getCachedFormatter(shortFormatterCache, tz, {
      timeZone: tz,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
    return { timeZone: tz, offsetLabel, formatted, shortTime };
  });
}

export function getAllTimezoneConversions(
  instantInput: Date | string,
  searchQuery = ""
): WorldTimeConversion[] {
  const date = typeof instantInput === "string" ? new Date(instantInput) : instantInput;
  if (Number.isNaN(date.getTime())) return [];

  const q = searchQuery.trim().toLowerCase();
  const options = getAllTimezoneOptions(date).filter((opt) => {
    if (!q) return true;
    return (
      opt.id.toLowerCase().includes(q) ||
      opt.label.toLowerCase().includes(q) ||
      opt.offsetLabel.toLowerCase().includes(q)
    );
  });

  return options.map((opt) => {
    const formatted = formatInstantInTimezone(date, opt.id);
    const shortTime = getCachedFormatter(shortFormatterCache, opt.id, {
      timeZone: opt.id,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date);
    return {
      timeZone: opt.id,
      offsetLabel: opt.offsetLabel,
      formatted,
      shortTime,
    };
  });
}

export const SRI_LANKA_TIMEZONE = "Asia/Colombo";

export function formatMeetingScheduleSummary(
  instantInput: Date | string,
  clientTimezone?: string | null
): {
  clientTimezone: string;
  clientTimeLabel: string;
  lkTimeLabel: string;
  utcTimeLabel: string;
} {
  const safeClientTz =
    clientTimezone && isValidIanaTimezone(clientTimezone) ? clientTimezone.trim() : "UTC";
  return {
    clientTimezone: safeClientTz,
    clientTimeLabel: `${formatInstantInTimezone(instantInput, safeClientTz)} (${safeClientTz})`,
    lkTimeLabel: `${formatInstantInTimezone(instantInput, SRI_LANKA_TIMEZONE)} (LK Time · Asia/Colombo)`,
    utcTimeLabel: `${formatInstantInTimezone(instantInput, "UTC")} (UTC)`,
  };
}

export function getExternalMeetingPlatformLabel(rawUrl: string | null | undefined): string | null {
  const trimmed = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (host.includes("zoom.us") || host.includes("zoom.com")) return "Zoom";
    if (host.includes("meet.google.com")) return "Google Meet";
    if (host.includes("teams.microsoft.com") || host.includes("teams.live.com")) return "Microsoft Teams";
    if (host.includes("webex.com")) return "Cisco Webex";
    if (host.includes("whereby.com")) return "Whereby";
    return "Third-Party Platform";
  } catch {
    return "Third-Party Platform";
  }
}


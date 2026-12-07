/**
 * Browser- and server-safe interview attendance & live meeting completion rules.
 */

export type LiveMeetingPlatform =
  | "VIACODOS"
  | "ZOOM"
  | "TEAMS"
  | "GOOGLE_CLASSROOM"
  | "THIRD_PARTY";

export const LIVE_MEETING_PLATFORMS: Array<{
  id: LiveMeetingPlatform;
  label: string;
  shortLabel: string;
  placeholderUrl: string;
}> = [
  {
    id: "ZOOM",
    label: "Zoom Meeting",
    shortLabel: "Zoom",
    placeholderUrl: "https://zoom.us/j/84219203311",
  },
  {
    id: "TEAMS",
    label: "Microsoft Teams",
    shortLabel: "Microsoft Teams",
    placeholderUrl: "https://teams.microsoft.com/l/meetup-join/...",
  },
  {
    id: "GOOGLE_CLASSROOM",
    label: "Google Classroom",
    shortLabel: "Google Classroom",
    placeholderUrl: "https://classroom.google.com/c/...",
  },
  {
    id: "THIRD_PARTY",
    label: "Google Meet / Other Platform",
    shortLabel: "Third-Party Meeting",
    placeholderUrl: "https://meet.google.com/abc-defg-hij",
  },
];

export function normalizeLiveMeetingPlatform(raw: string | null | undefined): LiveMeetingPlatform {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "VIACODOS") return "VIACODOS";
  if (upper === "ZOOM") return "ZOOM";
  if (upper === "TEAMS") return "TEAMS";
  if (upper === "GOOGLE_CLASSROOM" || upper === "CLASSROOM") return "GOOGLE_CLASSROOM";
  if (upper === "THIRD_PARTY" || upper === "GOOGLE_MEET" || upper === "OTHER") {
    return "THIRD_PARTY";
  }
  return "ZOOM";
}

export function getLiveMeetingPlatformLabel(
  platform: string | null | undefined,
  externalUrl?: string | null
): string {
  const norm = normalizeLiveMeetingPlatform(platform);
  if (norm === "ZOOM") return "Zoom Meeting";
  if (norm === "TEAMS") return "Microsoft Teams";
  if (norm === "GOOGLE_CLASSROOM") return "Google Classroom";
  if (norm === "THIRD_PARTY") {
    const u = String(externalUrl || "").toLowerCase();
    if (u.includes("meet.google.com")) return "Google Meet";
    if (u.includes("zoom.us") || u.includes("zoom.com")) return "Zoom Meeting";
    if (u.includes("teams.microsoft.com") || u.includes("teams.live.com")) return "Microsoft Teams";
    if (u.includes("classroom.google.com")) return "Google Classroom";
    return "Third-Party Meeting";
  }
  return "Via Codos Built-In Room";
}

export const LIVE_MEETING_DONE_WAIT_MINUTES = 30;
export const LIVE_MEETING_DONE_WAIT_MS = LIVE_MEETING_DONE_WAIT_MINUTES * 60_000;

export function getLiveMeetingDoneUnlockAtMs(scheduledSlot: string | Date): number {
  const startMs = new Date(scheduledSlot).getTime();
  if (!Number.isFinite(startMs)) return 0;
  return startMs + LIVE_MEETING_DONE_WAIT_MS;
}

export function canCompleteLiveMeeting(
  scheduledSlot: string | Date,
  nowMs: number = Date.now()
): { allowed: boolean; unlockAtMs: number; remainingMs: number } {
  const unlockAtMs = getLiveMeetingDoneUnlockAtMs(scheduledSlot);
  if (unlockAtMs <= 0) {
    return { allowed: true, unlockAtMs: 0, remainingMs: 0 };
  }
  const remainingMs = Math.max(0, unlockAtMs - nowMs);
  return {
    allowed: remainingMs === 0,
    unlockAtMs,
    remainingMs,
  };
}

export function formatRemainingDuration(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function canEngineerAttendInterview(input: {
  status?: string | null;
  interviewMode?: string | null;
}): boolean {
  const status = String(input.status || "SCHEDULED").toUpperCase();
  if (status === "COMPLETED") return false;
  const mode = String(input.interviewMode || "AGENT").toUpperCase();
  if (mode === "AGENT") return false;
  if (mode === "AI" && status === "IN_PROGRESS") return false;
  return true;
}

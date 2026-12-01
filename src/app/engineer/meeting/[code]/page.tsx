import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { getEngineerSession } from "@/lib/auth";
import {
  findEngineerAccountById,
  isEngineerAccountUnlocked,
} from "@/lib/engineer-store";
import { authorizeMeetingRoomParticipant } from "@/lib/meeting-auth";
import { issueLiveMeetingRoomTicket } from "@/lib/management-store";
import { ViaCodosLogo } from "@/components/ViaCodosLogo";
import { OnlineMeetingRoom } from "@/components/OnlineMeetingRoom";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Engineer Online Meeting Room",
  "Private encrypted Via Codos engineer live interview and management meeting room."
);

export const dynamic = "force-dynamic";

export default async function EngineerMeetingRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const session = await getEngineerSession();
  if (!session) {
    redirect("/engineer/login");
  }

  const account = await findEngineerAccountById(session.engineerId);
  if (!account || account.status === "REJECTED" || account.status === "DISABLED") {
    redirect("/engineer/login");
  }

  const unlocked = await isEngineerAccountUnlocked(account);
  if (!unlocked) {
    redirect("/engineer");
  }

  const authResult = await authorizeMeetingRoomParticipant(code, {
    requireRole: "engineer",
  });

  if (authResult.status === "UNAUTHENTICATED") {
    redirect("/engineer/login");
  }

  const roomTicket =
    authResult.status === "AUTHORIZED"
      ? await issueLiveMeetingRoomTicket({
          roomCode: code,
          sessionKey: authResult.participant.sessionKey,
          role: authResult.participant.role,
          name: authResult.participant.name,
          email: authResult.participant.email,
          clientId: authResult.participant.clientId,
        }).catch(() => null)
      : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC]">
      <header className="sticky top-0 z-30 bg-[#0A192F] text-white border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Link href="/engineer" className="shrink-0">
              <ViaCodosLogo dark size={32} />
            </Link>
            <span className="hidden sm:inline-block rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold tracking-wider uppercase text-sky-300">
              Employer / Engineer Meeting Room
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="hidden md:inline text-slate-300">
              {account.name} ({account.profileCode})
            </span>
            <Link
              href="/engineer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-semibold text-white hover:bg-sky-600 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Employer Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {authResult.status === "AUTHORIZED" &&
        authResult.participant.meta.meetingStatus === "COMPLETED" ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm text-center space-y-4">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="font-heading text-xl font-extrabold text-[#0A0F1A]">
              Session Marked Done — Re-Attendance Locked
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              This interview / meeting room has already been marked Completed (Done) and cannot be re-attended.
            </p>
            <Link
              href="/engineer"
              className="inline-flex items-center justify-center rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
            >
              Return to Employer Portal →
            </Link>
          </div>
        ) : authResult.status === "NOT_FOUND" || authResult.status === "FORBIDDEN" ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-8 shadow-sm text-center space-y-4">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="font-heading text-xl font-extrabold text-[#0A0F1A]">
              {authResult.status === "NOT_FOUND"
                ? "Meeting Room Not Found"
                : "Access Restricted — Private Meeting Room"}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {authResult.status === "FORBIDDEN"
                ? authResult.reason
                : "This online meeting room code does not exist or is no longer active."}
            </p>
            <Link
              href="/engineer"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A]"
            >
              Return to Employer Portal
            </Link>
          </div>
        ) : (
          <OnlineMeetingRoom
            roomCode={code}
            portalContext="engineer"
            roomTicket={roomTicket || undefined}
            initialRole="engineer"
            initialSelfName={authResult.participant.name}
            initialTitle={authResult.participant.title}
            initialMeta={authResult.participant.meta}
          />
        )}
      </main>
    </div>
  );
}


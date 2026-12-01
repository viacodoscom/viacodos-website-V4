import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { authorizeMeetingRoomParticipant } from "@/lib/meeting-auth";
import { issueLiveMeetingRoomTicket } from "@/lib/management-store";
import { PublicShell } from "@/components/SiteChrome";
import { OnlineMeetingRoom } from "@/components/OnlineMeetingRoom";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Online Meeting Room",
  "Private encrypted Via Codos interview and management meeting room."
);

export const dynamic = "force-dynamic";

export default async function OnlineMeetingRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const authResult = await authorizeMeetingRoomParticipant(code, {
    preferParticipantOverAdmin: true,
  });

  if (authResult.status === "UNAUTHENTICATED") {
    redirect("/portal/login");
  }

  if (authResult.status === "AUTHORIZED" && authResult.participant.role === "manager") {
    redirect(`/admin/meeting/${code}`);
  }

  if (authResult.status === "AUTHORIZED" && authResult.participant.role === "engineer") {
    redirect(`/engineer/meeting/${code}`);
  }

  if (
    authResult.status === "AUTHORIZED" &&
    authResult.participant.role === "engineer" &&
    authResult.participant.meta.meetingStatus === "COMPLETED"
  ) {
    return (
      <PublicShell>
        <section className="py-16 bg-[#F8FAFC] min-h-[75vh]">
          <div className="mx-auto max-w-xl px-4">
            <div className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-sm text-center space-y-4">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h1 className="font-heading text-xl font-extrabold text-[#0A0F1A]">
                Session Marked Done — Re-Attendance Locked
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                This interview / meeting room has already been marked Completed (Done) and cannot be re-attended.
              </p>
              <div className="pt-2">
                <Link
                  href="/engineer"
                  className="inline-flex items-center justify-center rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
                >
                  Return to Engineer Portal →
                </Link>
              </div>
            </div>
          </div>
        </section>
      </PublicShell>
    );
  }

  if (authResult.status === "NOT_FOUND" || authResult.status === "FORBIDDEN") {
    return (
      <PublicShell>
        <section className="py-16 bg-[#F8FAFC] min-h-[75vh]">
          <div className="mx-auto max-w-xl px-4">
            <div className="rounded-2xl border border-red-200 bg-white p-8 shadow-sm text-center space-y-4">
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
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link
                  href="/portal"
                  className="rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A]"
                >
                  Client Portal
                </Link>
                <Link
                  href="/engineer"
                  className="rounded-full border border-slate-300 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:border-[#0A192F]"
                >
                  Employer Portal
                </Link>
              </div>
            </div>
          </div>
        </section>
      </PublicShell>
    );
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
    <PublicShell>
      <section className="py-8 bg-[#F8FAFC] min-h-[82vh]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <OnlineMeetingRoom
            roomCode={code}
            roomTicket={roomTicket || undefined}
            initialRole={
              authResult.status === "AUTHORIZED" ? authResult.participant.role : undefined
            }
            initialSelfName={
              authResult.status === "AUTHORIZED" ? authResult.participant.name : undefined
            }
            initialTitle={
              authResult.status === "AUTHORIZED" ? authResult.participant.title : undefined
            }
            initialMeta={
              authResult.status === "AUTHORIZED" ? authResult.participant.meta : undefined
            }
          />
        </div>
      </section>
    </PublicShell>
  );
}


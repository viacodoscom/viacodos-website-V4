import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeMeetingRoomParticipant } from "@/lib/meeting-auth";
import { issueLiveMeetingRoomTicket } from "@/lib/management-store";
import { ViaCodosLogo } from "@/components/ViaCodosLogo";
import { OnlineMeetingRoom } from "@/components/OnlineMeetingRoom";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Management Meeting Room",
  "Private encrypted Via Codos management room."
);

export const dynamic = "force-dynamic";

export default async function AdminManagementMeetingRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const admin = await getAdminSession();
  if (!admin) {
    redirect("/admin/login");
  }

  const adminRecord = await prisma.adminUser.findUnique({
    where: { id: admin.userId },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!adminRecord || !adminRecord.isActive) {
    redirect("/admin/login");
  }

  const authResult = await authorizeMeetingRoomParticipant(code, {
    requireRole: "manager",
  });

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
            <Link href="/admin?tab=MANAGEMENT" className="shrink-0">
              <ViaCodosLogo dark size={32} />
            </Link>
            <span className="hidden sm:inline-block rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold tracking-wider uppercase text-sky-300">
              Management Meeting Room
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="hidden md:inline text-slate-300">
              {adminRecord.email} ({adminRecord.role})
            </span>
            <Link
              href="/admin?tab=MANAGEMENT"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-semibold text-white hover:bg-sky-600 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Management Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
        {authResult.status === "NOT_FOUND" || authResult.status === "FORBIDDEN" ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-8 shadow-sm text-center space-y-4">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="font-heading text-xl font-extrabold text-[#0A0F1A]">
              {authResult.status === "NOT_FOUND"
                ? "Management Meeting Room Not Found"
                : "Access Restricted — Private Session"}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {authResult.status === "FORBIDDEN"
                ? authResult.reason
                : "This management meeting room code does not exist or is no longer active."}
            </p>
            <Link
              href="/admin?tab=MANAGEMENT"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A]"
            >
              Return to Management Portal
            </Link>
          </div>
        ) : (
          <OnlineMeetingRoom
            roomCode={code}
            portalContext="management"
            roomTicket={roomTicket || undefined}
            initialRole={
              authResult.status === "AUTHORIZED" ? authResult.participant.role : "manager"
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
        )}
      </main>
    </div>
  );
}


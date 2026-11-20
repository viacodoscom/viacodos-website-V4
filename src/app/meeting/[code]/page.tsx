import React from "react";
import { redirect } from "next/navigation";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import { PublicShell } from "@/components/SiteChrome";
import { OnlineMeetingRoom } from "@/components/OnlineMeetingRoom";

export const dynamic = "force-dynamic";

export default async function OnlineMeetingRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const [admin, client, engineer] = await Promise.all([
    getAdminSession(),
    getClientSession(),
    getEngineerSession(),
  ]);

  if (!admin && !client && !engineer) {
    redirect("/portal/login");
  }

  const { code } = await params;

  return (
    <PublicShell>
      <section className="py-8 bg-[#F8FAFC] min-h-[82vh]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <OnlineMeetingRoom roomCode={code} />
        </div>
      </section>
    </PublicShell>
  );
}


import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getClientSession, getEngineerSession } from "@/lib/auth";
import { areInterviewQuestionsStarted, canEngineerAttendInterview } from "@/lib/live-interview";
import { getInterviewMetaById } from "@/lib/google-drive";
import { safeJsonParse } from "@/lib/sanitize";
import { PublicShell } from "@/components/SiteChrome";
import { AiInterviewerRoom } from "@/components/AiInterviewerRoom";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "AI Interview Session",
  "Private Via Codos technical assessment session."
);

export const dynamic = "force-dynamic";

export default async function InterviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [{ token }, { mode }, clientSession, engineerSession] = await Promise.all([
    params,
    searchParams,
    getClientSession(),
    getEngineerSession(),
  ]);

  const session = await prisma.aiInterviewSession.findUnique({
    where: { token },
    include: {
      pipelineRequest: {
        include: {
          talent: true,
          client: true,
        },
      },
    },
  });

  if (!session) notFound();

  const isOwningClient = Boolean(
    clientSession && clientSession.clientId === session.pipelineRequest.clientId
  );
  const isAssignedEngineer = Boolean(
    engineerSession && engineerSession.talentId === session.pipelineRequest.talentId
  );

  if (!isOwningClient && !isAssignedEngineer) {
    if (!clientSession && !engineerSession) {
      redirect(mode === "client" ? "/portal/login" : "/engineer/login");
    }
    return (
      <PublicShell>
        <section className="py-16 bg-[#F8FAFC] min-h-[75vh]">
          <div className="mx-auto max-w-xl px-4">
            <div className="rounded-2xl border border-red-200 bg-white p-8 shadow-sm text-center space-y-4">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h1 className="font-heading text-xl font-extrabold text-[#0A0F1A]">
                Access Restricted — Client &amp; Engineer Room Only
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                This live interview room is private to the hiring client organization and the assigned engineer ({session.pipelineRequest.talent.profileCode}).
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

  if (mode === "client" && !isOwningClient) {
    redirect("/portal/login");
  }

  const viewerRole: "client" | "candidate" =
    mode === "client"
      ? "client"
      : isAssignedEngineer
        ? "candidate"
        : "client";

  const meta = await getInterviewMetaById(session.id);
  if (meta?.interviewMode === "LIVE" && meta.meetingCode && session.status !== "COMPLETED") {
    redirect(`/meeting/${meta.meetingCode}`);
  }

  if (
    viewerRole === "candidate" &&
    !canEngineerAttendInterview({
      status: session.status,
      interviewMode: meta?.interviewMode || "AI",
    })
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
                Interview Already Attended — Re-Attendance Locked
              </h1>
              <p className="text-xs text-slate-600 leading-relaxed">
                This {meta?.interviewMode === "LIVE" ? "Live Interview" : "AI Interview"} ({session.pipelineRequest.talent.profileCode}) is already{" "}
                <strong>{session.status === "COMPLETED" ? "Completed (Done)" : "Started / Closed"}</strong>. Engineers are permitted a single attempt and cannot re-attend or restart after navigating back or finishing.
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

  const questions = safeJsonParse<string[]>(session.questionsJson, []);
  const questionsStarted =
    areInterviewQuestionsStarted(session.token) ||
    session.status === "IN_PROGRESS" ||
    session.status === "COMPLETED";
  const initialVisibleQuestions =
    viewerRole === "candidate" && !questionsStarted ? [] : questions;
  const existingTranscript = safeJsonParse<
    Array<{ question: string; answer: string; timestamp: string }>
  >(session.transcriptJson, []);

  return (
    <PublicShell>
      <section className="bg-[#0A192F] text-white py-10 border-b border-white/10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-sky-300">
              {viewerRole === "client"
                ? "Hiring Client Live Watch & Co-Interview Console"
                : "In-Browser AI Interviewer Room"}
            </div>
            <h1 className="font-heading mt-1 text-2xl sm:text-3xl font-extrabold">
              {session.pipelineRequest.talent.profileCode} — {session.pipelineRequest.talent.roleTitle}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              Scheduled Slot: {new Date(session.scheduledSlot).toLocaleString()} ({session.timezone})
            </p>
          </div>
        </div>
      </section>

      <section className="py-12 bg-[#F8FAFC]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <AiInterviewerRoom
            token={session.token}
            profileCode={session.pipelineRequest.talent.profileCode}
            roleTitle={session.pipelineRequest.talent.roleTitle}
            companyName={session.pipelineRequest.client.companyName}
            interviewMode={meta?.interviewMode === "LIVE" ? "LIVE" : "AI"}
            initialDriveInfo={{
              driveFileUrl: meta?.driveFileUrl ?? null,
              driveFileName: meta?.driveFileName ?? null,
              driveUploadStatus: meta?.driveUploadStatus ?? "NOT_STARTED",
              driveUploadError: meta?.driveUploadError ?? null,
              targetDriveFolderId: meta?.targetDriveFolderId ?? null,
            }}
            questions={initialVisibleQuestions}
            initialQuestionCount={viewerRole === "client" ? questions.length : 0}
            initialQuestionsStarted={questionsStarted}
            existingStatus={session.status}
            existingSummary={session.aiSummary}
            existingScore={session.overallScore}
            existingRecordingUrl={session.recordingUrl}
            existingTranscript={existingTranscript}
            viewerRole={viewerRole}
          />
        </div>
      </section>
    </PublicShell>
  );
}


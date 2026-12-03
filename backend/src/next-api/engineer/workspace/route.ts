import { NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getEngineerSession } from "../../../next-lib/auth";
import { safeJsonParse } from "../../../next-lib/sanitize";
import {
  findEngineerAccountById,
  isEngineerAccountUnlocked,
  listEngineerTasks,
  listMessagesForTalent,
} from "../../../next-lib/engineer-store";
import { listInterviewMetaMap } from "../../../next-lib/google-drive";

export async function GET() {
  const session = await getEngineerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const account = await findEngineerAccountById(session.engineerId);
  if (!account || account.status === "REJECTED" || account.status === "DISABLED") {
    return NextResponse.json({ error: "Engineer account disabled." }, { status: 401 });
  }
  const unlocked = await isEngineerAccountUnlocked(account);
  if (!unlocked) {
    return NextResponse.json(
      {
        error: "Portal locked until Admin acceptance and Employment Contract signature.",
        accountStatus: account.status,
      },
      { status: 403 }
    );
  }

  const [talent, engagements, tasks, messages] = await Promise.all([
    prisma.talentProfile.findUnique({ where: { id: session.talentId } }),
    prisma.profileRequest.findMany({
      where: {
        talentId: session.talentId,
        stage: { notIn: ["REJECTED", "RELEASED"] },
      },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            companyName: true,
            companyCountry: true,
            verificationStatus: true,
          },
        },
        interviews: { orderBy: { createdAt: "desc" } },
        meetings: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    listEngineerTasks(session.talentId),
    listMessagesForTalent(session.talentId),
  ]);

  if (!talent) {
    return NextResponse.json({ error: "Talent profile not found." }, { status: 404 });
  }

  const contractOrConditions: Array<Record<string, unknown>> = [
    { createdBy: { endsWith: `:${session.talentId}` } },
    ...engagements.map((e) => ({
      createdBy: { startsWith: `engineer-engagement:${e.id}:` },
    })),
  ];
  if (account.applicationId) {
    contractOrConditions.push({
      createdBy: `careers-registration:${account.applicationId}`,
    });
  }

  const rawEmploymentContracts = await prisma.signatureRequest.findMany({
    where: { OR: contractOrConditions as any },
    orderBy: { createdAt: "desc" },
  });

  const interviewMetaMap = await listInterviewMetaMap(
    engagements.flatMap((e) => e.interviews.map((iv) => iv.id))
  );

  const employmentContracts = rawEmploymentContracts.map((ec) => ({
    id: ec.id,
    token: ec.token,
    documentTitle: ec.documentTitle,
    status: ec.status,
    createdBy: ec.createdBy,
    createdAt: ec.createdAt,
    signedAt: ec.signedAt,
    pdfUrl: ec.status === "SIGNED" ? `/api/sign/${ec.token}/pdf?portal=engineer&download=1` : null,
  }));

  return NextResponse.json({
    engineer: {
      id: account.id,
      profileCode: account.profileCode,
      email: account.email,
      name: account.name,
      roleTitle: talent.roleTitle,
      domainName: talent.domainName,
      availability: talent.availability,
      placementStatus: talent.placementStatus,
      skills: safeJsonParse<string[]>(talent.skillsJson, []),
    },
    employmentContracts,
    engagements: engagements.map((e) => {
      const engContract = employmentContracts.find((ec) =>
        String(ec.createdBy || "").startsWith(`engineer-engagement:${e.id}:`)
      );
      return {
        id: e.id,
        stage: e.stage,
        requestNotes: e.requestNotes,
        client: e.client,
        employmentContract: engContract || null,
        interviews: e.interviews.map((iv) => {
          const parsedQuestions = safeJsonParse<string[]>(iv.questionsJson, []);
          const ivMeta = interviewMetaMap.get(iv.id);
          return {
            id: iv.id,
            token: iv.token,
            interviewMode: ivMeta?.interviewMode || "AI",
            meetingCode: ivMeta?.meetingCode || null,
            meetingUrl: ivMeta?.meetingCode ? `/engineer/meeting/${ivMeta.meetingCode}` : null,
            meetingPlatform:
              ivMeta?.meetingPlatform || (ivMeta?.interviewMode === "LIVE" ? "VIACODOS" : null),
            externalMeetingUrl: ivMeta?.externalMeetingUrl || null,
            externalMeetingId: ivMeta?.externalMeetingId || null,
            externalMeetingPassword: ivMeta?.externalMeetingPassword || null,
            meetingAgenda:
              ivMeta?.interviewMode === "LIVE" ? parsedQuestions[0] || null : null,
            scheduledSlot: iv.scheduledSlot,
            timezone: iv.timezone,
            status: iv.status,
            // Hide interview questions and count from the portal until the interview is completed
            questions: iv.status === "COMPLETED" ? parsedQuestions : [],
            transcript: safeJsonParse<
              Array<{ question: string; answer: string; timestamp: string; aiEvaluation?: string }>
            >(iv.transcriptJson, []),
            aiSummary: iv.aiSummary,
            overallScore: iv.overallScore,
            driveFileName: ivMeta?.driveFileName || null,
            driveUploadStatus: ivMeta?.driveUploadStatus || "NOT_STARTED",
          };
        }),
        meetings: [],
        updatedAt: e.updatedAt,
      };
    }),
    tasks,
    messages,
  });
}


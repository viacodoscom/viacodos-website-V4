import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { anonymizeTalentProfile } from "../../../next-lib/sanitize";
import { dispatchEmail, resolvePublicSiteUrl } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import {
  ensurePipelineSignatureSuiteForRequest,
  sortPipelineSignatureRequests,
} from "../../../next-lib/legal-templates";
import { listInterviewMetaMap } from "../../../next-lib/google-drive";
import { listManagementMeetingMetaMap } from "../../../next-lib/management-store";
import { listSharedRecordingsForClient } from "../../../next-lib/recordings-store";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [client, requests, sharedRecordings] = await Promise.all([
    prisma.clientUser.findUnique({ where: { id: session.clientId } }),
    prisma.profileRequest.findMany({
      where: { clientId: session.clientId },
      include: {
        talent: true,
        interviews: { orderBy: { createdAt: "desc" } },
        meetings: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    listSharedRecordingsForClient(session.clientId),
  ]);
  if (!client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  // Fetch linked signature requests, engineer contracts & interview metadata in parallel
  const reqIds = requests.map((r) => r.id);
  const allInterviewIds = requests.flatMap((r) => r.interviews.map((iv) => iv.id));
  const allMeetingIds = requests.flatMap((r) => r.meetings.map((m) => m.id));
  const [initialSignatures, engineerContracts, interviewMetaMap, meetingMetaMap] = await Promise.all([
    reqIds.length
      ? prisma.signatureRequest.findMany({
          where: { pipelineRequestId: { in: reqIds } },
          include: { document: { select: { slug: true } } },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
    reqIds.length
      ? prisma.signatureRequest.findMany({
          where: {
            OR: reqIds.map((id) => ({
              createdBy: { startsWith: `engineer-engagement:${id}:` },
            })),
          },
          select: {
            id: true,
            status: true,
            createdBy: true,
            signedAt: true,
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    listInterviewMetaMap(allInterviewIds),
    listManagementMeetingMetaMap(allMeetingIds),
  ]);

  // Only backfill missing canonical agreements when a Step 4+/CONTRACT/PAYMENT/HIRED request has < 3 signatures
  const sigCountByReq = new Map<string, number>();
  for (const s of initialSignatures) {
    if (s.pipelineRequestId) {
      sigCountByReq.set(s.pipelineRequestId, (sigCountByReq.get(s.pipelineRequestId) ?? 0) + 1);
    }
  }
  const missingSuiteReqs = requests.filter(
    (r) =>
      (sigCountByReq.get(r.id) ?? 0) < 3 &&
      (r.meetings.some((m) => m.status === "COMPLETED") ||
        ["CONTRACT", "PAYMENT", "HIRED"].includes(r.stage))
  );
  let rawSignatures = initialSignatures;
  if (missingSuiteReqs.length > 0) {
    await Promise.all(
      missingSuiteReqs.map((r) => ensurePipelineSignatureSuiteForRequest({ ...r, client }, client.email))
    );
    rawSignatures = await prisma.signatureRequest.findMany({
      where: { pipelineRequestId: { in: reqIds } },
      include: { document: { select: { slug: true } } },
      orderBy: { createdAt: "asc" },
    });
  }
  const signatures = sortPipelineSignatureRequests(rawSignatures);

  return NextResponse.json({
    client: {
      id: client.id,
      name: client.name,
      email: client.email,
      companyName: client.companyName,
      companyWebsite: client.companyWebsite,
      companyCountry: client.companyCountry,
      verificationStatus: client.verificationStatus,
      verificationNotes: client.verificationNotes,
    },
    requests: requests.map((r) => {
      const engContract = engineerContracts.find((ec) =>
        String(ec.createdBy || "").startsWith(`engineer-engagement:${r.id}:`)
      );
      return {
        id: r.id,
        stage: r.stage,
        requestNotes: r.requestNotes,
        adminApprovalNotes: r.adminApprovalNotes,
        approvedAt: r.approvedAt,
        releasedDossier:
          r.stage !== "REQUESTED" && r.stage !== "REJECTED" && r.releasedDossierJson
            ? JSON.parse(r.releasedDossierJson)
            : null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        talent: anonymizeTalentProfile(r.talent),
        interviews: r.interviews.map((iv) => {
          const m = interviewMetaMap.get(iv.id);
          return {
            ...iv,
            interviewMode: m?.interviewMode || "AI",
            meetingCode: m?.meetingCode || null,
            meetingUrl: m?.meetingCode ? `/meeting/${m.meetingCode}` : null,
            meetingPlatform: m?.meetingPlatform || (m?.interviewMode === "LIVE" ? "VIACODOS" : null),
            externalMeetingUrl: m?.externalMeetingUrl || null,
            externalMeetingId: m?.externalMeetingId || null,
            externalMeetingPassword: m?.externalMeetingPassword || null,
            targetDriveFolderId: m?.targetDriveFolderId || null,
            driveFileUrl: m?.driveFileUrl || null,
            driveFileName: m?.driveFileName || null,
            driveUploadStatus: m?.driveUploadStatus || "NOT_STARTED",
            driveUploadError: m?.driveUploadError || null,
          };
        }),
        meetings: r.meetings.map((mt) => {
          const meta = meetingMetaMap.get(mt.id);
          return {
            ...mt,
            meetingPlatform: meta?.meetingPlatform || null,
            externalMeetingUrl:
              meta?.externalMeetingUrl ||
              (mt.meetingLink && /^https?:\/\//i.test(mt.meetingLink) ? mt.meetingLink : null),
            externalMeetingId: meta?.externalMeetingId || null,
            externalMeetingPassword: meta?.externalMeetingPassword || null,
          };
        }),
        signatureRequests: signatures.filter((s) => s.pipelineRequestId === r.id),
        engineerContractStatus: engContract ? engContract.status : "NOT_RELEASED",
        engineerContractSigned: engContract?.status === "SIGNED",
        engineerContractSignedAt: engContract?.signedAt || null,
      };
    }),
    sharedRecordings,
  });
}

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json(
      { error: "Please sign in to the Client Portal to request a full profile." },
      { status: 401 }
    );
  }

  const body = await req.json();
  const rawIds: string[] = Array.isArray(body.talentIds)
    ? body.talentIds.map((x: unknown) => String(x || "").trim()).filter(Boolean)
    : body.talentId
      ? [String(body.talentId).trim()]
      : [];
  const requestedTalentIds = Array.from(new Set(rawIds));
  const requestType = body.requestType === "FULL_CV" ? "FULL_CV" : "FULL_PROFILE";
  const requestNotes = body.requestNotes ? String(body.requestNotes).trim() : null;

  if (requestedTalentIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one engineer (talentId or talentIds required)." },
      { status: 400 }
    );
  }

  const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
  if (!client || client.verificationStatus !== "VERIFIED") {
    return NextResponse.json(
      { error: "Your company account must be verified by an administrator before requesting profiles." },
      { status: 403 }
    );
  }

  const talents = await prisma.talentProfile.findMany({
    where: { id: { in: requestedTalentIds }, status: "PUBLISHED" },
  });
  if (talents.length === 0) {
    return NextResponse.json(
      { error: "This talent profile is not available." },
      { status: 400 }
    );
  }

  const activeAnywhere = await prisma.profileRequest.findMany({
    where: {
      talentId: { in: talents.map((t) => t.id) },
      stage: { in: ["CONTRACT", "PAYMENT", "HIRED"] },
    },
    select: { talentId: true, clientId: true },
  });
  const activePipelineTalentIds = new Set(activeAnywhere.map((r) => r.talentId));

  const existingAll = await prisma.profileRequest.findMany({
    where: {
      clientId: session.clientId,
      talentId: { in: talents.map((t) => t.id) },
      stage: { notIn: ["REJECTED", "RELEASED"] },
    },
    include: { interviews: true },
    orderBy: { createdAt: "desc" },
  });

  const createdRequests = [];
  const skippedProfileCodes: string[] = [];
  const skippedAssignedCodes: string[] = [];
  let anyReRequest = false;

  for (const talent of talents) {
    if (talent.placementStatus === "PLACED" || activePipelineTalentIds.has(talent.id)) {
      skippedAssignedCodes.push(talent.profileCode);
      continue;
    }

    const existingList = existingAll.filter((r) => r.talentId === talent.id);
    const openPendingRound = existingList.find(
      (r) =>
        r.stage === "REQUESTED" ||
        (r.stage === "APPROVED" && r.interviews.length === 0) ||
        r.interviews.some((iv) => iv.status === "SCHEDULED" || iv.status === "IN_PROGRESS")
    );
    if (openPendingRound) {
      skippedProfileCodes.push(talent.profileCode);
      continue;
    }

    // If this client already had an approved dossier for this specialist (e.g. re-requesting an assigned engineer),
    // start the new round at APPROVED so they can schedule the new client interview right away.
    const priorApproved = existingList.find((r) => Boolean(r.releasedDossierJson));
    if (priorApproved) anyReRequest = true;

    const created = await prisma.profileRequest.create({
      data: {
        clientId: session.clientId,
        talentId: talent.id,
        stage: priorApproved ? "APPROVED" : "REQUESTED",
        approvedAt: priorApproved ? new Date() : null,
        approvedBy: priorApproved ? priorApproved.approvedBy : null,
        releasedDossierJson: priorApproved ? priorApproved.releasedDossierJson : null,
        adminApprovalNotes: priorApproved
          ? "Re-engagement / follow-up client interview round opened."
          : null,
        requestNotes,
      },
    });
    createdRequests.push({
      ...created,
      profileCode: talent.profileCode,
      roleTitle: talent.roleTitle,
    });
  }

  if (createdRequests.length === 0) {
    if (skippedAssignedCodes.length > 0 && skippedProfileCodes.length === 0) {
      return NextResponse.json(
        {
          error: `${skippedAssignedCodes.join(", ")} is already assigned or in an active client pipeline. Request is blocked until an administrator releases this engineer in Admin Panel.`,
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      {
        error: `You already have an active interview/profile request open for ${skippedProfileCodes.join(", ") || "this specialist"} in your Client Portal.`,
      },
      { status: 409 }
    );
  }

  const summaryList = createdRequests
    .map((r) => `${r.profileCode} (${r.roleTitle})`)
    .join(", ");

  const siteUrl = resolvePublicSiteUrl(req);
  const primaryPipelineUrl =
    createdRequests.length === 1
      ? `${siteUrl}/portal?tab=staff&request=${createdRequests[0].id}`
      : `${siteUrl}/portal?tab=staff`;
  const pipelineLinksBlock = createdRequests
    .map((r) => `• ${r.profileCode} (${r.roleTitle}): ${siteUrl}/portal?tab=staff&request=${r.id}`)
    .join("\n");

  const adminEmail = await lookupAdminNotifyEmail();
  const isFullCvReq = requestType === "FULL_CV";
  await dispatchEmail({
    toEmail: adminEmail,
    subject:
      createdRequests.length === 1
        ? `${isFullCvReq ? "Full CV Request" : "Profile Request"} [${createdRequests[0].profileCode}] from ${session.companyName}`
        : `Multi-Engineer ${isFullCvReq ? "Full CV " : ""}Request (${createdRequests.length}) from ${session.companyName}`,
    bodyText: `Client ${session.name} (${session.companyName}) ${isFullCvReq ? "requested the Full Anonymized CV for" : "requested"} ${createdRequests.length} specialist(s):\n${summaryList}\n\nNotes: ${requestNotes || "None"}\n\nReview & release CV in ${siteUrl}/admin?tab=PIPELINE.`,
    relatedEntity: `ProfileRequest:${createdRequests[0].id}`,
  });

  try {
    await dispatchEmail({
      toEmail: session.email,
      subject:
        createdRequests.length === 1
          ? `Your Hiring Pipeline Started: ${createdRequests[0].profileCode} (${createdRequests[0].roleTitle})`
          : `Your Hiring Pipeline Started (${createdRequests.length} Specialists) — Via Codos`,
      bodyText: `Hello ${session.name},\n\nYour hiring pipeline for ${session.companyName} has started!\n\nCurrent Stage: Stage 1 (Requested — Awaiting Admin Anonymized CV & Dossier Approval)\n\nStarted Pipeline(s) & Direct Links:\n${pipelineLinksBlock}\n\nOpen Your Relevant Client Pipeline Directly:\n${primaryPipelineUrl}\n\nPipeline Steps:\n1. Requested (Submitted)\n2. Approved & Full Anonymized CV Released\n3. Agent Interview / Live Meeting\n4. 3-Way Management Meeting\n5. Agreements & Contract E-Sign\n6. Payment & Hired\n\nYou will receive updates as soon as Via Codos Management releases the full anonymized dossier to your pipeline.\n\nRegards,\nVia Codos Delivery Team`,
      relatedEntity: `ProfileRequest:${createdRequests[0].id}`,
    });
  } catch (emailErr) {
    console.error("Client profile request confirmation email warning:", emailErr);
  }

  await createPortalNotifications([
    {
      recipientRole: "ADMIN",
      recipientId: "ALL_ADMINS",
      category: "PIPELINE",
      title:
        createdRequests.length === 1
          ? `New ${isFullCvReq ? "Full CV" : "Profile"} Request: ${createdRequests[0].profileCode}`
          : `New Multi-${isFullCvReq ? "Full CV" : "Profile"} Request (${createdRequests.length})`,
      message: `${session.companyName} (${session.name}) requested ${isFullCvReq ? "Full CV for " : ""}${summaryList}.`,
      linkUrl: "/admin",
    },
    {
      recipientRole: "CLIENT",
      recipientId: session.clientId,
      category: "PIPELINE",
      title:
        createdRequests.length === 1
          ? `${isFullCvReq ? "Full CV" : "Profile"} Request Submitted (${createdRequests[0].profileCode})`
          : `${createdRequests.length} ${isFullCvReq ? "Full CV " : "Profile "}Requests Submitted`,
      message: `Your ${isFullCvReq ? "Full CV " : ""}request for ${summaryList} is in review by Via Codos Management.`,
      linkUrl: "/portal",
    },
  ]);

  return NextResponse.json({
    request: createdRequests[0],
    requests: createdRequests,
    skippedProfileCodes,
    isReRequest: anyReRequest,
  });
}

export async function PATCH(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const pipelineRequestId = String(body.pipelineRequestId || "").trim();
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!pipelineRequestId) {
    return NextResponse.json({ error: "Pipeline request ID is required." }, { status: 400 });
  }

  const pipe = await prisma.profileRequest.findUnique({
    where: { id: pipelineRequestId },
    include: { talent: true, client: true },
  });
  if (!pipe || pipe.clientId !== session.clientId) {
    return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
  }
  if (pipe.stage === "REJECTED" || pipe.stage === "RELEASED") {
    return NextResponse.json(
      { error: "This engineer request has already been removed or released." },
      { status: 409 }
    );
  }

  const adminEmail = await lookupAdminNotifyEmail();
  const lateStage = ["CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);

  if (!lateStage) {
    const updated = await prisma.profileRequest.update({
      where: { id: pipe.id },
      data: {
        stage: "RELEASED",
        adminApprovalNotes: [
          pipe.adminApprovalNotes,
          `Removed by client (${session.email}) at ${new Date().toISOString()}${reason ? `: ${reason}` : ""}`,
        ]
          .filter(Boolean)
          .join(" | "),
      },
    });

    await Promise.all([
      dispatchEmail({
        toEmail: adminEmail,
        subject: `Client Removed Engineer from Pipeline: ${pipe.talent.profileCode} (${pipe.client.companyName})`,
        bodyText: `${pipe.client.name} (${pipe.client.companyName}) removed ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) from Stage ${pipe.stage}.\nReason: ${reason || "Not specified"}\n\nThe profile has been released back to the available talent bench.`,
        relatedEntity: `ProfileRequest:${pipe.id}`,
      }),
      createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PIPELINE",
          title: `Client Removed Engineer: ${pipe.talent.profileCode}`,
          message: `${pipe.client.companyName} removed ${pipe.talent.profileCode} at Stage ${pipe.stage}.${reason ? ` Reason: ${reason}` : ""}`,
          linkUrl: "/admin?tab=PIPELINE",
        },
        {
          recipientRole: "CLIENT",
          recipientId: pipe.clientId,
          category: "PIPELINE",
          title: `Engineer Removed (${pipe.talent.profileCode})`,
          message: `You removed ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) from your active hiring pipeline.`,
          linkUrl: "/portal",
        },
      ]),
    ]);

    return NextResponse.json({ ok: true, mode: "REMOVED", request: updated });
  }

  const removalNote = `[Client Removal Requested ${new Date().toISOString()}]${reason ? ` ${reason}` : " Client requested Via Codos Management review for engineer removal."}`;
  const updated = await prisma.profileRequest.update({
    where: { id: pipe.id },
    data: {
      adminApprovalNotes: [pipe.adminApprovalNotes, removalNote].filter(Boolean).join(" | "),
    },
  });

  await Promise.all([
    dispatchEmail({
      toEmail: adminEmail,
      ccEmail: pipe.client.email,
      subject: `URGENT: Removal Request (${pipe.stage}) — ${pipe.talent.profileCode} (${pipe.client.companyName})`,
      bodyText: `${pipe.client.name} (${pipe.client.companyName}) submitted an engineer removal request for ${pipe.talent.profileCode} (${pipe.talent.roleTitle}) at Stage ${pipe.stage}.\nReason: ${reason || "Not specified"}\n\nPlease review contractual & billing obligations in /admin and release the engineer to bench when cleared.`,
      relatedEntity: `ProfileRequest:${pipe.id}`,
    }),
    createPortalNotifications([
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "PIPELINE",
        title: `Removal Request (${pipe.stage}): ${pipe.talent.profileCode}`,
        message: `${pipe.client.companyName} requested removal of ${pipe.talent.profileCode}.${reason ? ` Reason: ${reason}` : ""}`,
        linkUrl: "/admin?tab=PIPELINE",
      },
      {
        recipientRole: "CLIENT",
        recipientId: pipe.clientId,
        category: "PIPELINE",
        title: `Removal Request Submitted (${pipe.talent.profileCode})`,
        message: `Your removal request for ${pipe.talent.profileCode} has been sent to Via Codos Management for final contract/billing closure.`,
        linkUrl: "/portal",
      },
    ]),
  ]);

  return NextResponse.json({ ok: true, mode: "REMOVAL_REQUESTED", request: updated });
}


import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { anonymizeTalentProfile } from "../../../next-lib/sanitize";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../next-lib/notifications";
import {
  ensurePipelineSignatureSuiteForRequest,
  sortPipelineSignatureRequests,
} from "../../../next-lib/legal-templates";
import { listInterviewMetaMap } from "../../../next-lib/google-drive";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
  if (!client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const requests = await prisma.profileRequest.findMany({
    where: { clientId: client.id },
    include: {
      talent: true,
      interviews: { orderBy: { createdAt: "desc" } },
      meetings: { orderBy: { createdAt: "desc" } },
    },
    orderBy: { updatedAt: "desc" },
  });

  // Ensure pipelines that finished Step 4 (or reached CONTRACT/PAYMENT/HIRED) have all 3 canonical agreements (NDA, MSA, SOW)
  for (const r of requests) {
    const readyForContracts =
      r.meetings.some((m) => m.status === "COMPLETED") ||
      ["CONTRACT", "PAYMENT", "HIRED"].includes(r.stage);
    if (readyForContracts) {
      await ensurePipelineSignatureSuiteForRequest({ ...r, client }, client.email);
    }
  }

  // Fetch linked signature requests ordered by agreement sequence (NDA -> MSA -> SOW)
  const reqIds = requests.map((r) => r.id);
  const rawSignatures = await prisma.signatureRequest.findMany({
    where: { pipelineRequestId: { in: reqIds } },
    include: { document: { select: { slug: true } } },
    orderBy: { createdAt: "asc" },
  });
  const signatures = sortPipelineSignatureRequests(rawSignatures);

  const engineerContracts = reqIds.length
    ? await prisma.signatureRequest.findMany({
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
    : [];

  const allInterviewIds = requests.flatMap((r) => r.interviews.map((iv) => iv.id));
  const interviewMetaMap = await listInterviewMetaMap(allInterviewIds);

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
            targetDriveFolderId: m?.targetDriveFolderId || null,
            driveFileUrl: m?.driveFileUrl || null,
            driveFileName: m?.driveFileName || null,
            driveUploadStatus: m?.driveUploadStatus || "NOT_STARTED",
            driveUploadError: m?.driveUploadError || null,
          };
        }),
        meetings: r.meetings,
        signatureRequests: signatures.filter((s) => s.pipelineRequestId === r.id),
        engineerContractStatus: engContract ? engContract.status : "NOT_RELEASED",
        engineerContractSigned: engContract?.status === "SIGNED",
        engineerContractSignedAt: engContract?.signedAt || null,
      };
    }),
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
      stage: { notIn: ["REJECTED", "RELEASED"] },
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

  const adminEmail = await lookupAdminNotifyEmail();
  await dispatchEmail({
    toEmail: adminEmail,
    subject:
      createdRequests.length === 1
        ? `Profile Request [${createdRequests[0].profileCode}] from ${session.companyName}`
        : `Multi-Engineer Request (${createdRequests.length}) from ${session.companyName}`,
    bodyText: `Client ${session.name} (${session.companyName}) requested ${createdRequests.length} specialist(s):\n${summaryList}\n\nNotes: ${requestNotes || "None"}\n\nReview & manage in /admin.`,
    relatedEntity: `ProfileRequest:${createdRequests[0].id}`,
  });

  try {
    await dispatchEmail({
      toEmail: session.email,
      subject:
        createdRequests.length === 1
          ? `Profile Request Submitted: ${createdRequests[0].profileCode}`
          : `${createdRequests.length} Profile Requests Submitted`,
      bodyText: `Hello ${session.name},\n\nYour profile request for ${summaryList} has been submitted to Via Codos Management. You will receive an update once the full specialist dossier is reviewed and released to your Client Portal (/portal).\n\nVia Codos Delivery Team`,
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
          ? `New Profile Request: ${createdRequests[0].profileCode}`
          : `New Multi-Profile Request (${createdRequests.length})`,
      message: `${session.companyName} (${session.name}) requested ${summaryList}.`,
      linkUrl: "/admin",
    },
    {
      recipientRole: "CLIENT",
      recipientId: session.clientId,
      category: "PIPELINE",
      title:
        createdRequests.length === 1
          ? `Profile Request Submitted (${createdRequests[0].profileCode})`
          : `${createdRequests.length} Profile Requests Submitted`,
      message: `Your request for ${summaryList} is in review by Via Codos Management.`,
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


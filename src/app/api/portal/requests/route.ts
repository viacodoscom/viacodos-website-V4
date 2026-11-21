import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getClientSession } from "@/lib/auth";
import { anonymizeTalentProfile } from "@/lib/sanitize";
import { dispatchEmail } from "@/lib/email";
import {
  ensurePipelineSignatureSuiteForRequest,
  sortPipelineSignatureRequests,
} from "@/lib/legal-templates";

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
    requests: requests.map((r) => ({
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
      interviews: r.interviews,
      meetings: r.meetings,
      signatureRequests: signatures.filter((s) => s.pipelineRequestId === r.id),
    })),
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

  const { talentId, requestNotes } = await req.json();
  if (!talentId) {
    return NextResponse.json({ error: "talentId is required." }, { status: 400 });
  }

  const client = await prisma.clientUser.findUnique({ where: { id: session.clientId } });
  if (!client || client.verificationStatus !== "VERIFIED") {
    return NextResponse.json(
      { error: "Your company account must be verified by an administrator before requesting profiles." },
      { status: 403 }
    );
  }

  const talent = await prisma.talentProfile.findUnique({ where: { id: String(talentId) } });
  if (!talent || talent.status !== "PUBLISHED") {
    return NextResponse.json(
      { error: "This talent profile is not available." },
      { status: 400 }
    );
  }

  const existingList = await prisma.profileRequest.findMany({
    where: {
      clientId: session.clientId,
      talentId: talent.id,
      stage: { notIn: ["REJECTED"] },
    },
    include: { interviews: true },
    orderBy: { createdAt: "desc" },
  });

  const openPendingRound = existingList.find(
    (r) =>
      r.stage === "REQUESTED" ||
      (r.stage === "APPROVED" && r.interviews.length === 0) ||
      r.interviews.some((iv) => iv.status === "SCHEDULED" || iv.status === "IN_PROGRESS")
  );
  if (openPendingRound) {
    return NextResponse.json(
      { error: "You already have an active interview/profile request open for this specialist in your Client Portal." },
      { status: 409 }
    );
  }

  // If this client already had an approved dossier for this specialist (e.g. re-requesting an assigned engineer),
  // start the new round at APPROVED so they can schedule the new client interview right away.
  const priorApproved = existingList.find((r) => Boolean(r.releasedDossierJson));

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
      requestNotes: requestNotes ? String(requestNotes) : null,
    },
  });

  await dispatchEmail({
    toEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
    subject: `Profile Request [${talent.profileCode}] from ${session.companyName}`,
    bodyText: `Client ${session.name} (${session.companyName}) ${priorApproved ? "requested a new interview round" : "requested full profile"} for ${talent.profileCode} (${talent.roleTitle}). Review & manage in /admin.`,
    relatedEntity: `ProfileRequest:${created.id}`,
  });

  return NextResponse.json({
    request: created,
    isReRequest: Boolean(priorApproved),
  });
}


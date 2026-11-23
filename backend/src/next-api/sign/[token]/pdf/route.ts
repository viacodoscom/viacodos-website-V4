import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { getAdminSession, getClientSession, getEngineerSession } from "../../../../next-lib/auth";
import { findEngineerAccountById } from "../../../../next-lib/engineer-store";
import { canDownloadAgreementForActor } from "../../../../next-lib/legal-templates";
import { readFileBytes } from "../../../../next-lib/storage";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const { searchParams } = new URL(req.url);
  const portalHint = String(searchParams.get("portal") || "").toLowerCase();
  const forceDownload = searchParams.get("download") === "1";

  const [adminSession, clientSession, engineerSession] = await Promise.all([
    !portalHint || portalHint === "admin" ? getAdminSession() : Promise.resolve(null),
    !portalHint || portalHint === "client" ? getClientSession() : Promise.resolve(null),
    !portalHint || portalHint === "engineer" ? getEngineerSession() : Promise.resolve(null),
  ]);

  if (!adminSession && !clientSession && !engineerSession) {
    return NextResponse.json(
      { error: "Sign in to your relevant portal to download signed agreements." },
      { status: 401 }
    );
  }

  const sigReq = await prisma.signatureRequest.findUnique({
    where: { token },
  });
  if (!sigReq || !sigReq.signedPdfPath) {
    return NextResponse.json({ error: "Signed PDF not found." }, { status: 404 });
  }

  const pipelineOwner = sigReq.pipelineRequestId
    ? await prisma.profileRequest.findUnique({
        where: { id: sigReq.pipelineRequestId },
        select: { clientId: true },
      })
    : null;

  const targetMeta = {
    createdBy: sigReq.createdBy,
    clientEmail: sigReq.clientEmail,
    pipelineClientId: pipelineOwner?.clientId ?? null,
  };

  let authorized = false;

  if (adminSession) {
    const adminRecord = await prisma.adminUser.findUnique({
      where: { id: adminSession.userId },
      select: { isActive: true },
    });
    if (
      canDownloadAgreementForActor(targetMeta, {
        kind: "admin",
        isActive: Boolean(adminRecord?.isActive),
      })
    ) {
      authorized = true;
    }
  }

  if (!authorized && clientSession) {
    if (
      canDownloadAgreementForActor(targetMeta, {
        kind: "client",
        clientId: clientSession.clientId,
        email: clientSession.email,
      })
    ) {
      authorized = true;
    }
  }

  if (!authorized && engineerSession) {
    const account = await findEngineerAccountById(engineerSession.engineerId);
    if (
      account &&
      account.status !== "REJECTED" &&
      account.status !== "DISABLED" &&
      canDownloadAgreementForActor(targetMeta, {
        kind: "engineer",
        talentId: engineerSession.talentId,
        email: engineerSession.email,
        applicationId: account.applicationId,
      })
    ) {
      authorized = true;
    }
  }

  if (!authorized) {
    return NextResponse.json(
      {
        error:
          "Forbidden: you can only download your own relevant signed agreements through your assigned portal.",
      },
      { status: 403 }
    );
  }

  const safePdfName = path.basename(sigReq.signedPdfPath);
  try {
    let fileBuffer: Buffer;
    try {
      fileBuffer = await readFileBytes("signed-pdfs", safePdfName);
    } catch {
      const storageRoot = path.resolve(process.cwd(), "storage");
      const absPath = path.resolve(process.cwd(), sigReq.signedPdfPath);
      if (!absPath.startsWith(storageRoot + path.sep) && !absPath.startsWith(process.cwd() + path.sep)) {
        return NextResponse.json({ error: "Invalid PDF storage path." }, { status: 403 });
      }
      fileBuffer = await fs.readFile(absPath);
    }
    const safeName = `${sigReq.documentTitle.replace(/[^a-z0-9]+/gi, "-")}-SIGNED.pdf`;
    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${forceDownload ? "attachment" : "inline"}; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, private, max-age=0",
      },
    });
  } catch {
    return NextResponse.json({ error: "PDF file unavailable on disk." }, { status: 404 });
  }
}


import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { generateSignedAgreementPdf } from "../../../next-lib/pdf";
import { dispatchEmail } from "../../../next-lib/email";
import { recordAuditLog } from "../../../next-lib/audit";
import { createPortalNotifications } from "../../../next-lib/notifications";
import { updateEngineerAccountStatus } from "../../../next-lib/engineer-store";
import {
  ensurePipelineSignatureSuiteForRequest,
  extractPipelineIdFromEngineerTag,
  getEngineerContractForPipeline,
  isEngineerContractTag,
  sortPipelineSignatureRequests,
} from "../../../next-lib/legal-templates";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const sigReq = await prisma.signatureRequest.findUnique({
    where: { token },
  });
  if (!sigReq) {
    return NextResponse.json({ error: "Signing link not found." }, { status: 404 });
  }
  if (sigReq.status === "PENDING") {
    await prisma.signatureRequest.update({
      where: { id: sigReq.id },
      data: { status: "VIEWED" },
    });
  }
  return NextResponse.json({ signatureRequest: sigReq });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;
    const sigReq = await prisma.signatureRequest.findUnique({ where: { token } });
    if (!sigReq) {
      return NextResponse.json({ error: "Invalid signing token." }, { status: 404 });
    }
    if (sigReq.status === "SIGNED") {
      return NextResponse.json({ error: "This agreement has already been signed." }, { status: 400 });
    }

    // Sequential signing enforcement: all earlier pipeline documents must be SIGNED first
    if (sigReq.pipelineRequestId) {
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: sigReq.pipelineRequestId },
        include: { client: true, talent: true },
      });
      if (pipe) {
        await ensurePipelineSignatureSuiteForRequest(pipe, sigReq.createdBy || sigReq.clientEmail);
      }
      const siblingsBefore = sortPipelineSignatureRequests(
        await prisma.signatureRequest.findMany({
          where: { pipelineRequestId: sigReq.pipelineRequestId },
          include: { document: { select: { slug: true } } },
          orderBy: { createdAt: "asc" },
        })
      );
      const currentIdx = siblingsBefore.findIndex((s) => s.token === token);
      if (currentIdx > 0 && siblingsBefore.slice(0, currentIdx).some((s) => s.status !== "SIGNED")) {
        return NextResponse.json(
          { error: "Steps are sequential: please sign the previous agreement first before signing this document." },
          { status: 400 }
        );
      }
    }

    const body = await req.json();
    const {
      signatureMode,
      signatureDataUrl,
      signaturePosition,
      signerFullName,
      signerTitle,
      signedDateText,
      agreedToElectronic,
    } = body;

    if (!agreedToElectronic) {
      return NextResponse.json(
        { error: "You must check 'I agree to sign electronically' to execute this agreement." },
        { status: 400 }
      );
    }
    const createdByTag = String(sigReq.createdBy || "");
    const isEngineerContract = isEngineerContractTag(createdByTag);
    const cleanFullName = String(signerFullName || "").trim();
    const cleanDateText = String(signedDateText || "").trim();
    const effectiveSignerTitle = isEngineerContract
      ? "Employee"
      : String(signerTitle || "").trim();

    if (!cleanFullName || !signatureDataUrl || !cleanDateText) {
      return NextResponse.json(
        { error: "Full name, date, and placed signature are required." },
        { status: 400 }
      );
    }
    if (!isEngineerContract && !effectiveSignerTitle) {
      return NextResponse.json(
        { error: "Title / Role is required to sign this agreement." },
        { status: 400 }
      );
    }

    const signerIp =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "127.0.0.1";

    const pdfResult = await generateSignedAgreementPdf({
      requestId: sigReq.id,
      token: sigReq.token,
      documentTitle: sigReq.documentTitle,
      documentVersion: sigReq.documentVersion,
      renderedHtml: sigReq.renderedHtml,
      clientName: sigReq.clientName,
      clientEmail: sigReq.clientEmail,
      clientCompany: sigReq.clientCompany,
      partyBName: sigReq.partyBName,
      partyBEmail: sigReq.partyBEmail,
      signerFullName: cleanFullName,
      signerTitle: effectiveSignerTitle,
      signedDateText: cleanDateText,
      signatureDataUrl: String(signatureDataUrl),
      signatureMode: String(signatureMode || "DRAW"),
      signaturePosition: signaturePosition || { xPct: 0.1, yPct: 0.2 },
      signerIp,
    });

    const updated = await prisma.signatureRequest.update({
      where: { id: sigReq.id },
      data: {
        status: "SIGNED",
        signatureMode: String(signatureMode || "DRAW"),
        signatureDataUrl: String(signatureDataUrl),
        signaturePositionJson: JSON.stringify(signaturePosition || { xPct: 0.1, yPct: 0.2 }),
        signerFullName: cleanFullName,
        signerTitle: effectiveSignerTitle,
        signedDateText: cleanDateText,
        agreedToElectronic: true,
        signerIp,
        verificationHash: pdfResult.verificationHash,
        signedPdfPath: pdfResult.relativePath,
        signedAt: new Date(),
      },
    });

    // Email BOTH parties with the stamped PDF attached/linked
    const subject = `Executed Agreement: ${sigReq.documentTitle} (v${sigReq.documentVersion})`;
    const bodyText = `Dear ${sigReq.clientName} & ${sigReq.partyBName},\n\nThe agreement "${sigReq.documentTitle}" (v${sigReq.documentVersion}) has been electronically executed by ${signerFullName} on ${signedDateText}.\n\nVerification SHA-256: ${pdfResult.verificationHash}\nSigned PDF is attached and archived securely.\n\nRegards,\nVia Codos Legal & Operations`;

    await Promise.all([
      ...(!isEngineerContract
        ? [
            dispatchEmail({
              toEmail: sigReq.clientEmail,
              subject,
              bodyText,
              attachmentPath: pdfResult.absolutePath,
              attachmentName: `${sigReq.documentTitle.replace(/[^a-z0-9]+/gi, "-")}-SIGNED.pdf`,
              relatedEntity: `SignatureRequest:${sigReq.id}`,
            }),
          ]
        : []),
      dispatchEmail({
        toEmail: sigReq.partyBEmail,
        subject: `[Executed Copy] ${subject}`,
        bodyText,
        attachmentPath: pdfResult.absolutePath,
        attachmentName: `${sigReq.documentTitle.replace(/[^a-z0-9]+/gi, "-")}-SIGNED.pdf`,
        relatedEntity: `SignatureRequest:${sigReq.id}`,
      }),
    ]);

    // If linked to a client hiring pipeline request, advance stage to PAYMENT only once ALL pipeline agreements are SIGNED
    let allPipelineDocsSigned = true;
    let nextPipelineDoc: { token: string; documentTitle: string; status: string } | null = null;
    let pipelineDocsList: Array<{ id: string; token: string; documentTitle: string; status: string }> = [];

    if (sigReq.pipelineRequestId) {
      const pipe = await prisma.profileRequest.findUnique({
        where: { id: sigReq.pipelineRequestId },
        include: { client: true, talent: true },
      });
      if (pipe) {
        await ensurePipelineSignatureSuiteForRequest(pipe, sigReq.createdBy || sigReq.clientEmail);
      }

      const siblings = sortPipelineSignatureRequests(
        await prisma.signatureRequest.findMany({
          where: { pipelineRequestId: sigReq.pipelineRequestId },
          include: { document: { select: { slug: true } } },
          orderBy: { createdAt: "asc" },
        })
      );

      pipelineDocsList = siblings.map((s) => ({
        id: s.id,
        token: s.token,
        documentTitle: s.documentTitle,
        status: s.status,
      }));
      allPipelineDocsSigned = siblings.length >= 3 && siblings.every((s) => s.status === "SIGNED");
      const next = siblings.find((s) => s.status !== "SIGNED" && s.token !== token);
      if (next) {
        nextPipelineDoc = {
          token: next.token,
          documentTitle: next.documentTitle,
          status: next.status,
        };
      }

      if (allPipelineDocsSigned && pipe && pipe.stage !== "HIRED") {
        const engContract = await getEngineerContractForPipeline(pipe.id);
        if (engContract?.status === "SIGNED") {
          await prisma.profileRequest.update({
            where: { id: pipe.id },
            data: { stage: "PAYMENT" },
          });
        }
      }

      if (pipe) {
        await createPortalNotifications([
          {
            recipientRole: "CLIENT",
            recipientId: pipe.clientId,
            category: "AGREEMENT",
            title: `Agreement Signed: ${sigReq.documentTitle}`,
            message: allPipelineDocsSigned
              ? `Signed ${sigReq.documentTitle}. All client agreements (NDA, MSA, SOW) are now complete.`
              : `Signed ${sigReq.documentTitle}.${nextPipelineDoc ? ` Next step: sign ${nextPipelineDoc.documentTitle}.` : ""}`,
            linkUrl: "/portal",
          },
          {
            recipientRole: "ADMIN",
            recipientId: "ALL_ADMINS",
            category: "AGREEMENT",
            title: `Client Executed Agreement (${pipe.talent.profileCode})`,
            message: `${pipe.client.companyName} executed ${sigReq.documentTitle} (${signerFullName}).`,
            linkUrl: `/api/sign/${token}/pdf`,
          },
        ]);
      }
    } else if (!isEngineerContract) {
      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "AGREEMENT",
          title: `Agreement Signed: ${sigReq.documentTitle}`,
          message: `${signerFullName} (${sigReq.clientCompany || sigReq.clientEmail}) signed ${sigReq.documentTitle}.`,
          linkUrl: `/api/sign/${token}/pdf`,
        },
      ]);
    }

    // Handle Engineer Employment Contract execution (post-meeting release or careers registration)
    if (isEngineerContract) {
      const engagementPipeId = extractPipelineIdFromEngineerTag(createdByTag);
      if (engagementPipeId) {
        const pipe = await prisma.profileRequest.findUnique({
          where: { id: engagementPipeId },
          include: { talent: { select: { id: true, profileCode: true } }, client: { select: { id: true, companyName: true } } },
        });
        if (pipe && pipe.stage !== "HIRED") {
          const clientDocs = await prisma.signatureRequest.findMany({
            where: { pipelineRequestId: pipe.id },
            select: { status: true },
          });
          const clientAllSigned =
            clientDocs.length >= 3 && clientDocs.every((s) => s.status === "SIGNED");
          if (clientAllSigned) {
            await prisma.profileRequest.update({
              where: { id: pipe.id },
              data: { stage: "PAYMENT" },
            });
          }
          await createPortalNotifications([
            {
              recipientRole: "ENGINEER",
              recipientId: pipe.talentId,
              category: "AGREEMENT",
              title: "Employment Agreement Signed & Archived",
              message: `Your Employment Agreement (${sigReq.documentTitle}) has been executed and archived.`,
              linkUrl: `/api/sign/${token}/pdf`,
            },
            {
              recipientRole: "CLIENT",
              recipientId: pipe.clientId,
              category: "AGREEMENT",
              title: `Engineer Agreement Signed (${pipe.talent.profileCode})`,
              message: clientAllSigned
                ? `Engineer onboarding contract for ${pipe.talent.profileCode} is signed and your NDA/MSA/SOW suite is complete — Step 6 Onboarding Payment is unlocked.`
                : `Engineer onboarding contract for ${pipe.talent.profileCode} has been executed by Via Codos Legal.`,
              linkUrl: "/portal",
            },
            {
              recipientRole: "ADMIN",
              recipientId: "ALL_ADMINS",
              category: "AGREEMENT",
              title: `Engineer Contract Executed (${pipe.talent.profileCode})`,
              message: `${signerFullName} executed Employment Agreement for ${pipe.client.companyName} -> ${pipe.talent.profileCode}.`,
              linkUrl: `/api/sign/${token}/pdf`,
            },
          ]);
        } else if (pipe) {
          await createPortalNotifications([
            {
              recipientRole: "ENGINEER",
              recipientId: pipe.talentId,
              category: "AGREEMENT",
              title: "Employment Agreement Signed & Archived",
              message: `Your Employment Agreement (${sigReq.documentTitle}) has been executed and archived.`,
              linkUrl: `/api/sign/${token}/pdf`,
            },
            {
              recipientRole: "ADMIN",
              recipientId: "ALL_ADMINS",
              category: "AGREEMENT",
              title: `Engineer Contract Executed (${pipe.talent.profileCode})`,
              message: `${signerFullName} executed ${sigReq.documentTitle}.`,
              linkUrl: `/api/sign/${token}/pdf`,
            },
          ]);
        }
      } else if (createdByTag.startsWith("careers-registration:")) {
        const appId = createdByTag.replace("careers-registration:", "");
        const existingApp = await prisma.jobApplication.findUnique({
          where: { id: appId },
          select: { id: true, convertedProfileId: true, screeningStatus: true, screeningNotes: true },
        });
        if (existingApp) {
          const nextStatus =
            existingApp.screeningStatus === "PENDING" ||
            existingApp.screeningStatus === "CONTRACT_PENDING" ||
            existingApp.screeningStatus === "NEW"
              ? "APPROVED"
              : existingApp.screeningStatus;
          await prisma.jobApplication.update({
            where: { id: existingApp.id },
            data: {
              screeningStatus: nextStatus,
              screeningNotes: `${existingApp.screeningNotes ? `${existingApp.screeningNotes} | ` : ""}Employment Contract Signed ✓ (/api/sign/${token}/pdf · Hash: ${pdfResult.verificationHash})`,
            },
          });
        }
        await updateEngineerAccountStatus({
          applicationId: appId,
          email: sigReq.clientEmail,
          status: "ACTIVE",
        });
        await createPortalNotifications([
          ...(existingApp?.convertedProfileId
            ? [
                {
                  recipientRole: "ENGINEER" as const,
                  recipientId: existingApp.convertedProfileId,
                  category: "AGREEMENT" as const,
                  title: "Employment Agreement Activated",
                  message: `Your Via Codos Employment Agreement is executed and your Engineer Portal is now active.`,
                  linkUrl: `/api/sign/${token}/pdf`,
                },
              ]
            : []),
          {
            recipientRole: "ADMIN",
            recipientId: "ALL_ADMINS",
            category: "AGREEMENT",
            title: "Engineer Registration Contract Signed",
            message: `${signerFullName} (${sigReq.clientEmail}) signed Employment Agreement and activated their account.`,
            linkUrl: `/api/sign/${token}/pdf`,
          },
        ]);
      }
    }

    await recordAuditLog({
      actorEmail: sigReq.clientEmail,
      actorRole: isEngineerContract ? "ENGINEER_APPLICANT" : "CLIENT_SIGNER",
      action: isEngineerContract ? "ENGINEER_CONTRACT_SIGNED" : "SIGN",
      entityType: "SignatureRequest",
      entityId: sigReq.id,
      entityLabel: sigReq.documentTitle,
      summary: `${isEngineerContract ? "Engineer Employment Contract" : "Document"} electronically signed by ${signerFullName} (${sigReq.clientEmail}); stamped PDF stored and emailed to both parties.`,
      ipAddress: signerIp,
    });

    return NextResponse.json({
      signatureRequest: updated,
      pdfUrl: `/api/sign/${token}/pdf`,
      verificationHash: pdfResult.verificationHash,
      allSigned: allPipelineDocsSigned,
      nextDocument: nextPipelineDoc,
      pipelineDocs: pipelineDocsList,
      isEngineerContract,
    });
  } catch (err) {
    console.error("E-sign submit error:", err);
    return NextResponse.json({ error: "Failed to stamp and save signed PDF." }, { status: 500 });
  }
}


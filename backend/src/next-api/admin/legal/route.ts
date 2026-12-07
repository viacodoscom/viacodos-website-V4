import crypto from "node:crypto";
import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../next-lib/auth";
import { recordAuditLog, saveContentVersion } from "../../../next-lib/audit";
import { slugify } from "../../../next-lib/sanitize";
import { dispatchEmail } from "../../../next-lib/email";
import { escapeHtml, sanitizeRichHtml } from "../../../next-lib/security";
import { createPortalNotifications } from "../../../next-lib/notifications";
import {
  canAdminEditSignatureRequest,
  ensureEmploymentContractTemplate,
  ensurePipelineAgreementTemplates,
  isEngineerContractTag,
} from "../../../next-lib/legal-templates";

const LEGAL_ROLES = ["SUPER_ADMIN", "LEGAL_ADMIN"];

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, LEGAL_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  await ensurePipelineAgreementTemplates();
  await ensureEmploymentContractTemplate();

  const [types, documents, signatureRequests] = await Promise.all([
    prisma.legalDocumentType.findMany({ orderBy: { name: "asc" } }),
    prisma.legalDocument.findMany({ include: { type: true }, orderBy: { updatedAt: "desc" } }),
    prisma.signatureRequest.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  return NextResponse.json({ types, documents, signatureRequests });
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, LEGAL_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { action } = body;

    // Create unlimited new legal document types
    if (action === "CREATE_TYPE") {
      const slug = slugify(body.slug || body.name);
      const created = await prisma.legalDocumentType.create({
        data: {
          slug,
          name: body.name,
          description: body.description || null,
          isPublicPolicy: Boolean(body.isPublicPolicy),
          isPrivateTemplate: Boolean(body.isPrivateTemplate),
        },
      });
      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "CREATE",
        entityType: "LegalDocumentType",
        entityId: created.id,
        entityLabel: created.name,
        summary: `Created new legal document type "${created.name}"`,
      });
      return NextResponse.json({ type: created });
    }

    // Create or update Legal Document (with version, effectiveDate, public/template flags, version history)
    if (action === "SAVE_DOC") {
      const slug = slugify(body.slug || body.title);
      const saved = body.id
        ? await prisma.legalDocument.update({
            where: { id: body.id },
            data: {
              typeId: body.typeId,
              slug,
              title: body.title,
              version: body.version || "1.0",
              effectiveDate: new Date(body.effectiveDate || Date.now()),
              summary: body.summary || null,
              contentHtml: body.contentHtml,
              status: body.status || "PUBLISHED",
              isPublic: Boolean(body.isPublic),
              isTemplate: Boolean(body.isTemplate),
              updatedBy: session.email,
            },
          })
        : await prisma.legalDocument.create({
            data: {
              typeId: body.typeId,
              slug,
              title: body.title,
              version: body.version || "1.0",
              effectiveDate: new Date(body.effectiveDate || Date.now()),
              summary: body.summary || null,
              contentHtml: body.contentHtml,
              status: body.status || "PUBLISHED",
              isPublic: Boolean(body.isPublic),
              isTemplate: Boolean(body.isTemplate),
              updatedBy: session.email,
            },
          });

      await saveContentVersion({
        entityType: "LegalDocument",
        entityId: saved.id,
        snapshot: saved,
        changeNote: `Legal v${saved.version} (${saved.status})`,
        createdByEmail: session.email,
      });

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: body.id ? "UPDATE" : "CREATE",
        entityType: "LegalDocument",
        entityId: saved.id,
        entityLabel: saved.title,
        summary: `${body.id ? "Updated" : "Created"} legal document "${saved.title}" v${saved.version}`,
      });

      return NextResponse.json({ document: saved });
    }

    // Generate Client / Employee E-Sign Link from any Legal Document / Template (supports Admin custom edits before send)
    if (action === "GENERATE_SIGN_LINK") {
      const doc = await prisma.legalDocument.findUnique({ where: { id: body.documentId } });
      if (!doc) return NextResponse.json({ error: "Document not found." }, { status: 404 });

      const effectiveDate = new Date().toISOString().slice(0, 10);
      const rawSourceHtml =
        typeof body.customHtml === "string" && body.customHtml.trim()
          ? body.customHtml
          : doc.contentHtml;
      const recipientKind = String(body.recipientKind || "CLIENT").toUpperCase() === "ENGINEER"
        ? "ENGINEER"
        : "CLIENT";
      const targetName = String(body.clientName || "").trim();
      const targetEmail = String(body.clientEmail || "").trim();
      const targetCompany = String(body.clientCompany || targetName).trim();

      const renderedHtml = sanitizeRichHtml(
        rawSourceHtml
          .replace(/\{\{effectiveDate\}\}/g, escapeHtml(effectiveDate))
          .replace(/\{\{clientName\}\}/g, escapeHtml(targetName))
          .replace(/\{\{clientEmail\}\}/g, escapeHtml(targetEmail))
          .replace(/\{\{clientCompany\}\}/g, escapeHtml(targetCompany))
          .replace(/\{\{clientCountry\}\}/g, escapeHtml(body.clientCountry || "Global Jurisdiction"))
          .replace(/\{\{clientAddress\}\}/g, escapeHtml(body.clientAddress || body.clientCountry || "Registered Office"))
          .replace(/\{\{profileCode\}\}/g, escapeHtml(body.profileCode || "N/A"))
          .replace(/\{\{roleTitle\}\}/g, escapeHtml(body.roleTitle || "Agreed Services"))
          .replace(/\{\{domainName\}\}/g, escapeHtml(body.domainName || "Software Engineering"))
          .replace(/\{\{yearsExperience\}\}/g, escapeHtml(String(body.yearsExperience || "5")))
          .replace(/\{\{experienceLevel\}\}/g, escapeHtml(body.experienceLevel || "Senior"))
          .replace(/\{\{monthlyRateUsd\}\}/g, escapeHtml(String(body.monthlyRateUsd || "Agreed")))
          .replace(/\{\{sowReference\}\}/g, escapeHtml(body.sowReference || `SOW-${effectiveDate}`))
          .replace(/\{\{skillsSummary\}\}/g, escapeHtml(body.skillsSummary || "Full-Stack Engineering"))
          .replace(/\{\{employeeName\}\}/g, escapeHtml(targetName))
          .replace(/\{\{employeeEmail\}\}/g, escapeHtml(targetEmail))
          .replace(/\{\{employeePhone\}\}/g, escapeHtml(body.employeePhone || "On File"))
          .replace(/\{\{employeeNic\}\}/g, escapeHtml(body.employeeNic || "On File"))
          .replace(/\{\{employeeAddress\}\}/g, escapeHtml(body.employeeAddress || "Sri Lanka"))
          .replace(/\{\{jobTitle\}\}/g, escapeHtml(body.roleTitle || "Software Engineer"))
          .replace(/\{\{discipline\}\}/g, escapeHtml(body.domainName || "Software Engineering"))
          .replace(/\{\{expectedRateUsd\}\}/g, escapeHtml(String(body.monthlyRateUsd || "Agreed Rate")))
      );
      const finalTitle =
        typeof body.customTitle === "string" && body.customTitle.trim()
          ? body.customTitle.trim()
          : doc.title;

      const engineerTag =
        recipientKind === "ENGINEER" && body.talentId
          ? `engineer-engagement:${body.pipelineRequestId || `direct-${Date.now()}`}:${String(body.talentId).trim()}`
          : recipientKind === "ENGINEER"
            ? `careers-registration:admin-direct-${Date.now()}`
            : `admin-edited:${session.email}`;

      const token = `sign-${crypto.randomBytes(10).toString("hex")}`;
      const sigReq = await prisma.signatureRequest.create({
        data: {
          token,
          documentId: doc.id,
          documentTitle: finalTitle,
          documentVersion: doc.version,
          renderedHtml,
          clientName: targetName,
          clientEmail: targetEmail,
          clientCompany: body.clientCompany || (recipientKind === "ENGINEER" ? "Engineer Employment" : null),
          pipelineRequestId: body.pipelineRequestId ? String(body.pipelineRequestId) : null,
          createdBy: engineerTag,
        },
      });

      const signUrl = `/sign/${token}`;

      if (recipientKind === "CLIENT") {
        await dispatchEmail({
          toEmail: targetEmail,
          subject: `Signature Requested [Client Agreement]: ${finalTitle} — Via Codos`,
          bodyText: `Dear ${targetName},\n\nPlease review and electronically sign "${finalTitle}" (v${doc.version}) at:\n${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}${signUrl}\n\nRegards,\nVia Codos Legal`,
          relatedEntity: `SignatureRequest:${sigReq.id}`,
        });
      }

      if (recipientKind === "ENGINEER" && body.talentId) {
        await createPortalNotifications([
          {
            recipientRole: "ENGINEER",
            recipientId: String(body.talentId).trim(),
            category: "AGREEMENT",
            title: `Agreement Ready to Sign: ${finalTitle}`,
            message: `Via Codos Legal prepared "${finalTitle}" for your review and signature.`,
            linkUrl: signUrl,
          },
        ]);
      } else if (recipientKind === "CLIENT" && body.clientId) {
        await createPortalNotifications([
          {
            recipientRole: "CLIENT",
            recipientId: String(body.clientId).trim(),
            category: "AGREEMENT",
            title: `Agreement Ready to Sign: ${finalTitle}`,
            message: `Via Codos Legal sent "${finalTitle}" for your review and signature.`,
            linkUrl: signUrl,
          },
        ]);
      }

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "GENERATE_SIGN_LINK",
        entityType: "SignatureRequest",
        entityId: sigReq.id,
        entityLabel: `${finalTitle} -> ${body.clientEmail}`,
        summary: `Generated e-sign link for "${finalTitle}" sent to ${body.clientEmail}`,
      });

      return NextResponse.json({ signatureRequest: sigReq, signUrl });
    }

    // Admin/Legal edit of any unsigned SignatureRequest before signing
    if (action === "UPDATE_SIGNATURE_REQUEST") {
      const signatureId = String(body.signatureId || "").trim();
      const existing = await prisma.signatureRequest.findUnique({ where: { id: signatureId } });
      if (!existing) {
        return NextResponse.json({ error: "Signature request not found." }, { status: 404 });
      }
      if (!canAdminEditSignatureRequest(existing)) {
        return NextResponse.json(
          { error: "Already signed contracts cannot be modified." },
          { status: 400 }
        );
      }

      const nextTitle = String(body.documentTitle || "").trim() || existing.documentTitle;
      const nextHtml = sanitizeRichHtml(String(body.renderedHtml || ""));
      if (!nextHtml || nextHtml.length < 20) {
        return NextResponse.json({ error: "Contract HTML content cannot be empty." }, { status: 400 });
      }

      const keepEngineerTag = isEngineerContractTag(existing.createdBy);

      const updated = await prisma.signatureRequest.update({
        where: { id: existing.id },
        data: {
          documentTitle: nextTitle,
          renderedHtml: nextHtml,
          createdBy: keepEngineerTag ? existing.createdBy : `admin-edited:${session.email}`,
        },
      });

      if (body.resendEmail && !keepEngineerTag) {
        const signUrl = `/sign/${updated.token}`;
        await dispatchEmail({
          toEmail: updated.clientEmail,
          subject: `Updated Agreement for Signature: ${updated.documentTitle}`,
          bodyText: `Dear ${updated.clientName},\n\nVia Codos Legal has updated "${updated.documentTitle}" for your review and electronic signature at:\n${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}${signUrl}\n\nRegards,\nVia Codos Legal`,
          relatedEntity: `SignatureRequest:${updated.id}`,
        });
      }

      await recordAuditLog({
        actorId: session.userId,
        actorEmail: session.email,
        actorRole: session.role,
        action: "UPDATE_SIGNATURE_REQUEST",
        entityType: "SignatureRequest",
        entityId: updated.id,
        entityLabel: updated.documentTitle,
        summary: `Updated unsigned contract "${updated.documentTitle}" (${updated.clientEmail})`,
      });

      return NextResponse.json({ signatureRequest: updated });
    }

    return NextResponse.json({ error: "Invalid legal action." }, { status: 400 });
  } catch (err) {
    console.error("Admin legal error:", err);
    return NextResponse.json({ error: "Legal operation failed." }, { status: 500 });
  }
}


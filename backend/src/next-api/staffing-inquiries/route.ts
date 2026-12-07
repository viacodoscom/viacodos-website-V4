import { NextRequest, NextResponse } from "../../shims/next-server";
import crypto from "node:crypto";
import { prisma } from "../../next-lib/prisma";
import { dispatchEmail } from "../../next-lib/email";
import { createPortalNotifications } from "../../next-lib/notifications";
import { checkRateLimit, getClientIp } from "../../next-lib/security";
import { validateEmailAddress, validatePhoneNumber } from "../../next-lib/sanitize";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const limit = checkRateLimit(`inquiry:${ip}`, 12, 15 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many inquiry submissions. Please wait a few minutes." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const body = await req.json();
    const {
      name,
      email,
      company,
      phone,
      serviceLine,
      roleNeeded,
      domain,
      skillsText,
      headcount,
      engagementModel,
      timeline,
      timezoneOverlap,
      message,
      ndaRequired,
      projectTitle,
      projectDeadline,
      targetCountry,
      costSavingExpectation,
      expertiseLevel,
    } = body;

    if (!name || String(name).trim().length < 2 || !message || String(message).trim().length < 10) {
      return NextResponse.json(
        { error: "Name and requirement details (min 10 characters) are required." },
        { status: 400 }
      );
    }

    const emailCheck = validateEmailAddress(email);
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }
    const phoneCheck = validatePhoneNumber(phone, false);
    if (!phoneCheck.valid) {
      return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
    }

    const referenceCode = `VC-REQ-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const isProjectQuote = String(engagementModel || "").toUpperCase() === "PROJECT_BASED";
    const resolvedRole = isProjectQuote
      ? [expertiseLevel, projectTitle].filter(Boolean).join(" — ") || roleNeeded || "Project-Based Engineering Team"
      : roleNeeded;
    const resolvedTimeline = isProjectQuote
      ? [projectDeadline ? `Deadline: ${projectDeadline}` : null, timeline]
          .filter(Boolean)
          .join(" · ") || null
      : timeline;
    const resolvedMarketOverlap = isProjectQuote
      ? [
          targetCountry ? `Country: ${targetCountry}` : null,
          costSavingExpectation ? `Target Savings: ${costSavingExpectation}` : null,
        ]
          .filter(Boolean)
          .join(" | ") || timezoneOverlap
      : timezoneOverlap;

    const finalMessage = isProjectQuote
      ? [
          projectTitle ? `Project: ${String(projectTitle).trim()}` : null,
          projectDeadline ? `Deadline: ${String(projectDeadline).trim()}` : null,
          targetCountry ? `Country Market: ${String(targetCountry).trim()}` : null,
          costSavingExpectation
            ? `Cost Saving Expectation: ${String(costSavingExpectation).trim()}`
            : null,
          expertiseLevel ? `Expertise Level: ${String(expertiseLevel).trim()}` : null,
          "",
          String(message).trim(),
        ]
          .filter((x) => x !== null)
          .join("\n")
      : String(message);

    const inquiry = await prisma.staffingInquiry.create({
      data: {
        referenceCode,
        name: String(name).trim(),
        email: emailCheck.normalized,
        company: company ? String(company).trim() : null,
        phone: phoneCheck.normalized || null,
        serviceLine: String(
          serviceLine ||
            (isProjectQuote
              ? "Project-Based Software & Engineering Delivery"
              : "IT Outsourcing & Staff Augmentation")
        ),
        roleNeeded: resolvedRole ? String(resolvedRole) : null,
        domain: domain ? String(domain) : null,
        skillsText: skillsText ? String(skillsText) : null,
        headcount: Number(headcount || 1),
        engagementModel: engagementModel ? String(engagementModel) : null,
        timeline: resolvedTimeline ? String(resolvedTimeline) : null,
        timezoneOverlap: resolvedMarketOverlap ? String(resolvedMarketOverlap) : null,
        message: finalMessage,
        ndaRequired: Boolean(ndaRequired ?? true),
      },
    });

    await dispatchEmail({
      toEmail: String(email),
      ccEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
      subject: `Via Codos Request Received [${referenceCode}]`,
      bodyText: `Hello ${name},\n\nThank you for submitting your staff augmentation / engineering inquiry (${referenceCode}).\n\nOur delivery leadership team has received your requirements (${roleNeeded || serviceLine}) and will contact you shortly with suitable vetted engineering or management resources${ndaRequired ? " under NDA" : ""}.\n\nRegards,\nVia Codos (PVT) LTD`,
      relatedEntity: `StaffingInquiry:${inquiry.id}`,
    });

    const existingClient = await prisma.clientUser.findUnique({
      where: { email: emailCheck.normalized },
      select: { id: true },
    });

    await createPortalNotifications([
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "PIPELINE",
        title: `New Custom Request: ${referenceCode}`,
        message: `${inquiry.name} (${inquiry.company || "Individual"}) requested ${inquiry.roleNeeded || inquiry.domain || inquiry.serviceLine}. Open Client Pipeline to match & release a Custom CV.`,
        linkUrl: "/admin?tab=PIPELINE",
      },
      ...(existingClient
        ? [
            {
              recipientRole: "CLIENT" as const,
              recipientId: existingClient.id,
              category: "PIPELINE" as const,
              title: `Custom Request Logged: ${referenceCode}`,
              message: `Your custom request (${inquiry.roleNeeded || inquiry.domain || inquiry.serviceLine}) has been sent to Via Codos Management.`,
              linkUrl: "/portal",
            },
          ]
        : []),
    ]);

    return NextResponse.json({ inquiry, referenceCode });
  } catch (err) {
    console.error("Inquiry error:", err);
    return NextResponse.json({ error: "Failed to submit inquiry." }, { status: 500 });
  }
}


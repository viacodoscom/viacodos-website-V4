import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { hashPassword, signClientToken, CLIENT_COOKIE, SESSION_MAX_AGE_SECONDS } from "../../../../next-lib/auth";
import { dispatchEmail } from "../../../../next-lib/email";
import { checkRateLimit, getClientIp } from "../../../../next-lib/security";
import {
  validateEmailAddress,
  validateOptionalHttpUrl,
  validatePhoneNumber,
} from "../../../../next-lib/sanitize";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const limit = checkRateLimit(`portal-register:${ip}`, 10, 15 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }

    const body = await req.json();
    const {
      name,
      email,
      password,
      confirmPassword,
      companyName,
      companyWebsite,
      companyCountry,
      jobTitle,
      phone,
    } = body;

    if (!name || String(name).trim().length < 2 || !companyName || String(companyName).trim().length < 2) {
      return NextResponse.json(
        { error: "Full name and legal company name are required." },
        { status: 400 }
      );
    }

    const emailCheck = validateEmailAddress(email);
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }
    const normalizedEmail = emailCheck.normalized;

    const phoneCheck = validatePhoneNumber(phone, false);
    if (!phoneCheck.valid) {
      return NextResponse.json({ error: phoneCheck.error }, { status: 400 });
    }

    const websiteCheck = validateOptionalHttpUrl(companyWebsite, "Company Website");
    if (!websiteCheck.valid) {
      return NextResponse.json({ error: websiteCheck.error }, { status: 400 });
    }

    if (!password || String(password).length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }
    if (confirmPassword !== undefined && String(password) !== String(confirmPassword)) {
      return NextResponse.json(
        { error: "Password and Confirm Password do not match." },
        { status: 400 }
      );
    }
    const existing = await prisma.clientUser.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
    }

    const client = await prisma.clientUser.create({
      data: {
        name: String(name).trim(),
        email: normalizedEmail,
        passwordHash: hashPassword(String(password)),
        companyName: String(companyName).trim(),
        companyWebsite: websiteCheck.normalized || null,
        companyCountry: companyCountry ? String(companyCountry).trim() : null,
        jobTitle: jobTitle ? String(jobTitle).trim() : null,
        phone: phoneCheck.normalized || null,
        verificationStatus: "PENDING",
      },
    });

    await dispatchEmail({
      toEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
      subject: `New Client Verification Request: ${companyName}`,
      bodyText: `New client registered: ${name} (${normalizedEmail}) from ${companyName} (${companyWebsite || "no website"}). Review and verify in /admin/clients.`,
      relatedEntity: `ClientUser:${client.id}`,
    });

    const token = await signClientToken({
      clientId: client.id,
      email: client.email,
      name: client.name,
      companyName: client.companyName,
      verificationStatus: client.verificationStatus,
      kind: "client",
    });

    const res = NextResponse.json({
      client: {
        id: client.id,
        name: client.name,
        email: client.email,
        companyName: client.companyName,
        verificationStatus: client.verificationStatus,
      },
    });
    res.cookies.set(CLIENT_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Registration failed." }, { status: 500 });
  }
}

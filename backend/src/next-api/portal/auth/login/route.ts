import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { verifyPassword, signClientToken, CLIENT_COOKIE, SESSION_MAX_AGE_SECONDS } from "../../../../next-lib/auth";
import { dispatchEmail } from "../../../../next-lib/email";
import { createPortalNotifications, lookupAdminNotifyEmail } from "../../../../next-lib/notifications";
import { formatInstantInTimezone, SRI_LANKA_TIMEZONE } from "../../../../next-lib/timezone";
import {
  checkLoginLockout,
  checkRateLimit,
  clearLoginFailures,
  getClientIp,
  recordLoginFailure,
} from "../../../../next-lib/security";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const ipLimit = checkRateLimit(`portal-login-ip:${ip}`, 30, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSec) } }
      );
    }

    const { email, password } = await req.json();
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const lockKey = `client:${ip}:${cleanEmail}`;
    const lockState = checkLoginLockout(lockKey);
    if (lockState.locked) {
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${lockState.retryAfterSec}s.` },
        { status: 429, headers: { "Retry-After": String(lockState.retryAfterSec) } }
      );
    }

    const client = await prisma.clientUser.findUnique({ where: { email: cleanEmail } });
    if (!client || !verifyPassword(String(password), client.passwordHash)) {
      recordLoginFailure(lockKey);
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    clearLoginFailures(lockKey);

    try {
      const [adminEmail, activePipes] = await Promise.all([
        lookupAdminNotifyEmail(),
        prisma.profileRequest.findMany({
          where: {
            clientId: client.id,
            stage: { notIn: ["REJECTED", "RELEASED"] },
          },
          select: {
            stage: true,
            talent: { select: { profileCode: true } },
          },
          take: 10,
          orderBy: { updatedAt: "desc" },
        }),
      ]);
      const lkTime = formatInstantInTimezone(new Date(), SRI_LANKA_TIMEZONE);
      const pipeSummary =
        activePipes.length > 0
          ? activePipes.map((p) => `${p.talent.profileCode} (${p.stage})`).join(", ")
          : "No active pipeline requests yet";

      await dispatchEmail({
        toEmail: adminEmail,
        subject: `Client Portal Login: ${client.companyName} (${client.name})`,
        bodyText: `A client signed in to the Via Codos Client Portal / Pipeline.\n\nClient: ${client.name} (${client.email})\nCompany: ${client.companyName}\nVerification Status: ${client.verificationStatus}\nActive Pipeline: ${pipeSummary}\nLogin Time (Sri Lanka / LK): ${lkTime} (Asia/Colombo)\nIP Address: ${ip}\n\nOpen /admin?tab=PIPELINE to view their pipeline.`,
        relatedEntity: `ClientUser:${client.id}`,
      });

      await createPortalNotifications([
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "PIPELINE",
          title: `Client Login: ${client.companyName}`,
          message: `${client.name} (${client.email}) signed into Client Portal at ${lkTime} (LK Time). Pipeline: ${pipeSummary}.`,
          linkUrl: "/admin?tab=PIPELINE",
        },
      ]);
    } catch (notifyErr) {
      console.error("Client login notification warning:", notifyErr);
    }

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
    return NextResponse.json({ error: "Login failed." }, { status: 500 });
  }
}

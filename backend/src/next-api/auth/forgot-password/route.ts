import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { hashPassword } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { recordAuditLog } from "../../../next-lib/audit";
import { checkRateLimit, clearLoginFailures, getClientIp } from "../../../next-lib/security";
import {
  findEngineerAccountByIdentifier,
  updateEngineerPasswordById,
} from "../../../next-lib/engineer-store";
import {
  consumePasswordResetToken,
  createPasswordResetOtp,
  normalizeResetRole,
  verifyPasswordResetOtp,
  type ResetPortalRole,
} from "../../../next-lib/password-reset-store";

interface ResolvedResetAccount {
  role: ResetPortalRole;
  accountId: string;
  email: string;
  name: string;
  lockoutIdentifiers: string[];
}

async function resolveResetAccount(
  role: ResetPortalRole,
  identifierRaw: string
): Promise<ResolvedResetAccount | null> {
  const clean = String(identifierRaw || "").trim();
  if (!clean) return null;
  const lowerEmail = clean.toLowerCase();

  if (role === "ADMIN") {
    const admin = await prisma.adminUser.findUnique({ where: { email: lowerEmail } });
    if (!admin || !admin.isActive) return null;
    return {
      role,
      accountId: admin.id,
      email: admin.email,
      name: admin.name,
      lockoutIdentifiers: [`admin::${admin.email}`],
    };
  }

  if (role === "CLIENT") {
    const client = await prisma.clientUser.findUnique({ where: { email: lowerEmail } });
    if (!client) return null;
    return {
      role,
      accountId: client.id,
      email: client.email,
      name: client.name,
      lockoutIdentifiers: [`client::${client.email}`],
    };
  }

  const eng = await findEngineerAccountByIdentifier(clean);
  if (!eng || eng.status === "REJECTED" || eng.status === "DISABLED") return null;
  return {
    role,
    accountId: eng.id,
    email: eng.email,
    name: eng.name,
    lockoutIdentifiers: [eng.email.toLowerCase(), eng.profileCode.toLowerCase()],
  };
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const body = await req.json();
    const role = normalizeResetRole(body.role);
    const action = String(body.action || "").trim().toUpperCase();
    const identifier = String(body.identifier || body.email || "").trim();

    if (!role) {
      return NextResponse.json({ error: "Valid login role is required." }, { status: 400 });
    }
    if (!identifier) {
      return NextResponse.json(
        { error: role === "ENGINEER" ? "Enter your registered email or Staff ID." : "Enter your registered email address." },
        { status: 400 }
      );
    }

    const ipRate = checkRateLimit(`forgot-pwd-ip:${role}:${ip}`, 20, 15 * 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        { error: "Too many password reset requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(ipRate.retryAfterSec) } }
      );
    }

    const portalLabel =
      role === "ADMIN" ? "Admin Console" : role === "ENGINEER" ? "Engineer Portal" : "Client Portal";

    if (action === "REQUEST_OTP") {
      const targetRate = checkRateLimit(
        `forgot-pwd-target:${role}:${identifier.toLowerCase()}`,
        5,
        15 * 60 * 1000
      );
      if (!targetRate.allowed) {
        return NextResponse.json(
          { error: "Too many OTP requests for this account. Wait a few minutes before requesting another code." },
          { status: 429, headers: { "Retry-After": String(targetRate.retryAfterSec) } }
        );
      }

      const account = await resolveResetAccount(role, identifier);
      if (account) {
        const { otpCode } = await createPasswordResetOtp({
          role,
          accountId: account.accountId,
          email: account.email,
        });

        await dispatchEmail({
          toEmail: account.email,
          subject: `Your Via Codos ${portalLabel} Password Reset OTP Key`,
          bodyText: `Hello ${account.name},\n\nWe received a request to reset the password for your Via Codos ${portalLabel} account (${account.email}).\n\nYour 6-digit OTP verification key: ${otpCode}\n\nEnter this OTP key on the website to verify your identity and set a new password. This OTP expires in 10 minutes.\n\nIf you did not request a password reset, you can safely ignore this email.\n\nVia Codos Security`,
          relatedEntity: `PasswordReset:${role}:${account.accountId}`,
        });

        await recordAuditLog({
          actorEmail: account.email,
          actorRole: role,
          action: "PASSWORD_RESET_OTP_SENT",
          entityType: role === "ADMIN" ? "AdminUser" : role === "CLIENT" ? "ClientUser" : "EngineerAccount",
          entityId: account.accountId,
          entityLabel: account.email,
          summary: `Password reset OTP key dispatched to ${account.email} (${portalLabel}).`,
          ipAddress: ip,
        });
      }

      return NextResponse.json({
        ok: true,
        message:
          "If a matching active account exists, a 6-digit OTP verification key has been sent to its registered email address (valid for 10 minutes).",
      });
    }

    if (action === "VERIFY_OTP") {
      const account = await resolveResetAccount(role, identifier);
      if (!account) {
        return NextResponse.json(
          { error: "Invalid or expired OTP key. Check your email or request a new OTP." },
          { status: 400 }
        );
      }

      const check = await verifyPasswordResetOtp({
        role,
        accountId: account.accountId,
        otpCode: String(body.otpCode || ""),
      });
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }

      return NextResponse.json({
        ok: true,
        resetToken: check.resetToken,
        email: account.email,
        message: "OTP verified. You can now choose a new password.",
      });
    }

    if (action === "RESET_PASSWORD") {
      const newPassword = String(body.newPassword || "");
      const confirmPassword = String(body.confirmPassword ?? newPassword);
      const resetToken = String(body.resetToken || "").trim();

      if (newPassword.length < 8) {
        return NextResponse.json(
          { error: "New password must be at least 8 characters long." },
          { status: 400 }
        );
      }
      if (newPassword !== confirmPassword) {
        return NextResponse.json(
          { error: "Passwords do not match." },
          { status: 400 }
        );
      }
      if (!resetToken) {
        return NextResponse.json(
          { error: "OTP verification token is required. Verify your OTP key first." },
          { status: 400 }
        );
      }

      const account = await resolveResetAccount(role, identifier);
      if (!account) {
        return NextResponse.json(
          { error: "Password reset session expired or invalid." },
          { status: 400 }
        );
      }

      const validToken = await consumePasswordResetToken({
        role,
        accountId: account.accountId,
        resetToken,
      });
      if (!validToken) {
        return NextResponse.json(
          { error: "OTP verification expired or already used. Please request a new OTP key." },
          { status: 400 }
        );
      }

      const newHash = hashPassword(newPassword);
      if (role === "ADMIN") {
        await prisma.adminUser.update({
          where: { id: account.accountId },
          data: { passwordHash: newHash },
        });
        clearLoginFailures(`admin:${ip}:${account.email}`);
      } else if (role === "CLIENT") {
        await prisma.clientUser.update({
          where: { id: account.accountId },
          data: { passwordHash: newHash },
        });
        clearLoginFailures(`client:${ip}:${account.email}`);
      } else {
        await updateEngineerPasswordById(account.accountId, newHash);
        clearLoginFailures(`engineer:${account.email.toLowerCase()}:${ip}`);
        for (const idPart of account.lockoutIdentifiers) {
          clearLoginFailures(`engineer:${idPart}:${ip}`);
        }
      }

      try {
        await dispatchEmail({
          toEmail: account.email,
          subject: `Via Codos ${portalLabel} Password Changed`,
          bodyText: `Hello ${account.name},\n\nYour Via Codos ${portalLabel} password was updated successfully using email OTP verification.\n\nIf you did not perform this change, contact Via Codos Support immediately.\n\nVia Codos Security`,
          relatedEntity: `PasswordReset:${role}:${account.accountId}`,
        });
      } catch (emailErr) {
        console.error("Password change confirmation email warning:", emailErr);
      }

      await recordAuditLog({
        actorEmail: account.email,
        actorRole: role,
        action: "PASSWORD_RESET_COMPLETED",
        entityType: role === "ADMIN" ? "AdminUser" : role === "CLIENT" ? "ClientUser" : "EngineerAccount",
        entityId: account.accountId,
        entityLabel: account.email,
        summary: `Password changed via email OTP verification for ${account.email} (${portalLabel}).`,
        ipAddress: ip,
      });

      return NextResponse.json({
        ok: true,
        identifier: account.email,
        message: "Your password has been updated! You can now sign in with your new password.",
      });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Forgot password error:", err);
    return NextResponse.json({ error: "Unable to process password reset request." }, { status: 500 });
  }
}


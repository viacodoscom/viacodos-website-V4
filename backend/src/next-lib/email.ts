import fs from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { prisma } from "./prisma";
import { readFileBytes, type StorageBucket } from "./storage";

const globalForEmail = globalThis as unknown as {
  __vcRecentEmailDispatches?: Map<string, number>;
};

function getRecentEmailMap(): Map<string, number> {
  if (!globalForEmail.__vcRecentEmailDispatches) {
    globalForEmail.__vcRecentEmailDispatches = new Map();
  }
  return globalForEmail.__vcRecentEmailDispatches;
}

export function markRecentEmailDispatched(email: string, atMs = Date.now()): void {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return;
  const map = getRecentEmailMap();
  if (map.size > 500) {
    const cutoff = atMs - 30_000;
    for (const [k, ts] of map.entries()) {
      if (ts < cutoff) map.delete(k);
    }
  }
  map.set(key, atMs);
}

export function wasEmailDispatchedRecently(
  email: string,
  windowMs = 8_000,
  nowMs = Date.now()
): boolean {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return false;
  const ts = getRecentEmailMap().get(key);
  return typeof ts === "number" && nowMs - ts >= 0 && nowMs - ts <= windowMs;
}

export function isEmailJsConfigured(): boolean {
  return Boolean(
    process.env.EMAILJS_SERVICE_ID?.trim() &&
      process.env.EMAILJS_TEMPLATE_ID?.trim() &&
      process.env.EMAILJS_PUBLIC_KEY?.trim()
  );
}

export function resolvePublicSiteUrl(req?: {
  headers: { get(name: string): string | null };
  url?: string;
}): string {
  const configured = String(process.env.NEXT_PUBLIC_SITE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  if (configured) return configured;
  if (req) {
    const proto = req.headers.get("x-forwarded-proto") || "https";
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    if (host) return `${proto}://${host}`.replace(/\/+$/, "");
    if (req.url) {
      try {
        return new URL(req.url).origin.replace(/\/+$/, "");
      } catch {
        // ignore invalid url
      }
    }
  }
  return "https://viacodos.com";
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

interface SendEmailParams {
  toEmail: string;
  ccEmail?: string;
  subject: string;
  bodyText: string;
  attachmentPath?: string;
  attachmentName?: string;
  relatedEntity?: string;
}

const BLOCKED_RECIPIENT_EMAILS = new Set(["client@enterprise-demo.com"]);

export function isBlockedRecipientEmail(email?: string | null): boolean {
  const clean = String(email || "").trim().toLowerCase();
  return Boolean(clean && BLOCKED_RECIPIENT_EMAILS.has(clean));
}

export function stripBlockedRecipients(raw?: string | null): string[] {
  return String(raw || "")
    .split(",")
    .map((addr) => addr.trim())
    .filter((addr) => addr && !isBlockedRecipientEmail(addr));
}

export async function dispatchEmail(params: SendEmailParams) {
  const allowedTo = stripBlockedRecipients(params.toEmail);
  const allowedCc = stripBlockedRecipients(params.ccEmail);
  if (allowedTo.length === 0) {
    return null;
  }
  const normalizedTo = allowedTo.join(", ");
  const normalizedCc = allowedCc.length > 0 ? allowedCc.join(", ") : undefined;

  markRecentEmailDispatched(normalizedTo);
  if (normalizedCc) {
    for (const cc of allowedCc) {
      markRecentEmailDispatched(cc);
    }
  }

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || "587");
  const from = process.env.SMTP_FROM || "Via Codos <info@viacodos.com>";

  let status = "LOGGED_LOCAL";
  let errorMessage: string | null = null;

  if (host && user && pass) {
    try {
      let attachmentItem: { filename: string; path?: string; content?: Buffer } | undefined;
      if (params.attachmentPath) {
        try {
          await fs.access(params.attachmentPath);
          attachmentItem = {
            filename: params.attachmentName || "document.pdf",
            path: params.attachmentPath,
          };
        } catch {
          const normalized = params.attachmentPath.replace(/\\/g, "/");
          const bucketMatch = normalized.match(
            /\/(uploads|cvs|interviews|custom-cvs|signed-pdfs|invoices|payslips)\/([^/]+)$/
          );
          if (bucketMatch) {
            try {
              const buf = await readFileBytes(
                bucketMatch[1] as StorageBucket,
                bucketMatch[2]
              );
              attachmentItem = {
                filename: params.attachmentName || bucketMatch[2],
                content: buf,
              };
            } catch {
              // Send email without attachment rather than failing SMTP on missing /tmp file
            }
          }
        }
      }

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: { user, pass },
      });
      await transporter.sendMail({
        from,
        to: normalizedTo,
        cc: normalizedCc,
        subject: params.subject,
        text: params.bodyText,
        attachments: attachmentItem ? [attachmentItem] : undefined,
      });
      status = "SENT";
    } catch (err) {
      status = "FAILED";
      errorMessage = err instanceof Error ? err.message : "SMTP send error";
    }
  } else if (isEmailJsConfigured()) {
    try {
      const payload: Record<string, unknown> = {
        service_id: process.env.EMAILJS_SERVICE_ID!.trim(),
        template_id: process.env.EMAILJS_TEMPLATE_ID!.trim(),
        user_id: process.env.EMAILJS_PUBLIC_KEY!.trim(),
        template_params: {
          to_email: normalizedTo,
          cc_email: normalizedCc || "",
          subject: params.subject,
          message: params.bodyText,
          body_text: params.bodyText,
          from_name: "Via Codos",
          reply_to: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
        },
      };
      const privateKey = process.env.EMAILJS_PRIVATE_KEY?.trim();
      if (privateKey) {
        payload.accessToken = privateKey;
      }

      const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        status = "SENT";
      } else {
        const errText = await res.text().catch(() => "");
        status = "FAILED";
        errorMessage = `EmailJS HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ""}`;
      }
    } catch (err) {
      status = "FAILED";
      errorMessage = err instanceof Error ? err.message : "EmailJS send error";
    }
  }

  return prisma.emailOutbox.create({
    data: {
      toEmail: normalizedTo,
      ccEmail: normalizedCc ?? null,
      subject: params.subject,
      bodyText: params.bodyText,
      attachmentPath: params.attachmentPath ?? null,
      status,
      errorMessage,
      relatedEntity: params.relatedEntity ?? null,
    },
  });
}


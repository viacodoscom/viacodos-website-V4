import fs from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { prisma } from "./prisma";
import { readFileBytes, type StorageBucket } from "./storage";

interface SendEmailParams {
  toEmail: string;
  ccEmail?: string;
  subject: string;
  bodyText: string;
  attachmentPath?: string;
  attachmentName?: string;
  relatedEntity?: string;
}

export async function dispatchEmail(params: SendEmailParams) {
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
        to: params.toEmail,
        cc: params.ccEmail,
        subject: params.subject,
        text: params.bodyText,
        attachments: attachmentItem ? [attachmentItem] : undefined,
      });
      status = "SENT";
    } catch (err) {
      status = "FAILED";
      errorMessage = err instanceof Error ? err.message : "SMTP send error";
    }
  }

  return prisma.emailOutbox.create({
    data: {
      toEmail: params.toEmail,
      ccEmail: params.ccEmail ?? null,
      subject: params.subject,
      bodyText: params.bodyText,
      attachmentPath: params.attachmentPath ?? null,
      status,
      errorMessage,
      relatedEntity: params.relatedEntity ?? null,
    },
  });
}


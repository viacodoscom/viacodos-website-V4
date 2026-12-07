import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { dispatchEmail, wasEmailDispatchedRecently } from "@/lib/email";

export type NotificationRecipientRole = "ADMIN" | "CLIENT" | "ENGINEER";

export type NotificationCategory =
  | "PIPELINE"
  | "INTERVIEW"
  | "MEETING"
  | "AGREEMENT"
  | "PAYMENT"
  | "TASK"
  | "ENGAGEMENT"
  | "SYSTEM";

export interface PortalNotificationRow {
  id: string;
  recipientRole: NotificationRecipientRole;
  recipientId: string;
  category: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export type NotificationActor =
  | { role: "ADMIN" }
  | { role: "CLIENT"; clientId: string }
  | { role: "ENGINEER"; talentId: string };

export interface CreatePortalNotificationInput {
  recipientRole: NotificationRecipientRole;
  /** Use "ALL_ADMINS" for ADMIN, client.id for CLIENT, talent.id for ENGINEER */
  recipientId: string;
  category: NotificationCategory;
  title: string;
  message: string;
  linkUrl?: string | null;
  sendEmail?: boolean;
}

const globalForNotif = globalThis as unknown as {
  __vcNotificationSchemaReady?: Promise<void>;
};

export async function ensureNotificationSchema(): Promise<void> {
  if (!globalForNotif.__vcNotificationSchemaReady) {
    globalForNotif.__vcNotificationSchemaReady = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "PortalNotification" (
          "id" TEXT PRIMARY KEY,
          "recipientRole" TEXT NOT NULL,
          "recipientId" TEXT NOT NULL,
          "category" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "message" TEXT NOT NULL,
          "linkUrl" TEXT,
          "isRead" INTEGER NOT NULL DEFAULT 0,
          "createdAt" TEXT NOT NULL
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "idx_PortalNotification_recipient"
        ON "PortalNotification" ("recipientRole", "recipientId", "createdAt");
      `);
    })().catch((err) => {
      globalForNotif.__vcNotificationSchemaReady = undefined;
      throw err;
    });
  }
  await globalForNotif.__vcNotificationSchemaReady;
}

/**
 * Pure authorization predicate: verifies a notification row belongs strictly to the actor.
 * Prevents cross-role (Admin/Client/Engineer) and cross-tenant (Client A vs B, Engineer A vs B) leaks.
 */
export function isNotificationVisibleToActor(
  row: Pick<PortalNotificationRow, "recipientRole" | "recipientId">,
  actor: NotificationActor,
): boolean {
  if (actor.role === "ADMIN") {
    return row.recipientRole === "ADMIN";
  }
  if (actor.role === "CLIENT") {
    return (
      row.recipientRole === "CLIENT" &&
      Boolean(actor.clientId) &&
      row.recipientId === actor.clientId
    );
  }
  if (actor.role === "ENGINEER") {
    return (
      row.recipientRole === "ENGINEER" &&
      Boolean(actor.talentId) &&
      row.recipientId === actor.talentId
    );
  }
  return false;
}

async function resolveRecipientEmail(
  role: NotificationRecipientRole,
  recipientId: string,
  cache: Map<string, string | null>
): Promise<string | null> {
  const key = `${role}:${recipientId}`;
  if (cache.has(key)) return cache.get(key) ?? null;

  let email: string | null = null;
  try {
    if (role === "ADMIN") {
      email = await lookupAdminNotifyEmail();
    } else if (role === "CLIENT") {
      const client = await prisma.clientUser.findUnique({
        where: { id: recipientId },
        select: { email: true },
      });
      email = client?.email ?? null;
    } else if (role === "ENGINEER") {
      const eng = await lookupEngineerNotificationContact(recipientId);
      email = eng?.email ?? null;
    }
  } catch {
    email = null;
  }

  cache.set(key, email);
  return email;
}

function formatNotificationEmailLink(linkUrl?: string | null): string {
  const clean = String(linkUrl || "").trim();
  if (!clean) return "";
  if (/^https?:\/\//i.test(clean)) return `\n\nOpen Link: ${clean}`;
  const baseUrl = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim().replace(/\/+$/, "");
  if (clean.startsWith("/") && baseUrl && /^https?:\/\//i.test(baseUrl)) {
    return `\n\nOpen Link: ${baseUrl}${clean}`;
  }
  return clean.startsWith("/") ? `\n\nPortal Path: ${clean}` : "";
}

/**
 * Pure email-mirroring gate: Client portal notifications mirror to email unless
 * opted out, whereas Admin and Engineer/Employee bell notifications stay
 * in-app only unless explicitly opted in with `sendEmail: true`.
 */
export function shouldMirrorNotificationEmail(
  item: Pick<CreatePortalNotificationInput, "recipientRole" | "sendEmail">,
  options?: { sendEmail?: boolean }
): boolean {
  if (options?.sendEmail === false || item.sendEmail === false) return false;
  if (item.recipientRole === "ADMIN" || item.recipientRole === "ENGINEER") {
    return item.sendEmail === true;
  }
  return true;
}

export async function createPortalNotifications(
  items: CreatePortalNotificationInput[],
  options?: { sendEmail?: boolean }
): Promise<void> {
  if (!items || items.length === 0) return;
  try {
    await ensureNotificationSchema();
    const now = new Date().toISOString();
    const emailCache = new Map<string, string | null>();

    for (const item of items) {
      if (!item.recipientId || !item.title || !item.message) continue;
      const id = `notif_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      await prisma.$executeRawUnsafe(
        `INSERT INTO "PortalNotification" ("id", "recipientRole", "recipientId", "category", "title", "message", "linkUrl", "isRead", "createdAt")
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        id,
        item.recipientRole,
        item.recipientId,
        item.category,
        item.title.slice(0, 220),
        item.message.slice(0, 1200),
        item.linkUrl ?? null,
        now,
      );

      if (shouldMirrorNotificationEmail(item, options)) {
        try {
          const toEmail = await resolveRecipientEmail(
            item.recipientRole,
            item.recipientId,
            emailCache
          );
          if (toEmail && !wasEmailDispatchedRecently(toEmail, 8_000)) {
            const linkLine = formatNotificationEmailLink(item.linkUrl);
            await dispatchEmail({
              toEmail,
              subject: `[Via Codos · ${item.category}] ${item.title.slice(0, 180)}`,
              bodyText: `${item.title}\n\n${item.message}${linkLine}\n\nRegards,\nVia Codos Delivery Team`,
              relatedEntity: `PortalNotification:${id}`,
            });
          }
        } catch (emailErr) {
          console.error("Notification email mirror warning:", emailErr);
        }
      }
    }
  } catch (error) {
    console.error("Failed to persist portal notifications:", error);
  }
}

export async function listNotificationsForActor(
  actor: NotificationActor,
  limit = 40,
): Promise<{ notifications: PortalNotificationRow[]; unreadCount: number }> {
  await ensureNotificationSchema();
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));

  const targetId =
    actor.role === "ADMIN"
      ? "ALL_ADMINS"
      : actor.role === "CLIENT"
        ? actor.clientId
        : actor.talentId;

  const rawRows = await prisma.$queryRawUnsafe<
    Array<{
      id: string;
      recipientRole: string;
      recipientId: string;
      category: string;
      title: string;
      message: string;
      linkUrl: string | null;
      isRead: number | bigint;
      createdAt: string;
    }>
  >(
    actor.role === "ADMIN"
      ? `SELECT "id", "recipientRole", "recipientId", "category", "title", "message", "linkUrl", "isRead", "createdAt"
         FROM "PortalNotification"
         WHERE "recipientRole" = 'ADMIN'
         ORDER BY "createdAt" DESC
         LIMIT ?`
      : `SELECT "id", "recipientRole", "recipientId", "category", "title", "message", "linkUrl", "isRead", "createdAt"
         FROM "PortalNotification"
         WHERE "recipientRole" = ? AND "recipientId" = ?
         ORDER BY "createdAt" DESC
         LIMIT ?`,
    ...(actor.role === "ADMIN"
      ? [safeLimit]
      : [actor.role, targetId, safeLimit]),
  );

  const notifications: PortalNotificationRow[] = rawRows
    .map((r) => ({
      id: String(r.id),
      recipientRole: r.recipientRole as NotificationRecipientRole,
      recipientId: String(r.recipientId),
      category: String(r.category),
      title: String(r.title),
      message: String(r.message),
      linkUrl: r.linkUrl ? String(r.linkUrl) : null,
      isRead: Number(r.isRead) === 1,
      createdAt: String(r.createdAt),
    }))
    .filter((row) => isNotificationVisibleToActor(row, actor));

  const unreadRows = await prisma.$queryRawUnsafe<Array<{ cnt: number | bigint }>>(
    actor.role === "ADMIN"
      ? `SELECT COUNT(*) AS cnt FROM "PortalNotification" WHERE "recipientRole" = 'ADMIN' AND "isRead" = 0`
      : `SELECT COUNT(*) AS cnt FROM "PortalNotification" WHERE "recipientRole" = ? AND "recipientId" = ? AND "isRead" = 0`,
    ...(actor.role === "ADMIN" ? [] : [actor.role, targetId]),
  );

  const unreadCount = Number(unreadRows?.[0]?.cnt ?? 0);
  return { notifications, unreadCount };
}

export async function markNotificationsReadForActor(
  actor: NotificationActor,
  options: { notificationId?: string; markAllRead?: boolean },
): Promise<void> {
  await ensureNotificationSchema();
  const targetId =
    actor.role === "ADMIN"
      ? "ALL_ADMINS"
      : actor.role === "CLIENT"
        ? actor.clientId
        : actor.talentId;

  if (options.markAllRead) {
    if (actor.role === "ADMIN") {
      await prisma.$executeRawUnsafe(
        `UPDATE "PortalNotification" SET "isRead" = 1 WHERE "recipientRole" = 'ADMIN' AND "isRead" = 0`,
      );
    } else {
      await prisma.$executeRawUnsafe(
        `UPDATE "PortalNotification" SET "isRead" = 1 WHERE "recipientRole" = ? AND "recipientId" = ? AND "isRead" = 0`,
        actor.role,
        targetId,
      );
    }
    return;
  }

  if (options.notificationId) {
    if (actor.role === "ADMIN") {
      await prisma.$executeRawUnsafe(
        `UPDATE "PortalNotification" SET "isRead" = 1 WHERE "id" = ? AND "recipientRole" = 'ADMIN'`,
        options.notificationId,
      );
    } else {
      await prisma.$executeRawUnsafe(
        `UPDATE "PortalNotification" SET "isRead" = 1 WHERE "id" = ? AND "recipientRole" = ? AND "recipientId" = ?`,
        options.notificationId,
        actor.role,
        targetId,
      );
    }
  }
}

export async function lookupAdminNotifyEmail(): Promise<string> {
  if (process.env.ADMIN_NOTIFY_EMAIL) return process.env.ADMIN_NOTIFY_EMAIL;
  try {
    const admin = await prisma.adminUser.findFirst({
      orderBy: { createdAt: "asc" },
      select: { email: true },
    });
    if (admin?.email) return admin.email;
  } catch {
    // Fallback below
  }
  return "admin@viacodos.com";
}

export async function lookupEngineerNotificationContact(
  talentId: string,
): Promise<{
  email: string | null;
  name: string;
  profileCode: string;
  roleTitle: string;
} | null> {
  if (!talentId) return null;
  try {
    const talent = await prisma.talentProfile.findUnique({
      where: { id: talentId },
      select: {
        id: true,
        profileCode: true,
        roleTitle: true,
        displayName: true,
        internalCandidateId: true,
      },
    });
    if (!talent) return null;

    let accountEmail: string | null = null;
    let accountName: string | null = null;
    try {
      const accRows = await prisma.$queryRaw<Array<{ email: string; name: string }>>`
        SELECT "email", "name" FROM "EngineerAccount" WHERE "talentId" = ${talentId} LIMIT 1
      `;
      accountEmail = accRows[0]?.email ?? null;
      accountName = accRows[0]?.name ?? null;
    } catch {
      // Ignore if EngineerAccount table not yet initialized
    }

    let appEmail: string | null = null;
    let appName: string | null = null;
    if (talent.internalCandidateId) {
      const app = await prisma.jobApplication.findUnique({
        where: { id: talent.internalCandidateId },
        select: { applicantEmail: true, applicantName: true },
      });
      appEmail = app?.applicantEmail ?? null;
      appName = app?.applicantName ?? null;
    }

    return {
      email: accountEmail || appEmail || null,
      name: accountName || talent.displayName || appName || talent.profileCode,
      profileCode: talent.profileCode,
      roleTitle: talent.roleTitle,
    };
  } catch {
    return null;
  }
}

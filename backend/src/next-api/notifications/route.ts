import { NextResponse } from "../../shims/next-server";
import { getAdminSession, getClientSession, getEngineerSession } from "../../next-lib/auth";
import { prisma } from "../../next-lib/prisma";
import { findEngineerAccountById, isEngineerAccountUnlocked } from "../../next-lib/engineer-store";
import {
  listNotificationsForActor,
  markNotificationsReadForActor,
  type NotificationActor,
} from "../../next-lib/notifications";

type NotificationScope = "admin" | "client" | "engineer";

async function resolveActorForScope(
  scope: NotificationScope | null,
): Promise<NotificationActor | null> {
  if (scope === "admin") {
    const session = await getAdminSession();
    if (!session) return null;
    const admin = await prisma.adminUser.findUnique({
      where: { id: session.userId },
      select: { id: true, isActive: true },
    });
    return admin?.isActive ? { role: "ADMIN" } : null;
  }

  if (scope === "client") {
    const session = await getClientSession();
    if (!session) return null;
    const client = await prisma.clientUser.findUnique({
      where: { id: session.clientId },
      select: { id: true },
    });
    return client ? { role: "CLIENT", clientId: client.id } : null;
  }

  if (scope === "engineer") {
    const session = await getEngineerSession();
    if (!session) return null;
    const engineer = await findEngineerAccountById(session.engineerId);
    if (!engineer || !(await isEngineerAccountUnlocked(engineer))) return null;
    return { role: "ENGINEER", talentId: engineer.talentId };
  }

  return null;
}

function parseScope(raw: string | null): NotificationScope | null {
  if (raw === "admin" || raw === "client" || raw === "engineer") {
    return raw;
  }
  return null;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const scope = parseScope(searchParams.get("scope"));
    if (!scope) {
      return NextResponse.json(
        { error: "Valid scope query parameter (admin | client | engineer) is required." },
        { status: 400 },
      );
    }

    const limitParam = Number(searchParams.get("limit") || "40");
    if (scope === "admin") {
      const session = await getAdminSession();
      if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const [admin, result] = await Promise.all([
        prisma.adminUser.findUnique({ where: { id: session.userId }, select: { id: true, isActive: true } }),
        listNotificationsForActor({ role: "ADMIN" }, limitParam),
      ]);
      if (!admin?.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      return NextResponse.json(result);
    }

    if (scope === "client") {
      const session = await getClientSession();
      if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      const [client, result] = await Promise.all([
        prisma.clientUser.findUnique({ where: { id: session.clientId }, select: { id: true } }),
        listNotificationsForActor({ role: "CLIENT", clientId: session.clientId }, limitParam),
      ]);
      if (!client) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      return NextResponse.json(result);
    }

    const actor = await resolveActorForScope(scope);
    if (!actor) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const result = await listNotificationsForActor(actor, limitParam);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to fetch notifications:", error);
    return NextResponse.json(
      { error: "Failed to load notifications" },
      { status: 500 },
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const body = (await req.json().catch(() => ({}))) as {
      scope?: string;
      notificationId?: string;
      markAllRead?: boolean;
    };
    const scope = parseScope(searchParams.get("scope") || body.scope || null);
    if (!scope) {
      return NextResponse.json(
        { error: "Valid scope (admin | client | engineer) is required." },
        { status: 400 },
      );
    }

    const actor = await resolveActorForScope(scope);
    if (!actor) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await markNotificationsReadForActor(actor, {
      notificationId: body.notificationId,
      markAllRead: Boolean(body.markAllRead),
    });

    const updated = await listNotificationsForActor(actor, 40);
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Failed to update notification read state:", error);
    return NextResponse.json(
      { error: "Failed to update notification state" },
      { status: 500 },
    );
  }
}

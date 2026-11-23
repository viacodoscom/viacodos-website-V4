import { NextRequest, NextResponse } from "../../../shims/next-server";
import { getEngineerSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import {
  createPortalNotifications,
  lookupAdminNotifyEmail,
  type CreatePortalNotificationInput,
} from "../../../next-lib/notifications";
import { prisma } from "../../../next-lib/prisma";
import {
  createEngineerTask,
  findEngineerAccountById,
  isEngineerAccountUnlocked,
  updateEngineerTask,
} from "../../../next-lib/engineer-store";

export async function POST(req: NextRequest) {
  const session = await getEngineerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const account = await findEngineerAccountById(session.engineerId);
  if (!(await isEngineerAccountUnlocked(account))) {
    return NextResponse.json(
      { error: "Portal locked until Admin acceptance and Employment Contract signature." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title || title.length > 200) {
      return NextResponse.json({ error: "Task title is required (max 200 chars)." }, { status: 400 });
    }
    const task = await createEngineerTask({
      talentId: session.talentId,
      pipelineRequestId: body.pipelineRequestId ? String(body.pipelineRequestId) : null,
      clientId: body.clientId ? String(body.clientId) : null,
      title,
      description: body.description ? String(body.description).trim() : null,
      priority: body.priority ? String(body.priority) : "MEDIUM",
      dueDate: body.dueDate ? String(body.dueDate) : null,
      assignedBy: `${session.profileCode} (Self)`,
    });
    return NextResponse.json({ task });
  } catch (err) {
    console.error("Create engineer task error:", err);
    return NextResponse.json({ error: "Failed to create task." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getEngineerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const account = await findEngineerAccountById(session.engineerId);
  if (!(await isEngineerAccountUnlocked(account))) {
    return NextResponse.json(
      { error: "Portal locked until Admin acceptance and Employment Contract signature." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const taskId = String(body.taskId || "").trim();
    if (!taskId) {
      return NextResponse.json({ error: "taskId is required." }, { status: 400 });
    }
    const updated = await updateEngineerTask(taskId, session.talentId, {
      status: body.status ? String(body.status) : undefined,
      progressNotes:
        body.progressNotes !== undefined
          ? String(body.progressNotes || "").trim() || null
          : undefined,
    });
    if (!updated) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }
    const statusLabel = updated.status;
    const notifications: CreatePortalNotificationInput[] = [
      {
        recipientRole: "ADMIN",
        recipientId: "ALL_ADMINS",
        category: "TASK",
        title: `Task Updated (${session.profileCode})`,
        message: `${session.profileCode} marked "${updated.title}" as ${statusLabel}.`,
        linkUrl: "/admin",
      },
    ];
    if (updated.clientId) {
      notifications.push({
        recipientRole: "CLIENT",
        recipientId: updated.clientId,
        category: "TASK",
        title: `Task Progress (${session.profileCode}): ${statusLabel}`,
        message: `${session.profileCode} updated "${updated.title}" to ${statusLabel}${updated.progressNotes ? ` — ${updated.progressNotes}` : ""}.`,
        linkUrl: "/portal",
      });
      try {
        const client = await prisma.clientUser.findUnique({
          where: { id: updated.clientId },
          select: { email: true, name: true },
        });
        if (client?.email) {
          await dispatchEmail({
            toEmail: client.email,
            ccEmail: await lookupAdminNotifyEmail(),
            subject: `Task Update [${session.profileCode}]: ${updated.title} -> ${statusLabel}`,
            bodyText: `Dear ${client.name},\n\nSpecialist ${session.profileCode} updated the assigned task "${updated.title}" to status: ${statusLabel}.${updated.progressNotes ? `\nProgress notes: ${updated.progressNotes}` : ""}\n\nView details inside your Client Portal (/portal).\n\nVia Codos Delivery Team`,
            relatedEntity: `EngineerTask:${updated.id}`,
          });
        }
      } catch (emailErr) {
        console.error("Task update email warning:", emailErr);
      }
    }
    await createPortalNotifications(notifications);
    return NextResponse.json({ task: updated });
  } catch (err) {
    console.error("Update engineer task error:", err);
    return NextResponse.json({ error: "Failed to update task." }, { status: 500 });
  }
}


import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications, lookupEngineerNotificationContact } from "../../../next-lib/notifications";
import {
  getMonthlyBillingPlanByPipelineId,
  isPlanCollaborationLocked,
  processAutoDueBillingPlans,
} from "../../../next-lib/payment-store";
import {
  createClientEngineerMessage,
  createEngineerTask,
  listEngineerTasks,
  listMessagesForPipeline,
} from "../../../next-lib/engineer-store";

export async function GET(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const pipelineRequestId = searchParams.get("pipelineRequestId");

  const pipes = await prisma.profileRequest.findMany({
    where: {
      clientId: session.clientId,
      stage: { notIn: ["REQUESTED", "REJECTED"] },
      ...(pipelineRequestId ? { id: pipelineRequestId } : {}),
    },
    select: { id: true, talentId: true },
  });

  const messagesByPipe: Record<string, Awaited<ReturnType<typeof listMessagesForPipeline>>> = {};
  const tasksByPipe: Record<string, Awaited<ReturnType<typeof listEngineerTasks>>> = {};

  await Promise.all(
    pipes.map(async (p) => {
      const [msgs, allTalentTasks] = await Promise.all([
        listMessagesForPipeline(p.id),
        listEngineerTasks(p.talentId),
      ]);
      messagesByPipe[p.id] = msgs;
      tasksByPipe[p.id] = allTalentTasks.filter(
        (t) => t.pipelineRequestId === p.id || t.clientId === session.clientId
      );
    })
  );

  return NextResponse.json({ messagesByPipe, tasksByPipe });
}

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const pipelineRequestId = String(body.pipelineRequestId || "").trim();
    const type = String(body.type || "").toUpperCase();

    const pipe = await prisma.profileRequest.findUnique({
      where: { id: pipelineRequestId },
      select: { id: true, clientId: true, talentId: true, stage: true },
    });
    if (!pipe || pipe.clientId !== session.clientId) {
      return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
    }
    if (pipe.stage !== "HIRED") {
      return NextResponse.json(
        {
          error:
            "Complete the full hiring pipeline (including Initial 20% Step 6 Payment) before assigning tasks or messaging the engineer directly. Meanwhile, you can communicate only with Via Codos Management.",
        },
        { status: 403 }
      );
    }

    await processAutoDueBillingPlans({ clientId: session.clientId });
    const activePlan = await getMonthlyBillingPlanByPipelineId(pipe.id);
    if (isPlanCollaborationLocked(activePlan)) {
      return NextResponse.json(
        {
          error:
            "Payment requested by Via Codos Admin is pending settlement. Complete the payment in your Payments tab to unlock task assignment and direct engineer communication. Until settled, you can communicate only with Via Codos Management.",
        },
        { status: 403 }
      );
    }

    if (type === "MESSAGE") {
      const messageBody = String(body.body || "").trim();
      const maxLen = messageBody.startsWith("VCE2EE1:") ? 16000 : 2000;
      if (!messageBody || messageBody.length > maxLen) {
        return NextResponse.json(
          { error: "Message must be between 1 and 2000 characters." },
          { status: 400 }
        );
      }
      const msg = await createClientEngineerMessage({
        pipelineRequestId: pipe.id,
        talentId: pipe.talentId,
        clientId: session.clientId,
        senderRole: "client",
        senderName: `${session.name} (${session.companyName})`,
        body: messageBody,
      });
      const engContact = await lookupEngineerNotificationContact(pipe.talentId);
      if (engContact?.email) {
        const preview = messageBody.startsWith("VCE2EE1:")
          ? "[Encrypted message — open your Engineer Portal (/engineer) to decrypt and reply]"
          : `"${messageBody.slice(0, 300)}"`;
        try {
          await dispatchEmail({
            toEmail: engContact.email,
            subject: `New Message from ${session.companyName} — Via Codos Portal`,
            bodyText: `Hello ${engContact.name},\n\n${session.name} (${session.companyName}) sent you a message in Collaboration:\n\n${preview}\n\nReply inside your Engineer Portal (/engineer).`,
            relatedEntity: `ClientEngineerMessage:${pipe.id}`,
          });
        } catch (emailErr) {
          console.error("Collaboration message email warning:", emailErr);
        }
      }
      await createPortalNotifications([
        {
          recipientRole: "ENGINEER",
          recipientId: pipe.talentId,
          category: "ENGAGEMENT",
          title: `New Message from ${session.companyName}`,
          message: messageBody.startsWith("VCE2EE1:")
            ? `Encrypted message received from ${session.companyName}. Open Tasks & Collaboration to decrypt.`
            : messageBody.slice(0, 160),
          linkUrl: "/engineer",
        },
      ]);
      return NextResponse.json({ message: msg });
    }

    if (type === "TASK") {
      const title = String(body.title || "").trim();
      if (!title || title.length > 200) {
        return NextResponse.json({ error: "Task title is required (max 200 chars)." }, { status: 400 });
      }
      const task = await createEngineerTask({
        talentId: pipe.talentId,
        pipelineRequestId: pipe.id,
        clientId: session.clientId,
        title,
        description: body.description ? String(body.description).trim() : null,
        priority: body.priority ? String(body.priority) : "MEDIUM",
        dueDate: body.dueDate ? String(body.dueDate) : null,
        assignedBy: session.companyName,
      });
      const engContact = await lookupEngineerNotificationContact(pipe.talentId);
      if (engContact?.email) {
        try {
          await dispatchEmail({
            toEmail: engContact.email,
            subject: `New Task Assigned [${task.priority}]: ${task.title}`,
            bodyText: `Hello ${engContact.name},\n\n${session.companyName} assigned a new task to you:\n\nTitle: ${task.title}\nPriority: ${task.priority}${task.dueDate ? `\nDue Date: ${task.dueDate}` : ""}${task.description ? `\nDetails: ${task.description}` : ""}\n\nOpen your Engineer Portal (/engineer) to manage status and progress.`,
            relatedEntity: `EngineerTask:${task.id}`,
          });
        } catch (emailErr) {
          console.error("Task assigned email warning:", emailErr);
        }
      }
      await createPortalNotifications([
        {
          recipientRole: "ENGINEER",
          recipientId: pipe.talentId,
          category: "TASK",
          title: `New Task Assigned (${task.priority}): ${task.title}`,
          message: `${session.companyName} assigned "${task.title}"${task.dueDate ? ` (due ${task.dueDate})` : ""}.`,
          linkUrl: "/engineer",
        },
        {
          recipientRole: "ADMIN",
          recipientId: "ALL_ADMINS",
          category: "TASK",
          title: `Client Assigned Task (${session.companyName})`,
          message: `Assigned "${task.title}" (${task.priority}) to ${engContact?.profileCode || pipe.talentId}.`,
          linkUrl: "/admin",
        },
      ]);
      return NextResponse.json({ task });
    }

    return NextResponse.json({ error: "Invalid collaboration action." }, { status: 400 });
  } catch (err) {
    console.error("Portal collaboration error:", err);
    return NextResponse.json({ error: "Failed to save collaboration action." }, { status: 500 });
  }
}


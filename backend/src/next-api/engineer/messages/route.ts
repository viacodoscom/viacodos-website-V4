import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getEngineerSession } from "../../../next-lib/auth";
import { dispatchEmail } from "../../../next-lib/email";
import { createPortalNotifications } from "../../../next-lib/notifications";
import {
  createClientEngineerMessage,
  findEngineerAccountById,
  isEngineerAccountUnlocked,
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
    const pipelineRequestId = String(body.pipelineRequestId || "").trim();
    const messageBody = String(body.body || "").trim();
    const maxLen = messageBody.startsWith("VCE2EE1:") ? 16000 : 2000;
    if (!pipelineRequestId || !messageBody || messageBody.length > maxLen) {
      return NextResponse.json(
        { error: "Valid engagement ID and message (1–2000 chars) are required." },
        { status: 400 }
      );
    }

    const pipe = await prisma.profileRequest.findUnique({
      where: { id: pipelineRequestId },
      select: {
        id: true,
        talentId: true,
        clientId: true,
        stage: true,
        client: { select: { email: true, name: true } },
      },
    });
    if (!pipe || pipe.talentId !== session.talentId || pipe.stage === "REJECTED") {
      return NextResponse.json({ error: "Engagement not found." }, { status: 404 });
    }

    const msg = await createClientEngineerMessage({
      pipelineRequestId: pipe.id,
      talentId: session.talentId,
      clientId: pipe.clientId,
      senderRole: "engineer",
      senderName: `Engineer (${session.profileCode})`,
      body: messageBody,
    });

    const isEncrypted = messageBody.startsWith("VCE2EE1:");
    const preview = isEncrypted
      ? "Encrypted collaboration message received. Open Client Portal to decrypt."
      : messageBody.slice(0, 180);

    try {
      await dispatchEmail({
        toEmail: pipe.client.email,
        subject: `New Message from Specialist ${session.profileCode} — Via Codos Portal`,
        bodyText: `Dear ${pipe.client.name},\n\nSpecialist ${session.profileCode} sent a message in your Team Collaboration thread:\n\n${isEncrypted ? "[Encrypted message — sign in to Client Portal (/portal) to decrypt]" : `"${messageBody}"`}\n\nOpen /portal to reply.`,
        relatedEntity: `ClientEngineerMessage:${pipe.id}`,
      });
    } catch (emailErr) {
      console.error("Engineer->Client message email warning:", emailErr);
    }

    await createPortalNotifications([
      {
        recipientRole: "CLIENT",
        recipientId: pipe.clientId,
        category: "ENGAGEMENT",
        title: `New Message from ${session.profileCode}`,
        message: preview,
        linkUrl: "/portal",
      },
    ]);

    return NextResponse.json({ message: msg });
  } catch (err) {
    console.error("Engineer send message error:", err);
    return NextResponse.json({ error: "Failed to send message." }, { status: 500 });
  }
}


import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getClientSession } from "../../../next-lib/auth";
import { ensurePipelineSignatureSuiteForRequest } from "../../../next-lib/legal-templates";

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pipelineRequestId } = await req.json();
  const pipe = await prisma.profileRequest.findUnique({
    where: { id: String(pipelineRequestId) },
    include: { client: true, talent: true, interviews: true, meetings: true },
  });
  if (!pipe || pipe.clientId !== session.clientId) {
    return NextResponse.json({ error: "Pipeline request not found." }, { status: 404 });
  }

  const meetingCompleted =
    pipe.meetings.some((m) => m.status === "COMPLETED") ||
    ["CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);
  const interviewCompleted =
    meetingCompleted ||
    pipe.interviews.some((i) => i.status === "COMPLETED") ||
    ["MEETING", "CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);
  if (!interviewCompleted) {
    return NextResponse.json(
      { error: "Steps are sequential: complete Step 3 (Live / AI Interview) first." },
      { status: 400 }
    );
  }
  if (!meetingCompleted) {
    return NextResponse.json(
      { error: "Steps are sequential: Management must complete Step 4 (3-Way Meeting) before generating the E-Sign agreements." },
      { status: 400 }
    );
  }

  const orderedRequests = await ensurePipelineSignatureSuiteForRequest(pipe, session.email);

  if (["APPROVED", "INTERVIEW", "MEETING"].includes(pipe.stage)) {
    await prisma.profileRequest.update({
      where: { id: pipe.id },
      data: { stage: "CONTRACT" },
    });
  }

  const nextUnsigned = orderedRequests.find((r) => r.status !== "SIGNED") || orderedRequests[0];

  return NextResponse.json({
    signatureRequest: nextUnsigned,
    signatureRequests: orderedRequests,
    signUrl: `/sign/${nextUnsigned.token}`,
  });
}

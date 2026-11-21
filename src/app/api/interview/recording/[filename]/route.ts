import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientSession } from "@/lib/auth";
import { getInterviewMetaById } from "@/lib/google-drive";
import { resolveUploadStorageDir } from "@/lib/security";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  const [adminSession, clientSession] = await Promise.all([
    getAdminSession(),
    getClientSession(),
  ]);
  if (!adminSession && !clientSession) {
    return NextResponse.json({ error: "Authorization required." }, { status: 401 });
  }

  const { filename } = await params;
  const safeName = path.basename(filename);
  const downloadMode = req.nextUrl.searchParams.get("download") === "1";

  const expectedUrl = `/api/interview/recording/${safeName}`;
  const sessionRow = await prisma.aiInterviewSession.findFirst({
    where: { recordingUrl: expectedUrl },
    select: { id: true, pipelineRequest: { select: { clientId: true } } },
  });

  if (!adminSession && clientSession) {
    if (!sessionRow || sessionRow.pipelineRequest.clientId !== clientSession.clientId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const meta = sessionRow ? await getInterviewMetaById(sessionRow.id) : null;
  const downloadFilename = (meta?.driveFileName || safeName).replace(/"/g, "");

  const absPath = path.join(resolveUploadStorageDir("interviews"), safeName);
  try {
    const buf = await fs.readFile(absPath);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "video/webm",
        "Content-Disposition": `${downloadMode ? "attachment" : "inline"}; filename="${downloadFilename}"`,
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "no-store, private",
      },
    });
  } catch {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }
}

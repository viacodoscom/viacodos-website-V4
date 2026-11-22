import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getAdminSession, getClientSession } from "@/lib/auth";
import { getSafeImageContentType, resolveUploadStorageDir } from "@/lib/security";
import { getPaymentTransactionByOrderRef } from "@/lib/payment-store";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ orderRef: string }> }
) {
  const [clientSession, adminSession] = await Promise.all([
    getClientSession(),
    getAdminSession(),
  ]);
  if (!clientSession && !adminSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { orderRef } = await params;
  const tx = await getPaymentTransactionByOrderRef(orderRef);
  if (!tx || !tx.bankSlipPath) {
    return NextResponse.json({ error: "Uploaded bank payslip not found." }, { status: 404 });
  }

  if (!adminSession && clientSession && tx.clientId !== clientSession.clientId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const uploadsRoot = path.resolve(resolveUploadStorageDir("uploads"));
  const resolvedPath = path.resolve(uploadsRoot, tx.bankSlipPath);
  if (!resolvedPath.startsWith(uploadsRoot + path.sep)) {
    return NextResponse.json({ error: "Invalid slip path." }, { status: 400 });
  }

  try {
    const buf = await fs.readFile(resolvedPath);
    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType =
      ext === ".pdf"
        ? "application/pdf"
        : getSafeImageContentType(resolvedPath) || "application/octet-stream";
    const safeDownloadName = (tx.bankSlipName || `Bank-Slip-${tx.orderRef}${ext}`).replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${safeDownloadName}"`,
      },
    });
  } catch {
    return NextResponse.json({ error: "Uploaded slip file could not be read." }, { status: 404 });
  }
}


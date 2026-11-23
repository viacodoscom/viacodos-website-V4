import path from "node:path";
import { NextRequest, NextResponse } from "../../../../../shims/next-server";
import { getAdminSession, getClientSession } from "../../../../../next-lib/auth";
import { getSafeImageContentType } from "../../../../../next-lib/security";
import { readFileBytes } from "../../../../../next-lib/storage";
import { getPaymentTransactionByOrderRef } from "../../../../../next-lib/payment-store";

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

  const safeSlipKey = path.posix.join("bank-slips", path.basename(tx.bankSlipPath));
  try {
    const buf = await readFileBytes("uploads", safeSlipKey);
    const ext = path.extname(safeSlipKey).toLowerCase();
    const contentType =
      ext === ".pdf"
        ? "application/pdf"
        : getSafeImageContentType(safeSlipKey) || "application/octet-stream";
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


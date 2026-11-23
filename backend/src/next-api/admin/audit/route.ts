import { NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../next-lib/auth";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, ["SUPER_ADMIN", "LEGAL_ADMIN"])) {
    return NextResponse.json({ error: "Insufficient role permissions for audit records." }, { status: 403 });
  }

  const [auditLogs, emails] = await Promise.all([
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.emailOutbox.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
  ]);

  return NextResponse.json({ auditLogs, emails });
}


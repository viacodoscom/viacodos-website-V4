import { NextResponse } from "../../../shims/next-server";
import { getClientSession } from "../../../next-lib/auth";
import { listSharedRecordingsForClient } from "../../../next-lib/recordings-store";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const recordings = await listSharedRecordingsForClient(session.clientId);
  return NextResponse.json({ recordings });
}

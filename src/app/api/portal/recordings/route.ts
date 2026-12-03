import { NextResponse } from "next/server";
import { getClientSession } from "@/lib/auth";
import { listSharedRecordingsForClient } from "@/lib/recordings-store";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const recordings = await listSharedRecordingsForClient(session.clientId);
  return NextResponse.json({ recordings });
}

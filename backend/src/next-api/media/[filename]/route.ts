import path from "node:path";
import { NextRequest, NextResponse } from "../../../shims/next-server";
import { getSafeImageContentType } from "../../../next-lib/security";
import { readFileBytes } from "../../../next-lib/storage";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ filename: string }> }
) {
  const { filename } = await params;
  const safeName = path.basename(filename);
  const contentType = getSafeImageContentType(safeName);
  if (!contentType || safeName !== filename) {
    return NextResponse.json({ error: "Invalid file." }, { status: 400 });
  }

  try {
    const buf = await readFileBytes("uploads", safeName);
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Media file not found." }, { status: 404 });
  }
}


import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../next-lib/auth";
import { recordAuditLog } from "../../../next-lib/audit";
import { validateAndScanUploadBuffer } from "../../../next-lib/security";
import { storeFileBytes } from "../../../next-lib/storage";

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminRole(session, ["SUPER_ADMIN", "CONTENT_EDITOR"])) {
    return NextResponse.json({ error: "Insufficient role permissions for uploads." }, { status: 403 });
  }

  try {
    const fd = await req.formData();
    const file = fd.get("file") as File | null;
    const altText = String(fd.get("altText") || "").trim();
    const folder = String(fd.get("folder") || "general").trim();

    if (!file || file.size === 0) {
      return NextResponse.json({ error: "File is required." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const scan = await validateAndScanUploadBuffer(file.name, file.type, buffer, "media");
    if (!scan.ok) {
      return NextResponse.json({ error: scan.error }, { status: 400 });
    }

    // Stored outside executable/public webroot (storage/uploads or cloud blob via STORAGE_PROVIDER)
    const filename = scan.safeFilename;
    await storeFileBytes("uploads", filename, buffer, scan.mimeType);

    const asset = await prisma.mediaAsset.create({
      data: {
        filename,
        originalName: file.name,
        mimeType: scan.mimeType,
        sizeBytes: buffer.length,
        url: `/api/media/${filename}`,
        altText: altText || file.name,
        folder,
        uploadedBy: session.email,
      },
    });

    await recordAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      actorRole: session.role,
      action: "UPLOAD_MEDIA",
      entityType: "MediaAsset",
      entityId: asset.id,
      entityLabel: asset.originalName,
      summary: `Uploaded media asset ${asset.originalName} (${asset.url})`,
    });

    return NextResponse.json({ asset });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "Failed to upload file." }, { status: 500 });
  }
}


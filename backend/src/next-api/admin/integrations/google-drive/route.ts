import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { getAdminSession, hasAdminRole } from "../../../../next-lib/auth";
import { recordAuditLog } from "../../../../next-lib/audit";
import {
  getEffectiveGoogleDriveConfig,
  saveGoogleDriveAdminConfig,
} from "../../../../next-lib/google-drive";

const DRIVE_ADMIN_ROLES = ["SUPER_ADMIN", "RECRUITER"];

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminRole(session, DRIVE_ADMIN_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const cfg = await getEffectiveGoogleDriveConfig();
  const hasOAuthClient = Boolean(
    (process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim() &&
      process.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?.trim()) ||
      (cfg.credentials?.oauthClientId?.trim() && cfg.credentials?.oauthClientSecret?.trim())
  );
  return NextResponse.json({
    folderId: cfg.folderId,
    folderUrl: cfg.folderUrl,
    hasCredentials: Boolean(cfg.credentials),
    hasOAuthClient,
    authMode: cfg.credentials?.authMode ?? "NONE",
    clientEmailHint: cfg.credentials?.clientEmail ?? null,
    source: cfg.source,
    updatedAt: cfg.updatedAt,
    updatedBy: cfg.updatedBy,
  });
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminRole(session, DRIVE_ADMIN_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const folderUrlOrId = String(body.folderUrlOrId || "").trim();
    const serviceAccountJson = body.serviceAccountJson
      ? String(body.serviceAccountJson)
      : undefined;
    const oauthClientId = body.oauthClientId ? String(body.oauthClientId) : undefined;
    const oauthClientSecret = body.oauthClientSecret
      ? String(body.oauthClientSecret)
      : undefined;
    const oauthRefreshToken = body.oauthRefreshToken
      ? String(body.oauthRefreshToken)
      : undefined;
    const clearCredentials = Boolean(body.clearCredentials);

    const saved = await saveGoogleDriveAdminConfig({
      folderUrlOrId,
      serviceAccountJson,
      oauthClientId,
      oauthClientSecret,
      oauthRefreshToken,
      clearCredentials,
      updatedBy: session.email,
    });

    await recordAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      actorRole: session.role,
      action: "UPDATE_GOOGLE_DRIVE_CONFIG",
      entityType: "GoogleDriveConfig",
      entityId: "default",
      entityLabel: saved.folderId || "Cleared Folder",
      summary: `Updated Google Drive recording folder (${saved.folderId || "unset"}). Credentials configured: ${saved.hasCredentials ? "YES" : "NO"}.`,
    });

    return NextResponse.json({ ok: true, config: saved });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to save Google Drive settings.",
      },
      { status: 400 }
    );
  }
}


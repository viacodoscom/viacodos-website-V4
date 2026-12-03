import crypto from "node:crypto";
import { NextRequest, NextResponse } from "../../../../../../shims/next-server";
import { getAdminSession, hasAdminRole } from "../../../../../../next-lib/auth";
import { recordAuditLog } from "../../../../../../next-lib/audit";
import {
  getEffectiveGoogleDriveConfig,
  saveGoogleDriveAdminConfig,
} from "../../../../../../next-lib/google-drive";

const DRIVE_ADMIN_ROLES = ["SUPER_ADMIN", "RECRUITER"];
const OAUTH_STATE_COOKIE = "vc_gdrive_oauth_state";
const DEFAULT_TARGET_FOLDER_ID = "1KSDPTaCRlOeZKSV6OnN8x12mSGRIuJMW";

function resolveFallbackOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  return req.nextUrl.origin;
}

function getOAuthStateSecret(): string {
  return process.env.AUTH_SECRET?.trim() || "via-codos-oauth-state-fallback";
}

function redirectWithStatus(origin: string, params: Record<string, string>, returnTab = "PIPELINE") {
  const url = new URL("/admin", origin);
  url.searchParams.set("tab", returnTab === "MEETING_RECORDINGS" ? "MEETING_RECORDINGS" : "PIPELINE");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }
  const res = NextResponse.redirect(url.toString());
  res.cookies.delete(OAUTH_STATE_COOKIE);
  return res;
}

export async function GET(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminRole(session, DRIVE_ADMIN_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const fallbackOrigin = resolveFallbackOrigin(req);
  const { searchParams } = new URL(req.url);
  const oauthError = searchParams.get("error");
  if (oauthError) {
    return redirectWithStatus(fallbackOrigin, {
      driveError: `Google Drive authorization cancelled or failed (${oauthError}).`,
    });
  }

  const code = searchParams.get("code")?.trim() || "";
  const stateParam = searchParams.get("state")?.trim() || "";
  const stateCookie = req.cookies.get(OAUTH_STATE_COOKIE)?.value || "";

  if (!code || !stateParam || !stateCookie || stateParam !== stateCookie) {
    return redirectWithStatus(fallbackOrigin, {
      driveError: "Invalid or expired Google OAuth state. Please try connecting again.",
    });
  }

  const dotIdx = stateParam.indexOf(".");
  if (dotIdx <= 0) {
    return redirectWithStatus(fallbackOrigin, {
      driveError: "Malformed Google OAuth state token.",
    });
  }

  const encoded = stateParam.slice(0, dotIdx);
  const sig = stateParam.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return redirectWithStatus(fallbackOrigin, {
      driveError: "Google OAuth signature check failed.",
    });
  }

  let parsedState: { userId?: string; redirectUri?: string; origin?: string; returnTab?: string; exp?: number };
  try {
    parsedState = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return redirectWithStatus(fallbackOrigin, {
      driveError: "Could not decode Google OAuth state.",
    });
  }

  const appOrigin = parsedState.origin || fallbackOrigin;
  const returnTab = parsedState.returnTab === "MEETING_RECORDINGS" ? "MEETING_RECORDINGS" : "PIPELINE";
  if (
    parsedState.userId !== session.userId ||
    !parsedState.exp ||
    Date.now() > parsedState.exp ||
    !parsedState.redirectUri
  ) {
    return redirectWithStatus(
      appOrigin,
      {
        driveError: "Google OAuth session expired. Please click Connect Google Drive again.",
      },
      returnTab
    );
  }

  const cfg = await getEffectiveGoogleDriveConfig();
  const clientId =
    process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim() ||
    cfg.credentials?.oauthClientId?.trim() ||
    "";
  const clientSecret =
    process.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?.trim() ||
    cfg.credentials?.oauthClientSecret?.trim() ||
    "";

  if (!clientId || !clientSecret) {
    return redirectWithStatus(appOrigin, {
      driveError: "Missing Google OAuth Client ID/Secret on server.",
    }, returnTab);
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: parsedState.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
  });

  const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!tokenRes.ok) {
    return redirectWithStatus(appOrigin, {
      driveError:
        tokenJson.error_description ||
        tokenJson.error ||
        `Google OAuth token exchange failed (${tokenRes.status}).`,
    }, returnTab);
  }

  const refreshToken =
    tokenJson.refresh_token || cfg.credentials?.oauthRefreshToken || "";
  if (!refreshToken) {
    return redirectWithStatus(appOrigin, {
      driveError:
        "Google did not return a refresh token. Revoke existing access in myaccount.google.com/permissions and reconnect.",
    }, returnTab);
  }

  const folderIdToKeep = cfg.folderId || DEFAULT_TARGET_FOLDER_ID;
  const saved = await saveGoogleDriveAdminConfig({
    folderUrlOrId: folderIdToKeep,
    oauthClientId: clientId,
    oauthClientSecret: clientSecret,
    oauthRefreshToken: refreshToken,
    updatedBy: session.email,
  });

  await recordAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
    action: "CONNECT_GOOGLE_DRIVE_OAUTH",
    entityType: "GoogleDriveConfig",
    entityId: "default",
    entityLabel: saved.folderId || folderIdToKeep,
    summary: `Connected Google Drive via OAuth 2.0 for recording uploads into folder ${saved.folderId || folderIdToKeep}.`,
  });

  return redirectWithStatus(appOrigin, {
    driveConnected: "1",
  }, returnTab);
}

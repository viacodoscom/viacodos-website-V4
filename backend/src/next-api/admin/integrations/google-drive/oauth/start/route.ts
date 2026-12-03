import crypto from "node:crypto";
import { NextRequest, NextResponse } from "../../../../../../shims/next-server";
import { getAdminSession, hasAdminRole } from "../../../../../../next-lib/auth";
import { getEffectiveGoogleDriveConfig } from "../../../../../../next-lib/google-drive";

const DRIVE_ADMIN_ROLES = ["SUPER_ADMIN", "RECRUITER"];
const OAUTH_STATE_COOKIE = "vc_gdrive_oauth_state";

function resolveRequestOrigin(req: NextRequest): string {
  const fwdHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (fwdHost) {
    return `${fwdProto}://${fwdHost}`;
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (siteUrl && /^https?:\/\//i.test(siteUrl) && !siteUrl.includes("your-domain")) {
    return siteUrl;
  }
  return req.nextUrl.origin;
}

function getOAuthStateSecret(): string {
  return process.env.AUTH_SECRET?.trim() || "via-codos-oauth-state-fallback";
}

export async function GET(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminRole(session, DRIVE_ADMIN_ROLES)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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

  const origin = resolveRequestOrigin(req);
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      `${origin}/admin?tab=PIPELINE&driveError=${encodeURIComponent(
        "GOOGLE_DRIVE_OAUTH_CLIENT_ID and GOOGLE_DRIVE_OAUTH_CLIENT_SECRET must be set first."
      )}`
    );
  }

  const returnTabRaw = req.nextUrl.searchParams.get("returnTab")?.toUpperCase() || "PIPELINE";
  const returnTab = returnTabRaw === "MEETING_RECORDINGS" ? "MEETING_RECORDINGS" : "PIPELINE";

  const redirectUri = `${origin}/api/admin/integrations/google-drive/oauth/callback`;
  const payloadObj = {
    nonce: crypto.randomBytes(16).toString("hex"),
    userId: session.userId,
    redirectUri,
    origin,
    returnTab,
    exp: Date.now() + 10 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getOAuthStateSecret())
    .update(encoded)
    .digest("base64url");
  const stateToken = `${encoded}.${sig}`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive"
  );
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("include_granted_scopes", "true");
  authUrl.searchParams.set("state", stateToken);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(OAUTH_STATE_COOKIE, stateToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 600,
  });
  return res;
}

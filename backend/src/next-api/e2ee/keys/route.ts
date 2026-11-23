import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, getClientSession, getEngineerSession } from "../../../next-lib/auth";
import { listAllE2eePublicKeys, upsertE2eePublicKey } from "../../../next-lib/e2ee-store";

async function resolveCallerIdentity(preferredRole?: string | null) {
  const [admin, client, engineer] = await Promise.all([
    getAdminSession(),
    getClientSession(),
    getEngineerSession(),
  ]);

  const pref = String(preferredRole || "").toLowerCase();
  const buildManager = () =>
    admin
      ? {
          role: "manager" as const,
          entityId: admin.userId,
          accountKey: `manager:${admin.userId}`,
          displayLabel: `${admin.name} (Manager)`,
        }
      : null;
  const buildClient = () =>
    client
      ? {
          role: "client" as const,
          entityId: client.clientId,
          accountKey: `client:${client.clientId}`,
          displayLabel: `${client.name} (${client.companyName})`,
        }
      : null;
  const buildEngineer = () =>
    engineer
      ? {
          role: "engineer" as const,
          entityId: engineer.talentId,
          accountKey: `engineer:${engineer.talentId}`,
          displayLabel: `${engineer.name} (${engineer.profileCode})`,
        }
      : null;

  if (pref === "manager") return buildManager();
  if (pref === "client") return buildClient();
  if (pref === "engineer") return buildEngineer();
  return buildManager() ?? buildClient() ?? buildEngineer();
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const caller = await resolveCallerIdentity(searchParams.get("role"));
  if (!caller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const allKeys = await listAllE2eePublicKeys();
  const adminKeys = allKeys.filter((k) => k.role === "manager");
  const selfKey = allKeys.find((k) => k.accountKey === caller.accountKey) ?? null;

  let peerKeys: typeof allKeys = [];
  if (caller.role === "manager") {
    peerKeys = allKeys.filter((k) => k.role === "client" || k.role === "engineer");
  } else if (caller.role === "client") {
    const pipes = await prisma.profileRequest.findMany({
      where: { clientId: caller.entityId, stage: { notIn: ["REJECTED"] } },
      select: { talentId: true },
    });
    const allowedTalents = new Set(pipes.map((p) => `engineer:${p.talentId}`));
    peerKeys = allKeys.filter((k) => allowedTalents.has(k.accountKey));
  } else {
    const pipes = await prisma.profileRequest.findMany({
      where: { talentId: caller.entityId, stage: { notIn: ["REJECTED"] } },
      select: { clientId: true },
    });
    const allowedClients = new Set(pipes.map((p) => `client:${p.clientId}`));
    peerKeys = allKeys.filter((k) => allowedClients.has(k.accountKey));
  }

  return NextResponse.json({
    selfAccountKey: caller.accountKey,
    selfKey,
    adminKeys,
    peerKeys,
  });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const caller = await resolveCallerIdentity(
    typeof body.role === "string" ? body.role : null
  );
  if (!caller) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const keyId = String(body.keyId || "").trim();
    const jwk = body.publicKeyJwk as Record<string, unknown> | undefined;

    if (
      !keyId ||
      keyId.length > 64 ||
      !jwk ||
      jwk.kty !== "EC" ||
      jwk.crv !== "P-256" ||
      typeof jwk.x !== "string" ||
      typeof jwk.y !== "string" ||
      "d" in jwk
    ) {
      return NextResponse.json(
        { error: "Valid ECDH P-256 public key JWK (without private coordinate) is required." },
        { status: 400 }
      );
    }

    const record = await upsertE2eePublicKey({
      accountKey: caller.accountKey,
      role: caller.role,
      entityId: caller.entityId,
      displayLabel: caller.displayLabel,
      keyId,
      publicKeyJwk: jwk,
    });

    return NextResponse.json({ selfAccountKey: caller.accountKey, key: record });
  } catch (err) {
    console.error("E2EE key registry error:", err);
    return NextResponse.json({ error: "Failed to register public key." }, { status: 500 });
  }
}

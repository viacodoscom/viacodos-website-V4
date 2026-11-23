export const E2EE_ENVELOPE_PREFIX = "VCE2EE1:";

export interface E2eeKeyPairRecord {
  keyId: string;
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
}

export interface E2eeRecipientPublicKey {
  keyId: string;
  publicKeyJwk: JsonWebKey;
}

export interface E2eeMessageEnvelope {
  v: 1;
  alg: "ECDH-P256-HKDF-AES256GCM";
  fromKeyId: string;
  fromPubJwk: JsonWebKey;
  iv: string;
  ct: string;
  wraps: Record<string, { iv: string; wk: string }>;
}

export interface DecryptedTextResult {
  isEncrypted: boolean;
  decrypted: boolean;
  text: string;
  senderKeyId?: string;
}

function getSubtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error("Web Crypto API (crypto.subtle) requires a secure HTTPS or localhost origin.");
  }
  return c.subtle;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function isE2eePayload(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(E2EE_ENVELOPE_PREFIX);
}

export function formatSafetyFingerprint(keyId: string): string {
  const clean = keyId.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 12);
  return clean.match(/.{1,4}/g)?.join("-") || "E2EE";
}

export async function computeKeyThumbprint(pubJwk: JsonWebKey): Promise<string> {
  const subtle = getSubtle();
  const canonical = JSON.stringify({
    crv: pubJwk.crv || "P-256",
    kty: pubJwk.kty || "EC",
    x: pubJwk.x || "",
    y: pubJwk.y || "",
  });
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function generateE2eeIdentityKeyPair(): Promise<E2eeKeyPairRecord> {
  const subtle = getSubtle();
  const kp = await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  );
  const publicKeyJwk = await subtle.exportKey("jwk", kp.publicKey);
  const privateKeyJwk = await subtle.exportKey("jwk", kp.privateKey);
  delete publicKeyJwk.key_ops;
  const keyId = await computeKeyThumbprint(publicKeyJwk);
  return { keyId, publicKeyJwk, privateKeyJwk };
}

export async function ensureBrowserE2eeIdentity(
  storageKey: string,
  storageKind: "local" | "session" = "local"
): Promise<E2eeKeyPairRecord> {
  if (typeof window !== "undefined") {
    try {
      const store = storageKind === "session" ? window.sessionStorage : window.localStorage;
      const raw = store.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as E2eeKeyPairRecord;
        if (parsed?.keyId && parsed?.publicKeyJwk?.x && parsed?.privateKeyJwk?.d) {
          return parsed;
        }
      }
      const fresh = await generateE2eeIdentityKeyPair();
      store.setItem(storageKey, JSON.stringify(fresh));
      return fresh;
    } catch {
      // Fallback to ephemeral in-memory identity
    }
  }
  return generateE2eeIdentityKeyPair();
}

export async function generateRoomMediaAesKey(): Promise<CryptoKey> {
  const subtle = getSubtle();
  return subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function derivePairwiseWrapKey(
  privateKeyJwk: JsonWebKey,
  peerPublicKeyJwk: JsonWebKey,
  contextSalt: string
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const [privKey, pubKey] = await Promise.all([
    subtle.importKey("jwk", privateKeyJwk, { name: "ECDH", namedCurve: "P-256" }, false, [
      "deriveBits",
    ]),
    subtle.importKey("jwk", peerPublicKeyJwk, { name: "ECDH", namedCurve: "P-256" }, false, []),
  ]);

  const sharedBits = await subtle.deriveBits(
    { name: "ECDH", public: pubKey },
    privKey,
    256
  );

  const hkdfBase = await subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode(contextSalt),
      info: new TextEncoder().encode("viacodos-e2ee-v1"),
    },
    hkdfBase,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function wrapAesKeyForPeer(
  aesKey: CryptoKey,
  senderPrivJwk: JsonWebKey,
  peerPubJwk: JsonWebKey,
  contextSalt: string
): Promise<{ iv: string; wk: string }> {
  const subtle = getSubtle();
  const wrapKey = await derivePairwiseWrapKey(senderPrivJwk, peerPubJwk, contextSalt);
  const rawKey = new Uint8Array(await subtle.exportKey("raw", aesKey));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(
    await subtle.encrypt({ name: "AES-GCM", iv }, wrapKey, rawKey)
  );
  return {
    iv: bytesToBase64Url(iv),
    wk: bytesToBase64Url(cipher),
  };
}

export async function unwrapAesKeyFromPeer(
  wrapped: { iv: string; wk: string },
  recipientPrivJwk: JsonWebKey,
  senderPubJwk: JsonWebKey,
  contextSalt: string
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const wrapKey = await derivePairwiseWrapKey(recipientPrivJwk, senderPubJwk, contextSalt);
  const rawKey = await subtle.decrypt(
    { name: "AES-GCM", iv: asArrayBuffer(base64UrlToBytes(wrapped.iv)) },
    wrapKey,
    asArrayBuffer(base64UrlToBytes(wrapped.wk))
  );
  return subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptCompactPayloadWithAesKey(
  plaintext: string,
  aesKey: CryptoKey
): Promise<string> {
  const subtle = getSubtle();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(
    await subtle.encrypt({ name: "AES-GCM", iv }, aesKey, new TextEncoder().encode(plaintext))
  );
  return `${E2EE_ENVELOPE_PREFIX}${bytesToBase64Url(iv)}:${bytesToBase64Url(cipher)}`;
}

export async function decryptCompactPayloadWithAesKey(
  payload: string,
  aesKey: CryptoKey
): Promise<string | null> {
  if (!isE2eePayload(payload)) return payload;
  const body = payload.slice(E2EE_ENVELOPE_PREFIX.length);
  const colonIdx = body.indexOf(":");
  if (colonIdx === -1) return null;
  const ivPart = body.slice(0, colonIdx);
  const ctPart = body.slice(colonIdx + 1);
  try {
    const subtle = getSubtle();
    const plain = await subtle.decrypt(
      { name: "AES-GCM", iv: asArrayBuffer(base64UrlToBytes(ivPart)) },
      aesKey,
      asArrayBuffer(base64UrlToBytes(ctPart))
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

export async function encryptTextMessageForRecipients(input: {
  plaintext: string;
  senderIdentity: E2eeKeyPairRecord;
  recipients: E2eeRecipientPublicKey[];
  contextSalt: string;
}): Promise<string> {
  const subtle = getSubtle();
  const msgKey = await generateRoomMediaAesKey();
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ctBytes = new Uint8Array(
    await subtle.encrypt(
      { name: "AES-GCM", iv },
      msgKey,
      new TextEncoder().encode(input.plaintext)
    )
  );

  const uniqueTargets = new Map<string, JsonWebKey>();
  uniqueTargets.set(input.senderIdentity.keyId, input.senderIdentity.publicKeyJwk);
  for (const r of input.recipients) {
    if (r.keyId && r.publicKeyJwk?.x && r.publicKeyJwk?.y) {
      uniqueTargets.set(r.keyId, r.publicKeyJwk);
    }
  }

  const wraps: Record<string, { iv: string; wk: string }> = {};
  await Promise.all(
    Array.from(uniqueTargets.entries()).map(async ([targetKeyId, targetPub]) => {
      wraps[targetKeyId] = await wrapAesKeyForPeer(
        msgKey,
        input.senderIdentity.privateKeyJwk,
        targetPub,
        input.contextSalt
      );
    })
  );

  const envelope: E2eeMessageEnvelope = {
    v: 1,
    alg: "ECDH-P256-HKDF-AES256GCM",
    fromKeyId: input.senderIdentity.keyId,
    fromPubJwk: input.senderIdentity.publicKeyJwk,
    iv: bytesToBase64Url(iv),
    ct: bytesToBase64Url(ctBytes),
    wraps,
  };

  return `${E2EE_ENVELOPE_PREFIX}${JSON.stringify(envelope)}`;
}

export async function decryptTextMessageForDevice(input: {
  body: string;
  deviceIdentity: E2eeKeyPairRecord | null;
  contextSalt: string;
}): Promise<DecryptedTextResult> {
  if (!isE2eePayload(input.body)) {
    return { isEncrypted: false, decrypted: true, text: input.body };
  }

  const rawJson = input.body.slice(E2EE_ENVELOPE_PREFIX.length);
  if (!rawJson.startsWith("{")) {
    return {
      isEncrypted: true,
      decrypted: false,
      text: "[Encrypted payload format unsupported in thread view]",
    };
  }

  try {
    const env = JSON.parse(rawJson) as E2eeMessageEnvelope;
    if (!input.deviceIdentity || !env?.wraps) {
      return {
        isEncrypted: true,
        decrypted: false,
        text: "[End-to-End Encrypted message — waiting for local E2EE device key]",
        senderKeyId: env?.fromKeyId,
      };
    }

    const myWrap = env.wraps[input.deviceIdentity.keyId];
    if (!myWrap || !env.fromPubJwk) {
      return {
        isEncrypted: true,
        decrypted: false,
        text: "[End-to-End Encrypted on another browser/device — open from the enrolled device or re-send]",
        senderKeyId: env.fromKeyId,
      };
    }

    const msgKey = await unwrapAesKeyFromPeer(
      myWrap,
      input.deviceIdentity.privateKeyJwk,
      env.fromPubJwk,
      input.contextSalt
    );
    const subtle = getSubtle();
    const plainBuf = await subtle.decrypt(
      { name: "AES-GCM", iv: asArrayBuffer(base64UrlToBytes(env.iv)) },
      msgKey,
      asArrayBuffer(base64UrlToBytes(env.ct))
    );

    return {
      isEncrypted: true,
      decrypted: true,
      text: new TextDecoder().decode(plainBuf),
      senderKeyId: env.fromKeyId,
    };
  } catch {
    return {
      isEncrypted: true,
      decrypted: false,
      text: "[Unable to verify/decrypt E2EE ciphertext]",
    };
  }
}


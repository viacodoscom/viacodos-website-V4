"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  decryptTextMessageForDevice,
  encryptTextMessageForRecipients,
  ensureBrowserE2eeIdentity,
  formatSafetyFingerprint,
  type DecryptedTextResult,
  type E2eeKeyPairRecord,
  type E2eeRecipientPublicKey,
} from "@/lib/e2ee-client";

interface ServerKeyRow {
  accountKey: string;
  role: string;
  entityId: string;
  displayLabel: string;
  keyId: string;
  publicKeyJwk: JsonWebKey;
}

export function useE2eePortalChannel(viewerRole: "manager" | "client" | "engineer") {
  const [identity, setIdentity] = useState<E2eeKeyPairRecord | null>(null);
  const [adminKeys, setAdminKeys] = useState<ServerKeyRow[]>([]);
  const [peerKeys, setPeerKeys] = useState<ServerKeyRow[]>([]);
  const publishedKeyIdRef = useRef<string>("");
  const lastKeysSigRef = useRef<string>("");

  const syncKeys = useCallback(async () => {
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const id = await ensureBrowserE2eeIdentity(`vc_e2ee_device_v1:${viewerRole}`, "local");
      setIdentity((prev) => (prev?.keyId === id.keyId ? prev : id));

      if (publishedKeyIdRef.current !== id.keyId) {
        const postRes = await fetch("/api/e2ee/keys", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: viewerRole,
            keyId: id.keyId,
            publicKeyJwk: id.publicKeyJwk,
          }),
        });
        if (postRes.ok) {
          publishedKeyIdRef.current = id.keyId;
        }
      }

      const res = await fetch(`/api/e2ee/keys?role=${encodeURIComponent(viewerRole)}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const nextAdmin = (data.adminKeys || []) as ServerKeyRow[];
      const nextPeer = (data.peerKeys || []) as ServerKeyRow[];
      const sig = JSON.stringify([
        nextAdmin.map((k) => `${k.accountKey}:${k.keyId}`),
        nextPeer.map((k) => `${k.accountKey}:${k.keyId}`),
      ]);
      if (sig !== lastKeysSigRef.current) {
        lastKeysSigRef.current = sig;
        setAdminKeys(nextAdmin);
        setPeerKeys(nextPeer);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [viewerRole]);

  useEffect(() => {
    let lastSyncAt = 0;
    const triggerSync = () => {
      const now = Date.now();
      if (now - lastSyncAt < 30000) return;
      lastSyncAt = now;
      void syncKeys();
    };
    triggerSync();
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      triggerSync();
    }, 60000);
    const onVis = () => {
      if (!document.hidden) triggerSync();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [syncKeys]);

  const getRecipientsForTarget = useCallback(
    (targetAccountKeyOrManager: string): E2eeRecipientPublicKey[] => {
      if (targetAccountKeyOrManager === "MANAGER") {
        return adminKeys.map((k) => ({ keyId: k.keyId, publicKeyJwk: k.publicKeyJwk }));
      }
      return peerKeys
        .filter((k) => k.accountKey === targetAccountKeyOrManager)
        .map((k) => ({ keyId: k.keyId, publicKeyJwk: k.publicKeyJwk }));
    },
    [adminKeys, peerKeys]
  );

  const encryptOutgoing = useCallback(
    async (
      plaintext: string,
      targetAccountKeyOrManager: string,
      contextSalt: string
    ): Promise<{ body: string; isEncrypted: boolean }> => {
      const recipients = getRecipientsForTarget(targetAccountKeyOrManager);
      if (!identity || recipients.length === 0) {
        return { body: plaintext, isEncrypted: false };
      }
      const cipher = await encryptTextMessageForRecipients({
        plaintext,
        senderIdentity: identity,
        recipients,
        contextSalt,
      });
      return { body: cipher, isEncrypted: true };
    },
    [getRecipientsForTarget, identity]
  );

  const decryptMessages = useCallback(
    async <T extends { id: string; body: string }>(
      items: T[],
      contextSalt: string
    ): Promise<Record<string, DecryptedTextResult>> => {
      const entries = await Promise.all(
        items.map(async (item) => {
          const res = await decryptTextMessageForDevice({
            body: item.body,
            deviceIdentity: identity,
            contextSalt,
          });
          return [item.id, res] as const;
        })
      );
      return Object.fromEntries(entries);
    },
    [identity]
  );

  return useMemo(
    () => ({
      identity,
      safetyCode: identity ? formatSafetyFingerprint(identity.keyId) : "...",
      adminKeys,
      peerKeys,
      getRecipientsForTarget,
      encryptOutgoing,
      decryptMessages,
    }),
    [
      adminKeys,
      decryptMessages,
      encryptOutgoing,
      getRecipientsForTarget,
      identity,
      peerKeys,
    ]
  );
}

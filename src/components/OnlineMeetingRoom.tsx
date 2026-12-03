"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Send,
  ShieldCheck,
  Users,
  Video,
  VideoOff,
  Volume2,
} from "lucide-react";
import {
  decryptCompactPayloadWithAesKey,
  decryptTextMessageForDevice,
  encryptCompactPayloadWithAesKey,
  encryptTextMessageForRecipients,
  ensureBrowserE2eeIdentity,
  generateRoomMediaAesKey,
  isE2eePayload,
  unwrapAesKeyFromPeer,
  wrapAesKeyForPeer,
  type E2eeKeyPairRecord,
} from "@/lib/e2ee-client";

interface PeerMedia {
  sessionKey: string;
  role: "manager" | "client" | "engineer";
  name: string;
  isVideoActive: boolean;
  isScreenSharing: boolean;
  frameDataUrl: string | null;
  screenDataUrl: string | null;
  e2eePublicKey?: JsonWebKey | null;
  e2eeKeyId?: string | null;
}

interface WrappedKeyEnvelope {
  fromSessionKey: string;
  fromKeyId: string;
  fromPubJwk: JsonWebKey;
  iv: string;
  wk: string;
}

interface RoomChatMessage {
  id: string;
  senderRole: string;
  senderName: string;
  body: string;
  createdAt: string;
  decryptedBody?: string;
  isEncrypted?: boolean;
}

function downsampleTo16k(input: Float32Array, inputSampleRate: number): Int16Array {
  const targetRate = 16000;
  if (inputSampleRate <= targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputSampleRate / targetRate;
  const newLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i += 1) {
      accum += input[i];
      count += 1;
    }
    const avg = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, avg));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWavDataUrl(samples: Float32Array, inputSampleRate: number): string {
  const pcm = downsampleTo16k(samples, inputSampleRate);
  const sampleRate = Math.min(16000, inputSampleRate);
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, pcm.length * 2, true);

  let offset = 44;
  for (let i = 0; i < pcm.length; i += 1) {
    view.setInt16(offset, pcm[i], true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function decodeBase64AudioDataUrl(dataUrl: string): ArrayBuffer | null {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return null;
  const binStr = atob(dataUrl.slice(commaIdx + 1));
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes.buffer;
}

export function OnlineMeetingRoom({
  roomCode,
  portalContext = "portal",
  roomTicket,
  initialRole,
  initialSelfName,
  initialTitle,
  initialMeta,
}: {
  roomCode: string;
  portalContext?: "management" | "portal" | "engineer";
  roomTicket?: string;
  initialRole?: "manager" | "client" | "engineer";
  initialSelfName?: string;
  initialTitle?: string;
  initialMeta?: {
    isThreeWay: boolean;
    meetingStatus: string;
    pipelineStage: string | null;
    profileCode: string | null;
  };
}) {
  const [title, setTitle] = useState(initialTitle || "Via Codos Online Meeting Room");
  const [selfInfo, setSelfInfo] = useState<{ role: string; name: string } | null>(
    initialRole ? { role: initialRole, name: initialSelfName || "Participant" } : null
  );
  const [meetingMeta, setMeetingMeta] = useState<{
    isThreeWay: boolean;
    meetingStatus: string;
    pipelineStage: string | null;
    profileCode: string | null;
  } | null>(initialMeta ?? null);
  const [completingMeeting, setCompletingMeeting] = useState(false);
  const [peers, setPeers] = useState<PeerMedia[]>([]);
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const [camEnabled, setCamEnabled] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [speakerBlocked, setSpeakerBlocked] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [pinnedSessionKey, setPinnedSessionKey] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const localCamRef = useRef<HTMLVideoElement>(null);
  const localScreenRef = useRef<HTMLVideoElement>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const camCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const audioPlayChainRef = useRef<Promise<void>>(Promise.resolve());
  const lastAudioIdRef = useRef<number>(0);
  const isLeavingRef = useRef<boolean>(false);
  const hadLiveSuccessRef = useRef<boolean>(false);
  const consecutive401Ref = useRef<number>(0);

  // End-to-End Encryption (ECDH P-256 + HKDF-SHA256 + AES-256-GCM) state
  const e2eeIdentityRef = useRef<E2eeKeyPairRecord | null>(null);
  const localMediaKeyRef = useRef<CryptoKey | null>(null);
  const cryptoReadyPromiseRef = useRef<Promise<{
    identity: E2eeKeyPairRecord | null;
    mediaKey: CryptoKey | null;
  }> | null>(null);
  const peerMediaKeysRef = useRef<
    Map<string, { keyId: string; envelopeSig: string; key: CryptoKey }>
  >(new Map());
  const wrappedTargetsSentRef = useRef<Map<string, string>>(new Map());
  const peersRef = useRef<PeerMedia[]>([]);
  const triggerPollRef = useRef<(() => void) | null>(null);
  const recordDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recordMicSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const meetingRecorderRef = useRef<MediaRecorder | null>(null);
  const meetingChunksRef = useRef<Blob[]>([]);
  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recordImgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [isRecordingMeeting, setIsRecordingMeeting] = useState(false);

  const ensureRoomCryptoReady = useCallback(async (): Promise<{
    identity: E2eeKeyPairRecord | null;
    mediaKey: CryptoKey | null;
  }> => {
    if (e2eeIdentityRef.current && localMediaKeyRef.current) {
      return {
        identity: e2eeIdentityRef.current,
        mediaKey: localMediaKeyRef.current,
      };
    }
    if (!cryptoReadyPromiseRef.current) {
      cryptoReadyPromiseRef.current = (async () => {
        try {
          if (!e2eeIdentityRef.current) {
            e2eeIdentityRef.current = await ensureBrowserE2eeIdentity(
              `vc_e2ee_room_v1:${roomCode}`,
              "session"
            );
          }
          if (!localMediaKeyRef.current) {
            localMediaKeyRef.current = await generateRoomMediaAesKey();
          }
          return {
            identity: e2eeIdentityRef.current,
            mediaKey: localMediaKeyRef.current,
          };
        } catch {
          cryptoReadyPromiseRef.current = null;
          return { identity: null, mediaKey: null };
        }
      })();
    }
    return cryptoReadyPromiseRef.current;
  }, [roomCode]);

  const liveApiBase =
    portalContext === "management"
      ? `/api/meeting/${roomCode}/live?context=management`
      : portalContext === "engineer"
        ? `/api/meeting/${roomCode}/live?context=engineer`
        : `/api/meeting/${roomCode}/live?context=portal`;

  const getLoginPathForRole = useCallback(() => {
    const effectiveRole = selfInfo?.role || initialRole;
    if (portalContext === "management" || effectiveRole === "manager") {
      return "/admin/login";
    }
    if (portalContext === "engineer" || effectiveRole === "engineer") {
      return "/engineer/login";
    }
    return "/portal/login";
  }, [initialRole, portalContext, selfInfo?.role]);

  const postRoom = useCallback(
    async (payload: Record<string, unknown>) => {
      try {
        return await fetch(liveApiBase, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(roomTicket ? { "x-vc-meeting-ticket": roomTicket } : {}),
          },
          body: JSON.stringify(payload),
        });
      } catch {
        return null;
      }
    },
    [liveApiBase, roomTicket]
  );

  const getPlaybackContext = useCallback(() => {
    if (typeof window === "undefined") return null;
    if (!playbackCtxRef.current || playbackCtxRef.current.state === "closed") {
      const Win = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctx = Win.AudioContext || Win.webkitAudioContext;
      if (Ctx) playbackCtxRef.current = new Ctx();
    }
    const ctx = playbackCtxRef.current;
    if (ctx && ctx.state === "suspended") {
      void ctx
        .resume()
        .then(() => setSpeakerBlocked(false))
        .catch(() => setSpeakerBlocked(true));
    }
    return ctx;
  }, []);

  const unlockSpeaker = useCallback(() => {
    const ctx = getPlaybackContext();
    if (ctx && ctx.state === "suspended") {
      void ctx
        .resume()
        .then(() => setSpeakerBlocked(false))
        .catch(() => setSpeakerBlocked(true));
    } else if (ctx) {
      setSpeakerBlocked(false);
    }
  }, [getPlaybackContext]);

  // Unlock browser AudioContext automatically on the user's first click/keypress in the room
  useEffect(() => {
    const onGesture = () => {
      if (playbackCtxRef.current?.state === "suspended" || !playbackCtxRef.current) {
        unlockSpeaker();
      }
    };
    window.addEventListener("pointerdown", onGesture, { passive: true });
    window.addEventListener("keydown", onGesture, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [unlockSpeaker]);

  const playAudioChunk = useCallback(
    (dataUrl: string) => {
      audioPlayChainRef.current = audioPlayChainRef.current
        .then(async () => {
          const ctx = getPlaybackContext();
          if (!ctx) return;
          if (ctx.state === "suspended") {
            try {
              await ctx.resume();
            } catch {
              setSpeakerBlocked(true);
              return;
            }
            if (ctx.state === "suspended") {
              setSpeakerBlocked(true);
              return;
            }
          }
          const ab = decodeBase64AudioDataUrl(dataUrl);
          if (!ab) return;
          const decoded = await ctx.decodeAudioData(ab.slice(0));
          const src = ctx.createBufferSource();
          src.buffer = decoded;
          src.connect(ctx.destination);
          if (recordDestRef.current) {
            try {
              src.connect(recordDestRef.current);
            } catch {
              // Ignore if audio dest from different context
            }
          }
          if (
            nextPlayTimeRef.current < ctx.currentTime ||
            nextPlayTimeRef.current - ctx.currentTime > 2.5
          ) {
            nextPlayTimeRef.current = ctx.currentTime + 0.04;
          }
          const startAt = nextPlayTimeRef.current;
          nextPlayTimeRef.current = startAt + decoded.duration;
          src.start(startAt);
          setSpeakerBlocked(false);
        })
        .catch(() => {
          // Keep audio playback chain alive
        });
    },
    [getPlaybackContext]
  );

  // Initialize room E2EE identity & media key on mount
  useEffect(() => {
    void ensureRoomCryptoReady().then(({ identity }) => {
      if (!identity) return;
      return postRoom({
        action: "E2EE_KEY_EXCHANGE",
        e2eePublicKey: identity.publicKeyJwk,
        e2eeKeyId: identity.keyId,
      });
    });
  }, [ensureRoomCryptoReady, postRoom]);

  // Poll peers, incoming E2EE keys, encrypted voice chunks, and encrypted text chat
  useEffect(() => {
    let cancelled = false;
    consecutive401Ref.current = 0;

    const poll = async () => {
      if (cancelled || isLeavingRef.current) return;
      try {
        const { identity, mediaKey } = await ensureRoomCryptoReady();
        const sep = liveApiBase.includes("?") ? "&" : "?";
        const res = await fetch(
          `${liveApiBase}${sep}sinceAudio=${lastAudioIdRef.current}`,
          {
            cache: "no-store",
            credentials: "include",
            headers: roomTicket ? { "x-vc-meeting-ticket": roomTicket } : undefined,
          }
        );
        if (cancelled || isLeavingRef.current) return;
        if (res.status === 401) {
          consecutive401Ref.current += 1;
          if (consecutive401Ref.current < 2) {
            return;
          }
          if (!initialRole || hadLiveSuccessRef.current) {
            window.location.assign(getLoginPathForRole());
            return;
          }
          setMediaNotice("Unable to establish live room session. Please refresh or sign in again.");
          return;
        }
        if (res.status === 403) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          setMediaNotice(errData.error || "Access restricted for this meeting room.");
          return;
        }
        if (!res.ok || cancelled) return;
        consecutive401Ref.current = 0;
        hadLiveSuccessRef.current = true;
        const data = await res.json();
        if (cancelled || isLeavingRef.current) return;

        if (data.title) {
          setTitle((prev) => (prev === data.title ? prev : data.title));
        }
        if (data.self) {
          setSelfInfo((prev) =>
            prev?.role === data.self.role && prev?.name === data.self.name ? prev : data.self
          );
        }
        if (data.meetingMeta) {
          setMeetingMeta((prev) =>
            prev?.isThreeWay === data.meetingMeta.isThreeWay &&
            prev?.meetingStatus === data.meetingMeta.meetingStatus &&
            prev?.pipelineStage === data.meetingMeta.pipelineStage &&
            prev?.profileCode === data.meetingMeta.profileCode
              ? prev
              : data.meetingMeta
          );
        }

        // 1. Unwrap any incoming peer media keys using our ECDH private key
        if (identity && Array.isArray(data.wrappedKeys)) {
          for (const wk of data.wrappedKeys as WrappedKeyEnvelope[]) {
            const envelopeSig = `${wk.fromKeyId}:${wk.iv}:${wk.wk}`;
            const cached = peerMediaKeysRef.current.get(wk.fromSessionKey);
            if (!cached || cached.envelopeSig !== envelopeSig) {
              try {
                const unwrapped = await unwrapAesKeyFromPeer(
                  { iv: wk.iv, wk: wk.wk },
                  identity.privateKeyJwk,
                  wk.fromPubJwk,
                  `room:${roomCode}`
                );
                peerMediaKeysRef.current.set(wk.fromSessionKey, {
                  keyId: wk.fromKeyId,
                  envelopeSig,
                  key: unwrapped,
                });
              } catch {
                // Wait for refreshed key
              }
            }
          }
        }

        const rawPeers = (data.peers || []) as PeerMedia[];
        peersRef.current = rawPeers;

        // 2. Wrap our local AES-256-GCM media key for any newly connected/updated peers (and self-heal own key registration)
        if (identity && mediaKey) {
          const wrappedToSend: Array<{ targetSessionKey: string; iv: string; wk: string }> = [];
          const wrappedAckPairs: Array<{ sessionKey: string; keyId: string }> = [];
          for (const p of rawPeers) {
            if (p.e2eePublicKey && p.e2eeKeyId) {
              const alreadySent = wrappedTargetsSentRef.current.get(p.sessionKey);
              if (alreadySent !== p.e2eeKeyId) {
                try {
                  const env = await wrapAesKeyForPeer(
                    mediaKey,
                    identity.privateKeyJwk,
                    p.e2eePublicKey,
                    `room:${roomCode}`
                  );
                  wrappedToSend.push({ targetSessionKey: p.sessionKey, ...env });
                  wrappedAckPairs.push({ sessionKey: p.sessionKey, keyId: p.e2eeKeyId });
                } catch {
                  // Retry next poll
                }
              }
            }
          }
          if (
            wrappedToSend.length > 0 ||
            data.self?.hasE2eeKey === false ||
            data.self?.e2eeKeyId !== identity.keyId
          ) {
            const keyRes = await postRoom({
              action: "E2EE_KEY_EXCHANGE",
              e2eePublicKey: identity.publicKeyJwk,
              e2eeKeyId: identity.keyId,
              ...(wrappedToSend.length > 0 ? { wrappedKeys: wrappedToSend } : {}),
            });
            if (keyRes?.ok) {
              for (const ack of wrappedAckPairs) {
                wrappedTargetsSentRef.current.set(ack.sessionKey, ack.keyId);
              }
            }
          }
        }

        // 3. Decrypt incoming peer camera & screen share frames locally in browser
        const decryptedPeers = await Promise.all(
          rawPeers.map(async (p) => {
            const peerKeyEntry = peerMediaKeysRef.current.get(p.sessionKey);
            const next = {
              ...p,
              name: String(p.name || "")
                .replace(/\s*[\[(]?\s*super[\s_-]*admin\s*[\])]?/gi, "")
                .replace(/\s{2,}/g, " ")
                .trim(),
            };
            if (p.frameDataUrl && isE2eePayload(p.frameDataUrl)) {
              next.frameDataUrl = peerKeyEntry
                ? await decryptCompactPayloadWithAesKey(p.frameDataUrl, peerKeyEntry.key)
                : null;
            }
            if (p.screenDataUrl && isE2eePayload(p.screenDataUrl)) {
              next.screenDataUrl = peerKeyEntry
                ? await decryptCompactPayloadWithAesKey(p.screenDataUrl, peerKeyEntry.key)
                : null;
            }
            return next;
          })
        );
        if (!cancelled) {
          setPeers(decryptedPeers);
        }

        // 4. Decrypt incoming E2EE chat messages locally
        const rawChat = (data.chatMessages || []) as RoomChatMessage[];
        const decryptedChat = await Promise.all(
          rawChat.map(async (m) => {
            if (!isE2eePayload(m.body)) {
              return { ...m, decryptedBody: m.body, isEncrypted: false };
            }
            const resMsg = await decryptTextMessageForDevice({
              body: m.body,
              deviceIdentity: identity,
              contextSalt: `room-chat:${roomCode}`,
            });
            return {
              ...m,
              decryptedBody: resMsg.text,
              isEncrypted: resMsg.isEncrypted,
            };
          })
        );
        if (!cancelled) {
          setChatMessages(decryptedChat);
        }

        // 5. Decrypt incoming E2EE audio chunks locally before playback
        if (Array.isArray(data.audioChunks)) {
          for (const chunk of data.audioChunks as Array<{
            id: number;
            fromSessionKey: string;
            dataUrl: string;
          }>) {
            if (chunk.id > lastAudioIdRef.current) {
              lastAudioIdRef.current = chunk.id;
              let audioPlain = chunk.dataUrl;
              if (isE2eePayload(audioPlain)) {
                const peerKeyEntry = peerMediaKeysRef.current.get(chunk.fromSessionKey);
                if (!peerKeyEntry) continue;
                const decoded = await decryptCompactPayloadWithAesKey(
                  audioPlain,
                  peerKeyEntry.key
                );
                if (!decoded) continue;
                audioPlain = decoded;
              }
              playAudioChunk(audioPlain);
            }
          }
        }
      } catch {
        // Retry next interval
      }
    };

    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    const scheduleNext = () => {
      if (cancelled || isLeavingRef.current) return;
      timer = setTimeout(() => void runPoll(), 450);
    };
    const runPoll = async () => {
      if (cancelled || isLeavingRef.current || inFlight) return;
      inFlight = true;
      try {
        await poll();
      } finally {
        inFlight = false;
        scheduleNext();
      }
    };
    triggerPollRef.current = () => {
      if (timer) clearTimeout(timer);
      void runPoll();
    };

    void runPoll();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        if (timer) clearTimeout(timer);
        void runPoll();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      triggerPollRef.current = null;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [
    ensureRoomCryptoReady,
    getLoginPathForRole,
    initialRole,
    liveApiBase,
    playAudioChunk,
    postRoom,
    roomCode,
    roomTicket,
  ]);

  // Capture, encrypt locally with AES-256-GCM, & sync camera / screen frames without overlapping requests
  useEffect(() => {
    if (!camEnabled && !screenEnabled) return;
    let cancelled = false;
    let inFlight = false;
    const syncFrames = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const { identity, mediaKey } = await ensureRoomCryptoReady();
        let frameDataUrl: string | null = null;
        let screenDataUrl: string | null = null;

        if (camEnabled && localCamRef.current && localCamRef.current.readyState >= 2) {
          if (!camCanvasRef.current) {
            camCanvasRef.current = document.createElement("canvas");
            camCanvasRef.current.width = 480;
            camCanvasRef.current.height = 270;
          }
          const ctx = camCanvasRef.current.getContext("2d");
          if (ctx) {
            ctx.drawImage(localCamRef.current, 0, 0, 480, 270);
            const rawFrame = camCanvasRef.current.toDataURL("image/webp", 0.5);
            frameDataUrl = mediaKey
              ? await encryptCompactPayloadWithAesKey(rawFrame, mediaKey)
              : rawFrame;
          }
        }

        if (screenEnabled && localScreenRef.current && localScreenRef.current.readyState >= 2) {
          if (!screenCanvasRef.current) {
            screenCanvasRef.current = document.createElement("canvas");
            screenCanvasRef.current.width = 640;
            screenCanvasRef.current.height = 360;
          }
          const ctx = screenCanvasRef.current.getContext("2d");
          if (ctx) {
            ctx.drawImage(localScreenRef.current, 0, 0, 640, 360);
            const rawScreen = screenCanvasRef.current.toDataURL("image/webp", 0.52);
            screenDataUrl = mediaKey
              ? await encryptCompactPayloadWithAesKey(rawScreen, mediaKey)
              : rawScreen;
          }
        }

        if (cancelled) return;
        await postRoom({
          action: "SYNC_MEDIA",
          isVideoActive: camEnabled,
          isScreenSharing: screenEnabled,
          ...(identity
            ? { e2eePublicKey: identity.publicKeyJwk, e2eeKeyId: identity.keyId }
            : {}),
          ...(frameDataUrl ? { frameDataUrl } : {}),
          ...(screenDataUrl ? { screenDataUrl } : {}),
        });
      } finally {
        inFlight = false;
      }
    };

    const initialTimer = setTimeout(() => void syncFrames(), 200);
    const timer = setInterval(() => void syncFrames(), 650);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(timer);
    };
  }, [camEnabled, ensureRoomCryptoReady, postRoom, screenEnabled]);

  // Host (Client or Manager): record meeting stage video & mixed audio so recordings save reliably & sync to Drive
  useEffect(() => {
    const canHostRecord =
      portalContext !== "engineer" &&
      initialRole !== "engineer" &&
      selfInfo?.role !== "engineer";
    if (!canHostRecord || meetingMeta?.meetingStatus === "COMPLETED") return;
    if (!camEnabled && !screenEnabled && !micEnabled && peers.length === 0) return;

    if (!recordCanvasRef.current) {
      recordCanvasRef.current = document.createElement("canvas");
      recordCanvasRef.current.width = 640;
      recordCanvasRef.current.height = 360;
    }

    const canvas = recordCanvasRef.current;
    const ctx2d = canvas.getContext("2d");
    const drawCompositeFrame = () => {
      if (!ctx2d) return;
      ctx2d.fillStyle = "#0A192F";
      ctx2d.fillRect(0, 0, canvas.width, canvas.height);

      const activeScreenPeer = peersRef.current.find((p) => p.isScreenSharing && p.screenDataUrl);
      const activeCamPeer = peersRef.current.find((p) => p.isVideoActive && p.frameDataUrl);

      if (screenEnabled && localScreenRef.current && localScreenRef.current.readyState >= 2) {
        ctx2d.drawImage(localScreenRef.current, 0, 0, canvas.width, canvas.height);
      } else if (activeScreenPeer?.screenDataUrl) {
        let img = recordImgCacheRef.current.get(`scr:${activeScreenPeer.sessionKey}`);
        if (!img) {
          img = new Image();
          recordImgCacheRef.current.set(`scr:${activeScreenPeer.sessionKey}`, img);
        }
        if (img.src !== activeScreenPeer.screenDataUrl) img.src = activeScreenPeer.screenDataUrl;
        if (img.complete && img.naturalWidth > 0) {
          ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
      } else if (activeCamPeer?.frameDataUrl) {
        let img = recordImgCacheRef.current.get(`cam:${activeCamPeer.sessionKey}`);
        if (!img) {
          img = new Image();
          recordImgCacheRef.current.set(`cam:${activeCamPeer.sessionKey}`, img);
        }
        if (img.src !== activeCamPeer.frameDataUrl) img.src = activeCamPeer.frameDataUrl;
        if (img.complete && img.naturalWidth > 0) {
          ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
      } else if (camEnabled && localCamRef.current && localCamRef.current.readyState >= 2) {
        ctx2d.drawImage(localCamRef.current, 0, 0, canvas.width, canvas.height);
      } else {
        ctx2d.fillStyle = "#E2E8F0";
        ctx2d.font = "bold 16px sans-serif";
        ctx2d.fillText(`Via Codos Live Meeting (${roomCode})`, 24, 170);
        ctx2d.font = "12px sans-serif";
        ctx2d.fillStyle = "#94A3B8";
        ctx2d.fillText(`${peersRef.current.length + 1} participant(s) connected`, 24, 196);
      }

      if (camEnabled && localCamRef.current && localCamRef.current.readyState >= 2 && (activeCamPeer || activeScreenPeer || screenEnabled)) {
        ctx2d.drawImage(localCamRef.current, canvas.width - 156, canvas.height - 94, 144, 82);
      }
    };

    const drawTimer = setInterval(drawCompositeFrame, 200);

    if (!meetingRecorderRef.current && typeof MediaRecorder !== "undefined") {
      try {
        drawCompositeFrame();
        const canvasStream = canvas.captureStream(5);
        const audioCtx = getPlaybackContext();
        const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
        if (audioCtx) {
          if (!recordDestRef.current) {
            recordDestRef.current = audioCtx.createMediaStreamDestination();
          }
          if (micStreamRef.current && !recordMicSourceRef.current) {
            const micTrack = micStreamRef.current.getAudioTracks()[0];
            if (micTrack) {
              const src = audioCtx.createMediaStreamSource(new MediaStream([micTrack]));
              src.connect(recordDestRef.current);
              recordMicSourceRef.current = src;
            }
          }
          combinedTracks.push(...recordDestRef.current.stream.getAudioTracks());
        }
        const compositeStream = new MediaStream(combinedTracks);
        let rec: MediaRecorder;
        try {
          rec = new MediaRecorder(compositeStream, {
            videoBitsPerSecond: 240_000,
            audioBitsPerSecond: 48_000,
          });
        } catch {
          rec = new MediaRecorder(compositeStream);
        }
        meetingChunksRef.current = [];
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) meetingChunksRef.current.push(ev.data);
        };
        rec.start(1000);
        meetingRecorderRef.current = rec;
        setIsRecordingMeeting(true);
      } catch {
        // Browser does not support canvas MediaRecorder
      }
    } else if (micStreamRef.current && !recordMicSourceRef.current && recordDestRef.current) {
      const audioCtx = getPlaybackContext();
      const micTrack = micStreamRef.current.getAudioTracks()[0];
      if (audioCtx && micTrack) {
        try {
          const src = audioCtx.createMediaStreamSource(new MediaStream([micTrack]));
          src.connect(recordDestRef.current);
          recordMicSourceRef.current = src;
        } catch {
          // Ignore mic re-attach failure
        }
      }
    }

    return () => clearInterval(drawTimer);
  }, [
    camEnabled,
    getPlaybackContext,
    initialRole,
    meetingMeta?.meetingStatus,
    micEnabled,
    peers.length,
    portalContext,
    roomCode,
    screenEnabled,
    selfInfo?.role,
  ]);

  // Capture & transmit 16 kHz PCM/WAV voice chunks when microphone is active
  useEffect(() => {
    if (!micEnabled) {
      setMicLevel(0);
      return;
    }
    const track = micStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    const ctx = getPlaybackContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    let cancelled = false;
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    const collected: Float32Array[] = [];
    let collectedSamples = 0;
    const targetSamples = Math.floor(ctx.sampleRate * 0.4);

    processor.onaudioprocess = (ev) => {
      if (cancelled) return;
      const ch = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < ch.length; i += 1) sum += ch[i] * ch[i];
      setMicLevel(Math.min(100, Math.round(Math.sqrt(sum / ch.length) * 420)));

      collected.push(new Float32Array(ch));
      collectedSamples += ch.length;
      if (collectedSamples >= targetSamples) {
        const merged = new Float32Array(collectedSamples);
        let off = 0;
        for (const buf of collected) {
          merged.set(buf, off);
          off += buf.length;
        }
        collected.length = 0;
        collectedSamples = 0;
        const wav = encodeWavDataUrl(merged, ctx.sampleRate);
        void ensureRoomCryptoReady().then(async ({ mediaKey }) => {
          const payloadAudio = mediaKey
            ? await encryptCompactPayloadWithAesKey(wav, mediaKey)
            : wav;
          await postRoom({ action: "AUDIO_CHUNK", audioDataUrl: payloadAudio });
        });
      }
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);

    return () => {
      cancelled = true;
      setMicLevel(0);
      try {
        processor.disconnect();
        source.disconnect();
        silentGain.disconnect();
      } catch {
        // Ignore
      }
    };
  }, [ensureRoomCryptoReady, getPlaybackContext, micEnabled, postRoom]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      try {
        void playbackCtxRef.current?.close();
      } catch {
        // Ignore
      }
    };
  }, []);

  const toggleCamera = async () => {
    unlockSpeaker();
    if (camEnabled) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      if (localCamRef.current) localCamRef.current.srcObject = null;
      setCamEnabled(false);
      await postRoom({ action: "SYNC_MEDIA", isVideoActive: false });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      camStreamRef.current = stream;
      if (localCamRef.current) {
        localCamRef.current.srcObject = stream;
        void localCamRef.current.play().catch(() => {});
      }
      setMediaNotice(null);
      setCamEnabled(true);
    } catch {
      setMediaNotice("Camera permission unavailable or already busy in another tab.");
    }
  };

  const toggleMic = async () => {
    unlockSpeaker();
    if (micEnabled) {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      setMicEnabled(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      micStreamRef.current = stream;
      setMediaNotice(null);
      setMicEnabled(true);
    } catch {
      setMediaNotice("Microphone permission unavailable. Allow mic access in browser settings.");
    }
  };

  const toggleScreenShare = async () => {
    unlockSpeaker();
    if (screenEnabled) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      if (localScreenRef.current) localScreenRef.current.srcObject = null;
      setScreenEnabled(false);
      await postRoom({ action: "SYNC_MEDIA", isScreenSharing: false });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          screenStreamRef.current = null;
          setScreenEnabled(false);
          void postRoom({ action: "SYNC_MEDIA", isScreenSharing: false });
        };
      }
      if (localScreenRef.current) {
        localScreenRef.current.srcObject = stream;
        void localScreenRef.current.play().catch(() => {});
      }
      setScreenEnabled(true);
    } catch {
      setMediaNotice("Screen sharing cancelled or unavailable.");
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setSendingChat(true);
    try {
      const { identity } = await ensureRoomCryptoReady();
      const peerRecipients = peersRef.current
        .filter((p) => p.e2eeKeyId && p.e2eePublicKey)
        .map((p) => ({
          keyId: p.e2eeKeyId!,
          publicKeyJwk: p.e2eePublicKey!,
        }));
      const outgoingBody = identity
        ? await encryptTextMessageForRecipients({
            plaintext: text,
            senderIdentity: identity,
            recipients: peerRecipients,
            contextSalt: `room-chat:${roomCode}`,
          })
        : text;
      const res = await postRoom({ action: "SEND_CHAT", body: outgoingBody });
      if (res?.ok) {
        const resData = await res.json().catch(() => ({}));
        if (resData?.message?.id) {
          setChatMessages((prev) => [
            ...prev.filter((m) => m.id !== resData.message.id),
            {
              ...resData.message,
              decryptedBody: text,
              isEncrypted: Boolean(identity),
            },
          ]);
        }
        setChatInput("");
        triggerPollRef.current?.();
      }
    } finally {
      setSendingChat(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setFullscreen(false);
        return;
      }
      if (stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
        setFullscreen(true);
        return;
      }
    } catch {
      // Fallback
    }
    setFullscreen((prev) => !prev);
  };

  const uploadMeetingRecordingBlob = async (blob: Blob): Promise<{
    ok?: boolean;
    driveFileUrl?: string | null;
    driveUploadStatus?: string;
    driveUploadError?: string | null;
  } | null> => {
    const recEndpoint =
      portalContext === "management"
        ? `/api/meeting/${roomCode}/recording?context=management`
        : `/api/meeting/${roomCode}/recording?context=portal`;
    const chunkSize = 1_800_000;
    const totalChunks = Math.max(1, Math.ceil(blob.size / chunkSize));
    const uploadId = `mtg_${roomCode}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let lastJson: any = null;
    for (let i = 0; i < totalChunks; i += 1) {
      const slice = blob.slice(i * chunkSize, (i + 1) * chunkSize);
      const fd = new FormData();
      fd.append("uploadId", uploadId);
      fd.append("chunkIndex", String(i));
      fd.append("totalChunks", String(totalChunks));
      fd.append("recording", slice, `meeting-${roomCode}.webm`);
      const upRes = await fetch(recEndpoint, {
        method: "POST",
        credentials: "include",
        headers: roomTicket ? { "x-vc-meeting-ticket": roomTicket } : undefined,
        body: fd,
      });
      if (!upRes.ok) return null;
      lastJson = await upRes.json().catch(() => null);
    }
    return lastJson;
  };

  const stopAndUploadRecordingIfActive = async () => {
    if (!meetingRecorderRef.current || meetingRecorderRef.current.state === "inactive") {
      return null;
    }
    const rec = meetingRecorderRef.current;
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(() => resolve(), 2500);
      rec.onstop = () => {
        clearTimeout(timeout);
        resolve();
      };
      try {
        rec.stop();
      } catch {
        clearTimeout(timeout);
        resolve();
      }
    });
    setIsRecordingMeeting(false);
    if (meetingChunksRef.current.length > 0) {
      const videoBlob = new Blob(meetingChunksRef.current, { type: "video/webm" });
      meetingChunksRef.current = [];
      if (videoBlob.size > 0) {
        return uploadMeetingRecordingBlob(videoBlob).catch(() => null);
      }
    }
    return null;
  };

  const handleCompleteMeeting = async () => {
    if (portalContext === "engineer" || selfInfo?.role === "engineer") return;
    setCompletingMeeting(true);
    try {
      const recUpload = await stopAndUploadRecordingIfActive();

      const res = await postRoom({ action: "COMPLETE_MEETING" });
      if (res?.ok) {
        setMeetingMeta((prev) =>
          prev ? { ...prev, meetingStatus: "COMPLETED" } : prev
        );
        const driveUrl = recUpload?.driveFileUrl || (recUpload as any)?.meta?.driveFileUrl;
        const driveStatus = recUpload?.driveUploadStatus || (recUpload as any)?.meta?.driveUploadStatus;
        const driveSuffix = driveUrl
          ? " Uploaded to Google Drive."
          : driveStatus && driveStatus !== "UPLOADED"
            ? ` (Drive status: ${driveStatus})`
            : "";
        setMediaNotice(
          meetingMeta?.isThreeWay
            ? `3-Way Management Meeting completed & recording archived!${driveSuffix} Step 5 (Contract & Sign-Off) is now unlocked in the Client Portal.`
            : `Meeting completed and video recording archived on the Via Codos platform.${driveSuffix}`
        );
      }
    } finally {
      setCompletingMeeting(false);
    }
  };

  const screenPeer = peers.find((p) => p.isScreenSharing && p.screenDataUrl);

  const returnHref =
    portalContext === "management" || selfInfo?.role === "manager"
      ? "/admin?tab=MANAGEMENT"
      : portalContext === "engineer" || selfInfo?.role === "engineer"
        ? "/engineer"
        : "/portal";
  const returnLabel =
    portalContext === "management" || selfInfo?.role === "manager"
      ? "Return to Admin Management Portal"
      : portalContext === "engineer" || selfInfo?.role === "engineer"
        ? "Return to Employer Portal"
        : "Return to Client Portal";

  const handleLeaveRoom = async () => {
    isLeavingRef.current = true;
    const canHostArchive =
      portalContext !== "engineer" &&
      initialRole !== "engineer" &&
      selfInfo?.role !== "engineer";
    if (canHostArchive && meetingRecorderRef.current && meetingRecorderRef.current.state !== "inactive") {
      await Promise.race([
        stopAndUploadRecordingIfActive(),
        new Promise((resolve) => setTimeout(resolve, 4000)),
      ]).catch(() => {});
    }
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    try {
      void playbackCtxRef.current?.close();
    } catch {
      // Ignore cleanup errors
    }
    window.location.assign(returnHref);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Top Room Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            <span
              className={`h-2 w-2 rounded-full ${
                meetingMeta?.meetingStatus === "COMPLETED"
                  ? "bg-emerald-600"
                  : "bg-emerald-500 animate-pulse"
              }`}
            />
            Live Online Meeting Room · {roomCode}
            {isRecordingMeeting && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-700 px-2 py-0.5 text-[10px] font-bold">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-600 animate-pulse" /> REC
              </span>
            )}
            {meetingMeta?.meetingStatus && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  meetingMeta.meetingStatus === "COMPLETED"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-sky-100 text-[#1D4ED8]"
                }`}
              >
                {meetingMeta.meetingStatus.replace("_", " ")}
              </span>
            )}
          </div>
          <h2 className="font-heading text-xl font-extrabold text-[#0A0F1A] mt-0.5">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Joined as <strong>{selfInfo?.name || "Participant"}</strong> · {peers.length + 1} participant(s) connected
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {meetingMeta?.meetingStatus !== "COMPLETED" &&
            (meetingMeta?.isThreeWay ? (
              selfInfo?.role === "manager" ? (
                <button
                  type="button"
                  disabled={completingMeeting}
                  onClick={() => void handleCompleteMeeting()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {completingMeeting
                    ? "Completing..."
                    : "Complete Session & Unlock Step 5"}
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-[11px] font-bold text-amber-800">
                  Awaiting Management Complete Session (Unlocks Step 5)
                </span>
              )
            ) : (
              portalContext !== "engineer" &&
              (selfInfo?.role === "client" || selfInfo?.role === "manager") && (
                <button
                  type="button"
                  disabled={completingMeeting}
                  onClick={() => void handleCompleteMeeting()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {completingMeeting ? "Completing..." : "Mark Done ✓"}
                </button>
              )
            ))}
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-[#0A0F1A] hover:border-[#0A192F] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {returnLabel}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Live Multi-Party Stage (Video + Screen Share + Voice) */}
        <div className="lg:col-span-8 space-y-4">
          <div
            ref={stageRef}
            className={`rounded-2xl border border-slate-200 bg-[#0A0F1A] text-white overflow-hidden shadow-xl ${
              fullscreen ? "fixed inset-0 z-50 rounded-none flex flex-col" : ""
            }`}
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-sky-300">
                <Users className="h-4 w-4" />
                Live Conference Stage ({peers.length + 1} active)
              </span>
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-semibold"
              >
                {fullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" /> Exit Full Screen
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" /> Full Screen
                  </>
                )}
              </button>
            </div>

            <div
              className={`relative bg-[#070D19] flex flex-col ${
                fullscreen ? "flex-1 min-h-0 p-2 sm:p-3" : "min-h-[420px] p-3 sm:p-4"
              }`}
            >
              {speakerBlocked && (
                <button
                  type="button"
                  onClick={unlockSpeaker}
                  className="mb-3 self-start inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Enable Speaker Audio
                </button>
              )}

              {/* Primary Screen Share Presentation View if anyone is sharing */}
              {screenPeer?.screenDataUrl ? (
                <div className="flex-1 min-h-0 flex flex-col">
                  <div
                    className={`relative rounded-xl overflow-hidden border border-sky-400/50 bg-black flex-1 ${
                      fullscreen ? "min-h-0" : "aspect-video"
                    }`}
                  >
                    <img
                      src={screenPeer.screenDataUrl}
                      alt={`${screenPeer.name} shared screen`}
                      className="h-full w-full object-contain"
                    />
                    <span className="absolute top-2.5 left-2.5 rounded-full bg-black/75 px-3 py-1 text-[11px] font-bold text-sky-300">
                      {screenPeer.name} is sharing screen
                    </span>
                  </div>
                </div>
              ) : peers.length === 0 ? (
                <div className="flex-1 flex items-center justify-center rounded-xl border border-white/10 bg-white/5 p-10 text-center">
                  <div className="space-y-2 max-w-md">
                    <Video className="h-8 w-8 text-sky-300 mx-auto" />
                    <div className="text-sm font-bold text-white">
                      Waiting for other participants to join...
                    </div>
                    <p className="text-xs text-slate-400">
                      Via Codos Managers, Hiring Clients, or assigned Engineers can join via Management Portal or the meeting link, turn on Camera/Voice, and chat live on the right.
                    </p>
                  </div>
                </div>
              ) : (() => {
                const focusedPeer =
                  peers.length === 1
                    ? peers[0]
                    : peers.find((p) => p.sessionKey === pinnedSessionKey) || null;

                if (focusedPeer) {
                  const otherPeers = peers.filter((p) => p.sessionKey !== focusedPeer.sessionKey);
                  return (
                    <div className="flex-1 min-h-0 flex flex-col gap-2.5">
                      <div
                        className={`relative w-full rounded-xl border border-white/15 bg-black overflow-hidden flex items-center justify-center ${
                          fullscreen ? "flex-1 min-h-0" : "aspect-video"
                        }`}
                      >
                        {focusedPeer.isVideoActive && focusedPeer.frameDataUrl ? (
                          <img
                            src={focusedPeer.frameDataUrl}
                            alt={focusedPeer.name}
                            className={`h-full w-full ${
                              fullscreen ? "object-contain" : "object-cover"
                            }`}
                          />
                        ) : (
                          <div className="text-center space-y-2 p-6">
                            <div className="mx-auto h-14 w-14 rounded-full bg-[#1D4ED8]/30 text-sky-300 font-bold text-lg flex items-center justify-center uppercase">
                              {focusedPeer.name.slice(0, 2)}
                            </div>
                            <div className="text-sm font-semibold text-white">
                              {focusedPeer.name}
                            </div>
                            <div className="text-[11px] text-slate-400 uppercase">
                              {focusedPeer.role}
                            </div>
                          </div>
                        )}
                        <span className="absolute bottom-3 left-3 rounded-md bg-black/75 px-2.5 py-1 text-xs font-semibold text-white">
                          {focusedPeer.name}
                        </span>
                        <div className="absolute top-3 right-3 flex items-center gap-1.5">
                          {peers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setPinnedSessionKey(null)}
                              className="inline-flex items-center gap-1 rounded-lg bg-black/75 hover:bg-black px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Show All ({peers.length})
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void toggleFullscreen()}
                            className="inline-flex items-center gap-1 rounded-lg bg-black/75 hover:bg-black px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            {fullscreen ? (
                              <>
                                <Minimize2 className="h-3.5 w-3.5" /> Exit Full Screen
                              </>
                            ) : (
                              <>
                                <Maximize2 className="h-3.5 w-3.5" /> Full Screen
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {otherPeers.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {otherPeers.map((op) => (
                            <button
                              key={op.sessionKey}
                              type="button"
                              onClick={() => setPinnedSessionKey(op.sessionKey)}
                              className="relative w-36 aspect-video rounded-lg border border-white/20 bg-[#0F172A] overflow-hidden flex items-center justify-center hover:border-sky-400 transition"
                              title={`Focus ${op.name}`}
                            >
                              {op.isVideoActive && op.frameDataUrl ? (
                                <img
                                  src={op.frameDataUrl}
                                  alt={op.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="text-[11px] font-bold text-sky-300">
                                  {op.name}
                                </span>
                              )}
                              <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] text-white truncate max-w-[90%]">
                                {op.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    className={`grid gap-3 flex-1 min-h-0 ${
                      peers.length === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
                    }`}
                  >
                    {peers.map((p) => (
                      <div
                        key={p.sessionKey}
                        className="relative rounded-xl border border-white/15 bg-[#0F172A] aspect-video overflow-hidden flex items-center justify-center group"
                      >
                        {p.isVideoActive && p.frameDataUrl ? (
                          <img
                            src={p.frameDataUrl}
                            alt={p.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="text-center space-y-1 p-4">
                            <div className="mx-auto h-10 w-10 rounded-full bg-[#1D4ED8]/30 text-sky-300 font-bold flex items-center justify-center uppercase">
                              {p.name.slice(0, 2)}
                            </div>
                            <div className="text-xs font-semibold text-white">{p.name}</div>
                            <div className="text-[10px] text-slate-400 uppercase">{p.role}</div>
                          </div>
                        )}
                        <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                          {p.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPinnedSessionKey(p.sessionKey)}
                          className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md bg-black/75 hover:bg-black px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          <Maximize2 className="h-3 w-3" /> Expand
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Local Previews (compact PiP overlay when peers present, or inline when waiting) */}
              <div
                className={
                  peers.length > 0 && (camEnabled || screenEnabled)
                    ? "mt-3 sm:mt-0 sm:absolute sm:bottom-5 sm:right-5 z-20 flex flex-wrap gap-2"
                    : "mt-3 flex flex-wrap gap-3"
                }
              >
                <div
                  className={`relative w-36 sm:w-40 aspect-video rounded-lg border-2 border-sky-400 bg-black overflow-hidden shadow-lg ${
                    camEnabled ? "block" : "hidden"
                  }`}
                >
                  <video ref={localCamRef} autoPlay muted playsInline className="h-full w-full object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-bold">
                    Your Camera
                  </span>
                </div>
                <div
                  className={`relative w-40 sm:w-44 aspect-video rounded-lg border-2 border-emerald-400 bg-black overflow-hidden shadow-lg ${
                    screenEnabled ? "block" : "hidden"
                  }`}
                >
                  <video ref={localScreenRef} autoPlay muted playsInline className="h-full w-full object-contain" />
                  <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-bold">
                    Your Shared Screen
                  </span>
                </div>
              </div>
            </div>

            {/* Bottom Media Toolbar */}
            <div className="px-4 py-3.5 border-t border-white/10 bg-[#0A0F1A] flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                    camEnabled ? "bg-[#1D4ED8] text-white" : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {camEnabled ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
                  {camEnabled ? "Camera On" : "Open Camera"}
                </button>

                <button
                  type="button"
                  onClick={() => void toggleMic()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                    micEnabled ? "bg-emerald-600 text-white" : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {micEnabled ? (
                    <>
                      <Mic className="h-3.5 w-3.5" /> Voice On
                      <span
                        className="inline-block h-2 rounded-full bg-white transition-all"
                        style={{ width: `${Math.max(4, Math.min(20, Math.round(micLevel / 5)))}px` }}
                      />
                    </>
                  ) : (
                    <>
                      <MicOff className="h-3.5 w-3.5" /> Open Voice
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void toggleScreenShare()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                    screenEnabled ? "bg-amber-600 text-white" : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {screenEnabled ? (
                    <>
                      <MonitorOff className="h-3.5 w-3.5" /> Stop Sharing Screen
                    </>
                  ) : (
                    <>
                      <MonitorUp className="h-3.5 w-3.5" /> Share Screen
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {mediaNotice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {mediaNotice}
            </div>
          )}
        </div>

        {/* Right: Live Meeting Room Text Messages */}
        <div className="lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col h-[500px]">
            <div className="bg-[#0A192F] text-white px-5 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-sky-300" />
                <div>
                  <div className="text-xs font-bold">Meeting Room Text Messages</div>
                  <div className="text-[10px] text-slate-300">
                    End-to-End Encrypted Live Chat
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> E2EE
              </span>
            </div>

            <div className="flex-1 p-4 space-y-2.5 overflow-y-auto bg-[#F8FAFC]">
              {chatMessages.length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-500">
                  Send end-to-end encrypted text messages, links, or meeting decisions here in real time.
                </div>
              ) : (
                chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                      msg.senderName === selfInfo?.name
                        ? "bg-[#0A192F] text-white border-[#0A192F] ml-6"
                        : "bg-white text-[#0A0F1A] border-slate-200 mr-6"
                    }`}
                  >
                    <div className="text-[10px] opacity-75 font-semibold mb-0.5 flex items-center justify-between gap-2">
                      <span>
                        {msg.senderName} · {new Date(msg.createdAt).toLocaleTimeString()}
                      </span>
                      {msg.isEncrypted && <Lock className="h-2.5 w-2.5 shrink-0 opacity-80" />}
                    </div>
                    <div className="whitespace-pre-wrap">{msg.decryptedBody ?? msg.body}</div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-3.5 border-t border-slate-200 bg-white flex gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type text message in meeting..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingChat || !chatInput.trim()}
                className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}


"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  Bot,
  CheckCircle2,
  ArrowRight,
  Play,
  Volume2,
  Square,
  Radio,
  Eye,
  Send,
  UserCheck,
  MessageSquarePlus,
  MonitorUp,
  MonitorOff,
  Maximize2,
  Minimize2,
  Clock,
} from "lucide-react";

const QUESTION_TIME_LIMIT_SEC = 60;

interface TranscriptEntry {
  question: string;
  answer: string;
  timestamp: string;
  aiEvaluation?: string;
}

interface DriveRecordingInfo {
  driveFileUrl?: string | null;
  driveFileName?: string | null;
  driveUploadStatus?: string | null;
  driveUploadError?: string | null;
  targetDriveFolderId?: string | null;
}

interface InterviewRoomProps {
  token: string;
  profileCode: string;
  roleTitle: string;
  companyName: string;
  interviewMode?: "AI" | "LIVE";
  initialDriveInfo?: DriveRecordingInfo;
  questions: string[];
  initialQuestionCount?: number;
  initialQuestionsStarted?: boolean;
  existingStatus: string;
  existingSummary?: string | null;
  existingScore?: number | null;
  existingRecordingUrl?: string | null;
  existingTranscript?: TranscriptEntry[];
  viewerRole?: "candidate" | "client";
}

interface SignalMsg {
  id: number;
  from: "candidate" | "client";
  kind: "offer" | "answer" | "ice" | "renegotiate";
  payload: unknown;
}

interface SpeechRecLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const stunUrl = (process.env.NEXT_PUBLIC_WEBRTC_STUN_URL || "").trim();
const RTC_CONFIG: RTCConfiguration = {
  iceServers: stunUrl ? [{ urls: stunUrl }] : [],
};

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
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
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

export function AiInterviewerRoom({
  token,
  profileCode,
  roleTitle,
  companyName,
  interviewMode = "AI",
  initialDriveInfo,
  questions: initialQuestions,
  initialQuestionCount,
  initialQuestionsStarted = false,
  existingStatus,
  existingSummary,
  existingScore,
  existingRecordingUrl,
  existingTranscript = [],
  viewerRole = "candidate",
}: InterviewRoomProps) {
  const initialStartedQ =
    initialQuestionsStarted || existingStatus === "IN_PROGRESS" || existingStatus === "COMPLETED";
  const [status, setStatus] = useState(existingStatus);
  const [questions, setQuestions] = useState<string[]>(initialQuestions);
  const [questionCount, setQuestionCount] = useState<number>(
    initialQuestionCount ?? initialQuestions.length
  );
  const [questionsStarted, setQuestionsStarted] = useState<boolean>(initialStartedQ);
  const [startingQuestions, setStartingQuestions] = useState(false);
  const [started, setStarted] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(existingTranscript.length);
  const [questionSecondsLeft, setQuestionSecondsLeft] = useState(QUESTION_TIME_LIMIT_SEC);
  const [answerText, setAnswerText] = useState("");
  const [transcript, setTranscript] = useState<TranscriptEntry[]>(existingTranscript);
  const [mediaActive, setMediaActive] = useState(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [dictating, setDictating] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [startingAi, setStartingAi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [retryingDrive, setRetryingDrive] = useState(false);
  const [completedInfo, setCompletedInfo] = useState<{
    summary: string;
    score: number;
    recordingUrl?: string | null;
    driveFileUrl?: string | null;
    driveFileName?: string | null;
    driveUploadStatus?: string | null;
    driveUploadError?: string | null;
  } | null>(
    existingStatus === "COMPLETED" && existingSummary
      ? {
          summary: existingSummary,
          score: existingScore ?? 0,
          recordingUrl: existingRecordingUrl ?? null,
          driveFileUrl: initialDriveInfo?.driveFileUrl ?? null,
          driveFileName: initialDriveInfo?.driveFileName ?? null,
          driveUploadStatus: initialDriveInfo?.driveUploadStatus ?? null,
          driveUploadError: initialDriveInfo?.driveUploadError ?? null,
        }
      : null
  );

  // Shared live telemetry states
  const [isEngineerOnline, setIsEngineerOnline] = useState(false);
  const [isClientWatching, setIsClientWatching] = useState(false);
  const [clientCoHostActive, setClientCoHostActive] = useState(false);
  const [isEngineerVideoActive, setIsEngineerVideoActive] = useState(false);
  const [isEngineerScreenSharing, setIsEngineerScreenSharing] = useState(false);
  const [isClientVideoActive, setIsClientVideoActive] = useState(false);
  const [isClientScreenSharing, setIsClientScreenSharing] = useState(false);
  const [isLocalScreenSharing, setIsLocalScreenSharing] = useState(false);
  const [remoteStreamActive, setRemoteStreamActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [remoteVoiceActive, setRemoteVoiceActive] = useState(false);
  const [speakerBlocked, setSpeakerBlocked] = useState(false);
  const [liveDraftAnswer, setLiveDraftAnswer] = useState("");
  const [liveQuestionIndex, setLiveQuestionIndex] = useState(0);
  const [liveFrameDataUrl, setLiveFrameDataUrl] = useState<string | null>(null);
  const [clientScreenFrameDataUrl, setClientScreenFrameDataUrl] = useState<string | null>(null);
  const [clientVideoFrameDataUrl, setClientVideoFrameDataUrl] = useState<string | null>(null);

  // Hiring Client & local media controls
  const [liveQuestionInput, setLiveQuestionInput] = useState("");
  const [sendingQuestion, setSendingQuestion] = useState(false);
  const [endingCall, setEndingCall] = useState(false);
  const [clientQuestionFeedback, setClientQuestionFeedback] = useState<string | null>(null);
  const [camEnabled, setCamEnabled] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const coHostEnabled = camEnabled || micEnabled;
  const [newQuestionToast, setNewQuestionToast] = useState<string | null>(null);
  const [isTheaterFullscreen, setIsTheaterFullscreen] = useState(false);

  const stageContainerRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const clientScreenPreviewRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const remoteVideoStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const audioSenderRef = useRef<RTCRtpSender | null>(null);
  const videoSenderRef = useRef<RTCRtpSender | null>(null);
  const makingOfferRef = useRef<boolean>(false);
  const ignoreOfferRef = useRef<boolean>(false);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const lastSignalIdRef = useRef<number>(0);
  const lastAudioIdRef = useRef<number>(0);
  const webrtcConnectedRef = useRef<boolean>(false);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const recordAudioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recordMicSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const questionAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const audioPlayChainRef = useRef<Promise<void>>(Promise.resolve());
  const lastOfferedToClientRef = useRef<boolean>(false);
  const answerTextRef = useRef<string>("");
  const currentIdxRef = useRef<number>(0);
  const autoAdvancedIdxRef = useRef<number | null>(null);
  const handleNextOrFinishRef = useRef<() => Promise<void> | void>(() => {});
  const questionsCountRef = useRef<number>(initialQuestions.length);
  const prevQuestionsStartedRef = useRef<boolean>(initialStartedQ);
  const startedRef = useRef<boolean>(false);
  const statusRef = useRef<string>(existingStatus);
  const transcriptRef = useRef<TranscriptEntry[]>(existingTranscript);
  const localScreenSharingRef = useRef<boolean>(false);
  const camEnabledRef = useRef<boolean>(false);
  const speechRecRef = useRef<SpeechRecLike | null>(null);
  const shouldKeepDictatingRef = useRef<boolean>(false);
  const questionFinalSpeechRef = useRef<string>("");
  const voiceHeardRef = useRef<boolean>(false);
  const recordedBlobRef = useRef<Blob | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clientCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    answerTextRef.current = answerText;
  }, [answerText]);

  useEffect(() => {
    currentIdxRef.current = currentIdx;
  }, [currentIdx]);

  useEffect(() => {
    questionsCountRef.current = questions.length;
  }, [questions.length]);

  useEffect(() => {
    startedRef.current = started;
  }, [started]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  // Lock single-attempt AI interview if Engineer navigates Back or leaves the room after starting
  useEffect(() => {
    if (
      viewerRole !== "candidate" ||
      interviewMode !== "AI" ||
      !started ||
      status === "COMPLETED" ||
      typeof window === "undefined"
    ) {
      return;
    }

    const sendAbandonBeacon = () => {
      try {
        const payload = JSON.stringify({
          role: "candidate",
          action: "ENGINEER_ABANDON_AI",
          transcript: transcriptRef.current,
        });
        if (navigator.sendBeacon) {
          navigator.sendBeacon(
            `/api/interview/${token}/live`,
            new Blob([payload], { type: "application/json" })
          );
        } else {
          void fetch(`/api/interview/${token}/live`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
            keepalive: true,
          });
        }
      } catch {
        // Best-effort beacon on exit
      }
    };

    try {
      window.history.pushState({ vcAiLock: true }, "", window.location.href);
    } catch {
      // Ignore history restriction
    }

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (startedRef.current && statusRef.current !== "COMPLETED") {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    const onPageHide = () => {
      if (startedRef.current && statusRef.current !== "COMPLETED") {
        sendAbandonBeacon();
      }
    };

    const onPopState = () => {
      if (!startedRef.current || statusRef.current === "COMPLETED") return;
      sendAbandonBeacon();
      statusRef.current = "COMPLETED";
      setStatus("COMPLETED");
      setStarted(false);
      startedRef.current = false;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      setCompletedInfo({
        summary:
          "Interview session was exited via browser Back navigation and is now marked Done. Re-attendance is not permitted.",
        score: 0,
        recordingUrl: null,
      });
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("popstate", onPopState);
    };
  }, [interviewMode, started, status, token, viewerRole]);

  useEffect(() => {
    localScreenSharingRef.current = isLocalScreenSharing;
  }, [isLocalScreenSharing]);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  useEffect(() => {
    if (isLocalScreenSharing && screenStreamRef.current) {
      if (viewerRole === "candidate" && localVideoRef.current) {
        localVideoRef.current.srcObject = screenStreamRef.current;
      } else if (viewerRole === "client" && clientScreenPreviewRef.current) {
        clientScreenPreviewRef.current.srcObject = screenStreamRef.current;
      }
    } else if ((coHostEnabled || camEnabled) && localStreamRef.current && localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      void localVideoRef.current.play().catch(() => {});
    }
  }, [camEnabled, coHostEnabled, isLocalScreenSharing, viewerRole]);

  const getPlaybackContext = useCallback(() => {
    if (typeof window === "undefined") return null;
    if (!playbackCtxRef.current || playbackCtxRef.current.state === "closed") {
      const Win = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctx = Win.AudioContext || Win.webkitAudioContext;
      if (Ctx) {
        playbackCtxRef.current = new Ctx();
        recordAudioDestRef.current = playbackCtxRef.current.createMediaStreamDestination();
      }
    }
    const ctx = playbackCtxRef.current;
    if (ctx && !recordAudioDestRef.current) {
      recordAudioDestRef.current = ctx.createMediaStreamDestination();
    }
    if (ctx && ctx.state === "suspended") {
      void ctx
        .resume()
        .then(() => setSpeakerBlocked(false))
        .catch(() => setSpeakerBlocked(true));
    }
    return ctx;
  }, []);

  const speakQuestion = useCallback(
    (text: string) => {
      try {
        questionAudioSourceRef.current?.stop();
      } catch {
        // Ignore stopped source
      }
      questionAudioSourceRef.current = null;

      void (async () => {
        try {
          const ctx = getPlaybackContext();
          const res = await fetch(`/api/interview/${token}/tts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text }),
          });
          if (res.ok && ctx) {
            if (ctx.state === "suspended") {
              await ctx.resume().catch(() => {});
            }
            const ab = await res.arrayBuffer();
            const decoded = await ctx.decodeAudioData(ab.slice(0));
            const qSrc = ctx.createBufferSource();
            qSrc.buffer = decoded;
            // Play clearly to speaker AND mix directly into the recorded interview video stream
            qSrc.connect(ctx.destination);
            if (recordAudioDestRef.current) {
              qSrc.connect(recordAudioDestRef.current);
            }
            qSrc.onended = () => {
              if (questionAudioSourceRef.current === qSrc) {
                questionAudioSourceRef.current = null;
              }
            };
            questionAudioSourceRef.current = qSrc;
            qSrc.start(0);
            return;
          }
        } catch {
          // Fall back to browser speechSynthesis below if server TTS fetch fails
        }

        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(text);
          utter.rate = 0.98;
          window.speechSynthesis.speak(utter);
        }
      })();
    },
    [getPlaybackContext, token]
  );

  const playRelayedWavChunk = useCallback(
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
          try {
            const decoded = await ctx.decodeAudioData(ab.slice(0));
            const src = ctx.createBufferSource();
            src.buffer = decoded;
            src.connect(ctx.destination);
            if (recordAudioDestRef.current) {
              src.connect(recordAudioDestRef.current);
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
            setRemoteVoiceActive(true);
            setSpeakerBlocked(false);
          } catch {
            const fallbackAudio = new Audio(dataUrl);
            await fallbackAudio
              .play()
              .then(() => {
                setRemoteVoiceActive(true);
                setSpeakerBlocked(false);
              })
              .catch(() => setSpeakerBlocked(true));
          }
        })
        .catch(() => {
          // Keep audio playback chain alive across individual chunk errors
        });
    },
    [getPlaybackContext]
  );

  const postLive = useCallback(
    async (payload: Record<string, unknown>) => {
      try {
        const res = await fetch(`/api/interview/${token}/live`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: viewerRole, ...payload }),
        });
        return res;
      } catch {
        return null;
      }
    },
    [token, viewerRole]
  );

  const unlockRemoteAudioPlayback = useCallback(() => {
    const ctx = getPlaybackContext();
    if (ctx && ctx.state === "suspended") {
      void ctx
        .resume()
        .then(() => setSpeakerBlocked(false))
        .catch(() => setSpeakerBlocked(true));
    } else if (ctx) {
      setSpeakerBlocked(false);
    }

    const vidEl = remoteVideoRef.current;
    if (vidEl && remoteVideoStreamRef.current && vidEl.srcObject !== remoteVideoStreamRef.current) {
      vidEl.srcObject = remoteVideoStreamRef.current;
      void vidEl.play().catch(() => {});
    }
  }, [getPlaybackContext]);

  useEffect(() => {
    const autoUnlock = () => {
      if (playbackCtxRef.current?.state === "suspended" || speakerBlocked) {
        unlockRemoteAudioPlayback();
      }
    };
    window.addEventListener("pointerdown", autoUnlock);
    window.addEventListener("keydown", autoUnlock);
    return () => {
      window.removeEventListener("pointerdown", autoUnlock);
      window.removeEventListener("keydown", autoUnlock);
    };
  }, [speakerBlocked, unlockRemoteAudioPlayback]);

  const ensurePeerConnection = useCallback(() => {
    if (
      pcRef.current &&
      pcRef.current.signalingState !== "closed" &&
      pcRef.current.connectionState !== "closed" &&
      pcRef.current.connectionState !== "failed"
    ) {
      return pcRef.current;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignore
      }
      pcRef.current = null;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const audioTransceiver = pc.addTransceiver("audio", { direction: "sendrecv" });
    const videoTransceiver = pc.addTransceiver("video", { direction: "sendrecv" });
    audioSenderRef.current = audioTransceiver.sender;
    videoSenderRef.current = videoTransceiver.sender;

    const currentMicTrack = localStreamRef.current?.getAudioTracks()[0] ?? null;
    if (currentMicTrack) {
      void audioSenderRef.current.replaceTrack(currentMicTrack).catch(() => {});
    }
    const currentVideoTrack =
      screenStreamRef.current?.getVideoTracks()[0] ||
      localStreamRef.current?.getVideoTracks()[0] ||
      null;
    if (currentVideoTrack) {
      void videoSenderRef.current.replaceTrack(currentVideoTrack).catch(() => {});
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void postLive({
          action: "WEBRTC_SIGNAL",
          kind: "ice",
          payload: ev.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (ev) => {
      if (ev.track.kind === "audio") {
        // Voice audio is carried reliably over the 16kHz PCM/WAV channel; keep WebRTC <audio> muted to avoid echo.
        const audioStream = new MediaStream([ev.track]);
        remoteAudioStreamRef.current = audioStream;
        if (remoteAudioRef.current) {
          remoteAudioRef.current.muted = true;
          remoteAudioRef.current.srcObject = audioStream;
        }
      } else {
        const videoStream = new MediaStream([ev.track]);
        remoteVideoStreamRef.current = videoStream;
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = videoStream;
          void remoteVideoRef.current.play().catch(() => {});
        }
        setRemoteStreamActive(true);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected" || pc.connectionState === "closed") {
        setRemoteStreamActive(false);
        webrtcConnectedRef.current = false;
      } else if (pc.connectionState === "connected") {
        setRemoteStreamActive(true);
        webrtcConnectedRef.current = true;
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
        setRemoteStreamActive(true);
        webrtcConnectedRef.current = true;
      } else if (pc.iceConnectionState === "failed" || pc.iceConnectionState === "disconnected" || pc.iceConnectionState === "closed") {
        webrtcConnectedRef.current = false;
      }
    };

    pcRef.current = pc;
    return pc;
  }, [postLive]);

  const createAndSendOffer = useCallback(async () => {
    try {
      const pc = ensurePeerConnection();
      if (pc.signalingState !== "stable") return;
      makingOfferRef.current = true;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await postLive({
        action: "WEBRTC_SIGNAL",
        kind: "offer",
        payload: pc.localDescription,
      });
    } catch {
      // Fallback live frame + transcript stream remains active
    } finally {
      makingOfferRef.current = false;
    }
  }, [ensurePeerConnection, postLive]);

  const processSignals = useCallback(
    async (signals: SignalMsg[]) => {
      const polite = viewerRole === "client";
      for (const sig of signals) {
        if (sig.id > lastSignalIdRef.current) {
          lastSignalIdRef.current = sig.id;
        }
        try {
          if (sig.kind === "offer") {
            const pc = ensurePeerConnection();
            const offerCollision = makingOfferRef.current || pc.signalingState !== "stable";
            ignoreOfferRef.current = !polite && offerCollision;
            if (ignoreOfferRef.current) continue;

            await pc.setRemoteDescription(
              new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit)
            );
            while (pendingIceRef.current.length > 0) {
              const cand = pendingIceRef.current.shift();
              if (cand) await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await postLive({
              action: "WEBRTC_SIGNAL",
              kind: "answer",
              payload: pc.localDescription,
            });
          } else if (sig.kind === "answer" && pcRef.current) {
            if (pcRef.current.signalingState === "have-local-offer") {
              await pcRef.current.setRemoteDescription(
                new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit)
              );
              while (pendingIceRef.current.length > 0) {
                const cand = pendingIceRef.current.shift();
                if (cand) {
                  await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                }
              }
            }
          } else if (sig.kind === "ice" && sig.payload) {
            const pc = ensurePeerConnection();
            const cand = sig.payload as RTCIceCandidateInit;
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            } else {
              pendingIceRef.current.push(cand);
            }
          } else if (sig.kind === "renegotiate") {
            await createAndSendOffer();
          }
        } catch {
          // Ignore transient out-of-order WebRTC negotiation states
        }
      }
    },
    [createAndSendOffer, ensurePeerConnection, postLive, viewerRole]
  );

  // Capture lightweight frame snapshot from active local stage (camera or higher-res screen share)
  const captureFrameSnapshot = useCallback((): string | null => {
    const vid = localVideoRef.current;
    if (!vid || vid.readyState < 2 || !vid.videoWidth) return null;
    const isScreen = localScreenSharingRef.current;
    const width = isScreen ? 640 : 320;
    const height = isScreen ? 360 : 180;
    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    if (canvasRef.current.width !== width || canvasRef.current.height !== height) {
      canvasRef.current.width = width;
      canvasRef.current.height = height;
    }
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(vid, 0, 0, width, height);
    return canvasRef.current.toDataURL("image/webp", isScreen ? 0.62 : 0.45);
  }, []);

  const captureClientScreenSnapshot = useCallback((): string | null => {
    const vid = clientScreenPreviewRef.current;
    if (!vid || vid.readyState < 2 || !vid.videoWidth) return null;
    if (!clientCanvasRef.current) {
      clientCanvasRef.current = document.createElement("canvas");
      clientCanvasRef.current.width = 640;
      clientCanvasRef.current.height = 360;
    }
    const ctx = clientCanvasRef.current.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(vid, 0, 0, 640, 360);
    return clientCanvasRef.current.toDataURL("image/webp", 0.62);
  }, []);

  // Poll live status, signals, new client-injected questions, and live engineer answers
  useEffect(() => {
    if (status === "COMPLETED") return;

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/interview/${token}/live?viewer=${viewerRole}&coHost=${coHostEnabled ? "1" : "0"}&since=${lastSignalIdRef.current}&sinceAudio=${lastAudioIdRef.current}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;

        if (data.status && data.status !== status) {
          setStatus(data.status);
          if (data.status === "COMPLETED") {
            if (Array.isArray(data.transcript)) {
              setTranscript(data.transcript);
            }
            if (typeof window !== "undefined" && "speechSynthesis" in window) {
              window.speechSynthesis.cancel();
            }
            try {
              speechRecRef.current?.stop();
            } catch {
              // Ignore
            }
            setDictating(false);

            const stopLiveStreams = () => {
              localStreamRef.current?.getTracks().forEach((t) => t.stop());
              localStreamRef.current = null;
              screenStreamRef.current?.getTracks().forEach((t) => t.stop());
              screenStreamRef.current = null;
              pcRef.current?.close();
              pcRef.current = null;
              setMediaActive(false);
              setCamEnabled(false);
              camEnabledRef.current = false;
              setMicEnabled(false);
              setIsLocalScreenSharing(false);
              localScreenSharingRef.current = false;
            };

            if (viewerRole === "candidate" && recorderRef.current && recorderRef.current.state !== "inactive") {
              const rec = recorderRef.current;
              void new Promise<void>((resolve) => {
                rec.onstop = () => resolve();
                rec.stop();
              }).then(async () => {
                const recordedChunks = [...chunksRef.current];
                stopLiveStreams();
                if (recordedChunks.length > 0 && !data.recordingUrl) {
                  const blob = new Blob(recordedChunks, { type: "video/webm" });
                  const upRes = await uploadRecordingInChunks(blob);
                  if (upRes.ok) {
                    const upData = await upRes.json().catch(() => ({}));
                    if (upData.interview?.recordingUrl) {
                      setCompletedInfo((prev) =>
                        prev
                          ? {
                              ...prev,
                              recordingUrl: upData.interview.recordingUrl,
                              driveFileUrl: upData.meta?.driveFileUrl ?? prev.driveFileUrl ?? null,
                              driveFileName: upData.meta?.driveFileName ?? prev.driveFileName ?? null,
                              driveUploadStatus: upData.meta?.driveUploadStatus ?? prev.driveUploadStatus ?? null,
                            }
                          : prev
                      );
                    }
                  }
                }
              });
            } else {
              stopLiveStreams();
            }

            setCompletedInfo({
              summary: data.aiSummary || "Interview completed by the hiring client.",
              score: data.overallScore ?? 0,
              recordingUrl: data.recordingUrl ?? null,
              driveFileUrl: data.driveFileUrl ?? null,
              driveFileName: data.driveFileName ?? null,
              driveUploadStatus: data.driveUploadStatus ?? null,
            });
            return;
          }
        }

        if (typeof data.questionCount === "number") {
          setQuestionCount(data.questionCount);
        }

        const wasQuestionsStarted = prevQuestionsStartedRef.current;
        if (typeof data.questionsStarted === "boolean") {
          setQuestionsStarted(data.questionsStarted);
          if (!wasQuestionsStarted && data.questionsStarted) {
            prevQuestionsStartedRef.current = true;
            if (
              viewerRole === "candidate" &&
              startedRef.current &&
              Array.isArray(data.questions) &&
              data.questions[0]
            ) {
              setNewQuestionToast(`${companyName} started the timed interview questions.`);
              setTimeout(() => setNewQuestionToast(null), 6000);
              speakQuestion(`Question 1: ${data.questions[0]}`);
            }
          }
        }

        if (Array.isArray(data.questions)) {
          if (
            viewerRole === "candidate" &&
            wasQuestionsStarted &&
            data.questions.length > questionsCountRef.current
          ) {
            const addedQ = data.questions[data.questions.length - 1];
            setNewQuestionToast(`Live question added by ${companyName}: "${addedQ}"`);
            setTimeout(() => setNewQuestionToast(null), 6000);
            if (startedRef.current && currentIdxRef.current >= questionsCountRef.current) {
              speakQuestion(`Live follow-up question from ${companyName}: ${addedQ}`);
            }
          }
          setQuestions(data.questions);
        }

        if (Array.isArray(data.transcript) && viewerRole === "client") {
          setTranscript(data.transcript);
        }

        const live = data.live || {};
        setIsEngineerOnline(Boolean(live.isEngineerOnline));
        setIsClientWatching(Boolean(live.isClientWatching));
        setClientCoHostActive(Boolean(live.clientCoHostActive));
        setIsEngineerVideoActive(Boolean(live.isEngineerVideoActive));
        setIsEngineerScreenSharing(Boolean(live.isEngineerScreenSharing));
        setIsClientVideoActive(Boolean(live.isClientVideoActive));
        setIsClientScreenSharing(Boolean(live.isClientScreenSharing));

        if (viewerRole === "client") {
          if (typeof live.activeQuestionIndex === "number") {
            setLiveQuestionIndex(live.activeQuestionIndex);
          }
          if (typeof live.liveDraftAnswer === "string") {
            setLiveDraftAnswer(live.liveDraftAnswer);
          }
          setLiveFrameDataUrl(
            live.isEngineerVideoActive && live.liveFrameDataUrl ? live.liveFrameDataUrl : null
          );
        } else {
          setClientScreenFrameDataUrl(
            live.isClientScreenSharing && live.clientScreenFrameDataUrl
              ? live.clientScreenFrameDataUrl
              : null
          );
          setClientVideoFrameDataUrl(
            live.isClientVideoActive && live.clientVideoFrameDataUrl
              ? live.clientVideoFrameDataUrl
              : null
          );
          if (started && live.isClientWatching && !lastOfferedToClientRef.current) {
            lastOfferedToClientRef.current = true;
            await createAndSendOffer();
          } else if (!live.isClientWatching) {
            lastOfferedToClientRef.current = false;
          }
        }

        if (Array.isArray(live.signals) && live.signals.length > 0) {
          await processSignals(live.signals);
        }

        if (Array.isArray(live.audioChunks) && live.audioChunks.length > 0) {
          for (const chunk of live.audioChunks as Array<{ id: number; dataUrl: string }>) {
            if (chunk.id > lastAudioIdRef.current) {
              lastAudioIdRef.current = chunk.id;
              playRelayedWavChunk(chunk.dataUrl);
            }
          }
        }
      } catch {
        // Retry next interval
      }
    };

    if (viewerRole === "client") {
      void postLive({
        action: "WEBRTC_SIGNAL",
        kind: "renegotiate",
        payload: { mounted: Date.now() },
      });
    }

    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let pollInFlight = false;
    const scheduleNextPoll = () => {
      if (cancelled) return;
      pollTimer = setTimeout(() => void runPoll(), 450);
    };
    const runPoll = async () => {
      if (cancelled || pollInFlight) return;
      pollInFlight = true;
      try {
        await poll();
      } finally {
        pollInFlight = false;
        scheduleNextPoll();
      }
    };

    void runPoll();
    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [
    coHostEnabled,
    companyName,
    createAndSendOffer,
    playRelayedWavChunk,
    postLive,
    processSignals,
    speakQuestion,
    started,
    status,
    token,
    viewerRole,
  ]);

  // Candidate: continuously sync live draft text + periodic camera/screen frame to server (non-overlapping)
  useEffect(() => {
    if (viewerRole !== "candidate" || !started || status === "COMPLETED") return;

    let cancelled = false;
    let inFlight = false;
    const timer = setInterval(() => {
      if (cancelled || inFlight) return;
      inFlight = true;
      const hasVideo = camEnabledRef.current || localScreenSharingRef.current;
      const frame = hasVideo ? captureFrameSnapshot() : null;
      void postLive({
        action: "SYNC_STATE",
        activeQuestionIndex: currentIdxRef.current,
        liveDraftAnswer: answerTextRef.current,
        liveFrameDataUrl: frame,
        isScreenSharing: localScreenSharingRef.current,
        isVideoActive: hasVideo,
      }).finally(() => {
        inFlight = false;
      });
    }, 900);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [captureFrameSnapshot, postLive, started, status, viewerRole]);

  // Hiring Client: stream camera and/or screen-share snapshot fallback for guaranteed live delivery (non-overlapping)
  useEffect(() => {
    if (viewerRole !== "client" || (!isLocalScreenSharing && !camEnabled) || status === "COMPLETED") {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    const timer = setInterval(() => {
      if (cancelled || inFlight) return;
      inFlight = true;
      const screenFrame = isLocalScreenSharing ? captureClientScreenSnapshot() : null;
      const camFrame = camEnabled ? captureFrameSnapshot() : null;
      void postLive({
        action: "SYNC_CLIENT_MEDIA",
        isScreenSharing: isLocalScreenSharing,
        screenFrameDataUrl: screenFrame,
        isVideoActive: camEnabled,
        videoFrameDataUrl: camFrame,
      }).finally(() => {
        inFlight = false;
      });
    }, 900);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    camEnabled,
    captureClientScreenSnapshot,
    captureFrameSnapshot,
    isLocalScreenSharing,
    postLive,
    status,
    viewerRole,
  ]);

  // Live PCM->WAV audio capture & RMS mic level meter (runs whenever mic is enabled, streams chunks once started)
  useEffect(() => {
    if (!micEnabled || status === "COMPLETED") {
      setMicLevel(0);
      return;
    }

    const micTrack = localStreamRef.current?.getAudioTracks()[0];
    if (!micTrack) return;

    const captureCtx = getPlaybackContext();
    if (!captureCtx) return;

    let cancelled = false;
    const micStream = new MediaStream([micTrack]);
    const source = captureCtx.createMediaStreamSource(micStream);
    const processor = captureCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = captureCtx.createGain();
    silentGain.gain.value = 0;

    const collected: Float32Array[] = [];
    let collectedSamples = 0;
    const targetSamplesPerPacket = Math.floor(captureCtx.sampleRate * 0.4); // ~400ms slices

    processor.onaudioprocess = (ev) => {
      if (cancelled) return;
      const channel = ev.inputBuffer.getChannelData(0);

      let sum = 0;
      for (let i = 0; i < channel.length; i += 1) {
        sum += channel[i] * channel[i];
      }
      const rms = Math.sqrt(sum / channel.length);
      if (rms > 0.015) {
        voiceHeardRef.current = true;
      }
      setMicLevel(Math.min(100, Math.round(rms * 420)));

      if (viewerRole === "candidate" && !startedRef.current) {
        return;
      }

      collected.push(new Float32Array(channel));
      collectedSamples += channel.length;

      if (collectedSamples >= targetSamplesPerPacket) {
        const merged = new Float32Array(collectedSamples);
        let offset = 0;
        for (const buf of collected) {
          merged.set(buf, offset);
          offset += buf.length;
        }
        collected.length = 0;
        collectedSamples = 0;

        const wavDataUrl = encodeWavDataUrl(merged, captureCtx.sampleRate);
        void postLive({ action: "AUDIO_CHUNK", audioDataUrl: wavDataUrl }).then(async (res) => {
          if (cancelled) return;
          if (res?.ok) {
            setMediaNotice((prev) =>
              prev && prev.startsWith("Voice upload") ? null : prev
            );
          } else {
            let detail = "";
            if (res) {
              try {
                const body = (await res.json()) as { error?: string };
                if (body?.error) detail = `: ${body.error}`;
              } catch {
                // Ignore parse failure
              }
            }
            setMediaNotice(
              res
                ? `Voice upload returned HTTP ${res.status}${detail}.`
                : "Voice upload failed — check connection."
            );
          }
        });
      }
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(captureCtx.destination);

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
  }, [getPlaybackContext, micEnabled, postLive, started, status, viewerRole]);

  // Cleanup all streams & WebRTC on unmount
  useEffect(() => {
    return () => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      pcRef.current?.close();
      pcRef.current = null;
      audioSenderRef.current = null;
      videoSenderRef.current = null;
      remoteVideoStreamRef.current = null;
      remoteAudioStreamRef.current = null;
      lastOfferedToClientRef.current = false;
      webrtcConnectedRef.current = false;
      try {
        questionAudioSourceRef.current?.stop();
      } catch {
        // Ignore
      }
      try {
        recordMicSourceRef.current?.disconnect();
      } catch {
        // Ignore
      }
      recordMicSourceRef.current = null;
      recordAudioDestRef.current = null;
      try {
        void playbackCtxRef.current?.close();
      } catch {
        // Ignore
      }
      playbackCtxRef.current = null;
      try {
        speechRecRef.current?.stop();
      } catch {
        // Ignore
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopVoiceRecognition = useCallback(() => {
    shouldKeepDictatingRef.current = false;
    try {
      speechRecRef.current?.stop();
    } catch {
      // Ignore
    }
    speechRecRef.current = null;
    setDictating(false);
  }, []);

  const startVoiceRecognition = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setSpeechSupported(false);
      setDictating(false);
      return;
    }

    setSpeechSupported(true);
    shouldKeepDictatingRef.current = true;
    try {
      speechRecRef.current?.stop();
    } catch {
      // Ignore
    }

    const launchRec = () => {
      if (!shouldKeepDictatingRef.current) return;
      const rec = new Rec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      let sessionFinal = "";
      rec.onresult = (ev) => {
        let finalizedChunk = "";
        let interimChunk = "";
        for (let i = 0; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          const text = item?.[0]?.transcript || "";
          if (item?.isFinal) {
            finalizedChunk += text;
          } else {
            interimChunk += text;
          }
        }
        sessionFinal = finalizedChunk;
        voiceHeardRef.current = true;
        const combined = `${questionFinalSpeechRef.current} ${sessionFinal} ${interimChunk}`
          .replace(/\s+/g, " ")
          .trim();
        setAnswerText(combined);
      };
      rec.onerror = () => {
        setDictating(false);
      };
      rec.onend = () => {
        if (sessionFinal.trim()) {
          questionFinalSpeechRef.current = `${questionFinalSpeechRef.current} ${sessionFinal}`
            .replace(/\s+/g, " ")
            .trim();
        }
        if (
          shouldKeepDictatingRef.current &&
          startedRef.current &&
          currentIdxRef.current < questionsCountRef.current
        ) {
          setTimeout(() => launchRec(), 250);
        } else {
          setDictating(false);
        }
      };
      try {
        rec.start();
        speechRecRef.current = rec;
        setDictating(true);
      } catch {
        setDictating(false);
      }
    };

    launchRec();
  }, []);

  const toggleVoiceDictation = () => {
    if (dictating && speechRecRef.current) {
      stopVoiceRecognition();
      return;
    }
    questionFinalSpeechRef.current = answerTextRef.current;
    startVoiceRecognition();
  };

  const enableMandatoryCameraAndVoice = async (): Promise<boolean> => {
    unlockRemoteAudioPlayback();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMediaNotice(
        "Camera & Microphone API unavailable. Open this interview over https:// or http://localhost."
      );
      return false;
    }

    try {
      setMediaNotice(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });

      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];
      if (!videoTrack || !audioTrack) {
        stream.getTracks().forEach((t) => t.stop());
        setMediaNotice(
          "Both Camera AND Voice (Microphone) must be active before you can start the AI Interview."
        );
        return false;
      }

      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = stream;

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        void localVideoRef.current.play().catch(() => {});
      }

      setCamEnabled(true);
      camEnabledRef.current = true;
      setMicEnabled(true);
      setMediaActive(true);
      ensurePeerConnection();
      return true;
    } catch (err) {
      const domErr = err as { name?: string; message?: string } | undefined;
      const errName = domErr?.name || "Error";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setMediaNotice(
          "Camera and Voice permission are required. Allow both Camera and Microphone in your browser settings to start."
        );
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setMediaNotice(
          "Both a Camera and a Microphone device are required to start the AI Interview."
        );
      } else {
        setMediaNotice(
          `Could not turn on both Camera & Voice (${errName}). Both are required before starting.`
        );
      }
      return false;
    }
  };

  const startSession = async () => {
    if (startingAi) return;
    unlockRemoteAudioPlayback();

    const hasLiveCam = Boolean(
      localStreamRef.current?.getVideoTracks().some((t) => t.readyState === "live" && t.enabled)
    );
    const hasLiveMic = Boolean(
      localStreamRef.current?.getAudioTracks().some((t) => t.readyState === "live" && t.enabled)
    );

    if (!camEnabled || !micEnabled || !hasLiveCam || !hasLiveMic) {
      setMediaNotice(
        "Turn ON both Camera and Voice (Microphone) before clicking Start Interview."
      );
      return;
    }

    setStartingAi(true);
    try {
      const stream = localStreamRef.current!;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        void localVideoRef.current.play().catch(() => {});
      }

      // Start full-session WebM video + mixed audio (Candidate Mic + Spoken Question Audio + Client Audio)
      if (!recorderRef.current || recorderRef.current.state === "inactive") {
        try {
          const ctx = getPlaybackContext();
          let streamToRecord: MediaStream = stream;
          if (ctx && recordAudioDestRef.current) {
            try {
              recordMicSourceRef.current?.disconnect();
            } catch {
              // Ignore
            }
            const micTrack = stream.getAudioTracks()[0];
            if (micTrack) {
              const micSrc = ctx.createMediaStreamSource(new MediaStream([micTrack]));
              micSrc.connect(recordAudioDestRef.current);
              recordMicSourceRef.current = micSrc;
            }
            const mixedTracks = [
              ...stream.getVideoTracks(),
              ...recordAudioDestRef.current.stream.getAudioTracks(),
            ];
            if (mixedTracks.length > 0) {
              streamToRecord = new MediaStream(mixedTracks);
            }
          }
          let recorder: MediaRecorder;
          try {
            recorder = new MediaRecorder(streamToRecord, {
              videoBitsPerSecond: 260_000,
              audioBitsPerSecond: 48_000,
            });
          } catch {
            recorder = new MediaRecorder(streamToRecord);
          }
          chunksRef.current = [];
          recorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunksRef.current.push(e.data);
          };
          recorder.start(1000);
          recorderRef.current = recorder;
          setIsRecordingVideo(true);
        } catch {
          setMediaNotice("Video recording could not start on this browser; ensure permissions allow recording.");
        }
      }

      setStarted(true);
      startedRef.current = true;
      ensurePeerConnection();

      if (interviewMode === "AI") {
        const res = await postLive({
          action: "ENGINEER_START_AI",
          cameraOn: true,
          voiceOn: true,
        });
        if (res && res.ok) {
          const startData = (await res.json()) as {
            questions?: string[];
            questionsStarted?: boolean;
          };
          const activeQs =
            Array.isArray(startData.questions) && startData.questions.length > 0
              ? startData.questions
              : questions;
          setQuestions(activeQs);
          setQuestionsStarted(true);
          prevQuestionsStartedRef.current = true;
          setStatus("IN_PROGRESS");
          setCurrentIdx(0);
          setQuestionSecondsLeft(QUESTION_TIME_LIMIT_SEC);
          questionFinalSpeechRef.current = "";
          voiceHeardRef.current = false;
          setAnswerText("");
          startVoiceRecognition();
          if (activeQs[0]) {
            speakQuestion(`Question 1: ${activeQs[0]}`);
          }
        }
      } else {
        await postLive({
          action: "ENGINEER_START",
          activeQuestionIndex: 0,
          liveDraftAnswer: "",
          isVideoActive: true,
        });
        if (questionsStarted && questions[0]) {
          startVoiceRecognition();
          speakQuestion(`Question 1: ${questions[0]}`);
        }
      }

      if (isClientWatching) {
        lastOfferedToClientRef.current = true;
        await createAndSendOffer();
      }
    } finally {
      setStartingAi(false);
    }
  };

  const uploadRecordingInChunks = useCallback(
    async (videoBlob: Blob): Promise<Response> => {
      const chunkSize = 1_800_000;
      const totalChunks = Math.max(1, Math.ceil(videoBlob.size / chunkSize));
      const uploadId = `iv_${token}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      let lastRes: Response | null = null;
      for (let i = 0; i < totalChunks; i += 1) {
        const slice = videoBlob.slice(i * chunkSize, (i + 1) * chunkSize);
        const recFd = new FormData();
        recFd.append("recordingOnly", "1");
        recFd.append("uploadId", uploadId);
        recFd.append("chunkIndex", String(i));
        recFd.append("totalChunks", String(totalChunks));
        recFd.append("recording", slice, `interview-${token}.webm`);
        lastRes = await fetch(`/api/interview/${token}`, { method: "POST", body: recFd });
        if (!lastRes.ok) break;
      }
      return lastRes!;
    },
    [token]
  );

  const finalizeAiInterview = async (finalTranscript: TranscriptEntry[]) => {
    if (submitting) return;
    stopVoiceRecognition();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSubmitting(true);
    setMediaNotice(null);
    try {
      let videoBlob: Blob | null = recordedBlobRef.current;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        const rec = recorderRef.current;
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
      }
      setIsRecordingVideo(false);
      if (chunksRef.current.length > 0) {
        videoBlob = new Blob(chunksRef.current, { type: "video/webm" });
        recordedBlobRef.current = videoBlob;
      }

      let finishRes: Response;
      let finishData: Record<string, any> = {};

      if (videoBlob && videoBlob.size > 0 && videoBlob.size <= 2_200_000) {
        const fd = new FormData();
        fd.append("completeAiInterview", "1");
        fd.append("transcriptJson", JSON.stringify(finalTranscript));
        fd.append("recording", videoBlob, `interview-${token}.webm`);
        finishRes = await fetch(`/api/interview/${token}`, {
          method: "POST",
          body: fd,
        });
        finishData = await finishRes.json().catch(() => ({}));
      } else {
        // Upload larger recording first via 1.8 MB chunks (bypasses edge body limits) so Drive URL is ready on completion
        let uploadedRecData: Record<string, any> | null = null;
        if (videoBlob && videoBlob.size > 0) {
          try {
            const recUp = await uploadRecordingInChunks(videoBlob);
            if (recUp.ok) {
              uploadedRecData = await recUp.json().catch(() => null);
            }
          } catch {
            // Proceed to save transcript even if video upload hit a transient error
          }
        }
        finishRes = await fetch(`/api/interview/${token}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            completeAiInterview: "1",
            transcriptJson: JSON.stringify(finalTranscript),
          }),
        });
        finishData = await finishRes.json().catch(() => ({}));
        if (uploadedRecData?.meta && !finishData?.meta?.driveFileUrl) {
          finishData = {
            ...finishData,
            meta: uploadedRecData.meta,
          };
        }
        if (uploadedRecData?.interview?.recordingUrl && finishData?.interview && !finishData.interview.recordingUrl) {
          finishData.interview.recordingUrl = uploadedRecData.interview.recordingUrl;
        }
      }

      // Extra safety fallback if direct multipart upload hit an edge limit
      if (!finishRes.ok) {
        const jsonRes = await fetch(`/api/interview/${token}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            completeAiInterview: "1",
            transcriptJson: JSON.stringify(finalTranscript),
          }),
        });
        const jsonData = await jsonRes.json().catch(() => ({}));
        if (jsonRes.ok) {
          finishRes = jsonRes;
          finishData = jsonData;
          if (videoBlob && videoBlob.size > 0) {
            try {
              const recUp = await uploadRecordingInChunks(videoBlob);
              if (recUp.ok) {
                const recData = await recUp.json().catch(() => ({}));
                if (recData?.interview?.recordingUrl) {
                  finishData = {
                    ...finishData,
                    interview: recData.interview,
                    meta: recData.meta || finishData.meta,
                  };
                }
              }
            } catch {
              // Transcript saved cleanly
            }
          }
        }
      }

      if (finishRes.ok) {
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
        screenStreamRef.current?.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
        pcRef.current?.close();
        pcRef.current = null;
        setCamEnabled(false);
        camEnabledRef.current = false;
        setMicEnabled(false);
        setMediaActive(false);

        setStatus("COMPLETED");
        setCompletedInfo({
          summary:
            finishData.interview?.aiSummary ||
            "AI Interview recording and voice transcript archived.",
          score: finishData.interview?.overallScore ?? 0,
          recordingUrl: finishData.interview?.recordingUrl ?? null,
          driveFileUrl: finishData.meta?.driveFileUrl ?? null,
          driveFileName: finishData.meta?.driveFileName ?? null,
          driveUploadStatus: finishData.meta?.driveUploadStatus ?? null,
          driveUploadError: finishData.meta?.driveUploadError ?? null,
        });
        return;
      }
      setMediaNotice(finishData?.error || "Failed to save interview. Please click Finish & Save Interview to retry.");
    } catch {
      setMediaNotice("Network error while saving interview. Please click Finish & Save Interview to retry.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextOrFinish = async () => {
    if (submitting || currentIdx >= questions.length) return;
    autoAdvancedIdxRef.current = currentIdx;
    const trimmedAnswer = answerText.trim();
    const resolvedAnswer =
      trimmedAnswer ||
      (voiceHeardRef.current
        ? "(Spoken voice response recorded in interview video)"
        : "(No voice response captured)");

    const entry: TranscriptEntry = {
      question: questions[currentIdx],
      answer: resolvedAnswer,
      timestamp: new Date().toISOString(),
    };
    const updatedTranscript = [...transcript, entry];
    setTranscript(updatedTranscript);
    questionFinalSpeechRef.current = "";
    voiceHeardRef.current = false;
    setAnswerText("");

    if (currentIdx + 1 < questions.length) {
      const nextIdx = currentIdx + 1;
      setCurrentIdx(nextIdx);
      setQuestionSecondsLeft(QUESTION_TIME_LIMIT_SEC);
      await postLive({
        action: "SYNC_STATE",
        activeQuestionIndex: nextIdx,
        liveDraftAnswer: "",
        completedTranscript: updatedTranscript,
      });
      if (!dictating) {
        startVoiceRecognition();
      }
      speakQuestion(`Question ${nextIdx + 1}: ${questions[nextIdx]}`);
      return;
    }

    // All questions answered — persist answers to DB & show the Finish button card
    stopVoiceRecognition();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    const doneIdx = questions.length;
    setCurrentIdx(doneIdx);
    setQuestionSecondsLeft(0);

    await postLive({
      action: "SYNC_STATE",
      activeQuestionIndex: doneIdx,
      liveDraftAnswer: "",
      completedTranscript: updatedTranscript,
    });
  };

  handleNextOrFinishRef.current = handleNextOrFinish;

  // 1-minute per-question countdown timer on engineer view (only after Client clicks Start Interview)
  useEffect(() => {
    if (viewerRole !== "candidate" || !started || !questionsStarted || status === "COMPLETED") {
      return;
    }
    if (currentIdx >= questions.length) return;

    autoAdvancedIdxRef.current = null;
    setQuestionSecondsLeft(QUESTION_TIME_LIMIT_SEC);

    const interval = setInterval(() => {
      setQuestionSecondsLeft((prev) => {
        if (prev <= 1) {
          if (autoAdvancedIdxRef.current !== currentIdx) {
            autoAdvancedIdxRef.current = currentIdx;
            setTimeout(() => {
              void handleNextOrFinishRef.current();
            }, 0);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [currentIdx, questions.length, questionsStarted, started, status, viewerRole]);

  // Shared Screen Share Controller for both Hiring Client and Engineer
  const stopLocalScreenShare = useCallback(async () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    localScreenSharingRef.current = false;
    setIsLocalScreenSharing(false);

    const cameraTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
    if (videoSenderRef.current) {
      await videoSenderRef.current.replaceTrack(cameraTrack).catch(() => {});
    }

    if (viewerRole === "candidate" && localVideoRef.current) {
      localVideoRef.current.srcObject = cameraTrack && localStreamRef.current ? localStreamRef.current : null;
    }

    if (viewerRole === "client") {
      await postLive({
        action: "SYNC_SCREEN",
        isScreenSharing: false,
        screenFrameDataUrl: null,
      });
      await createAndSendOffer();
    } else {
      await postLive({
        action: "SYNC_STATE",
        isScreenSharing: false,
        isVideoActive: camEnabledRef.current,
      });
      await createAndSendOffer();
    }
  }, [createAndSendOffer, postLive, viewerRole]);

  const toggleScreenShare = async () => {
    if (isLocalScreenSharing || screenStreamRef.current) {
      await stopLocalScreenShare();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      setMediaNotice("Screen sharing is not supported in this browser.");
      return;
    }

    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = screenStream;
      localScreenSharingRef.current = true;
      setIsLocalScreenSharing(true);

      screenTrack.onended = () => {
        void stopLocalScreenShare();
      };

      ensurePeerConnection();
      if (videoSenderRef.current) {
        await videoSenderRef.current.replaceTrack(screenTrack);
      }

      unlockRemoteAudioPlayback();

      if (viewerRole === "candidate") {
        setStarted(true);
        startedRef.current = true;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = screenStream;
          void localVideoRef.current.play().catch(() => {});
        }
        await postLive({
          action: "SYNC_STATE",
          isScreenSharing: true,
          isVideoActive: true,
        });
        await createAndSendOffer();
      } else {
        if (clientScreenPreviewRef.current) {
          clientScreenPreviewRef.current.srcObject = screenStream;
          void clientScreenPreviewRef.current.play().catch(() => {});
        }
        await postLive({
          action: "SYNC_SCREEN",
          isScreenSharing: true,
        });
        await createAndSendOffer();
      }
    } catch {
      setMediaNotice("Screen share permission cancelled or unavailable.");
    }
  };

  const toggleStageFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsTheaterFullscreen(false);
        return;
      }
      if (stageContainerRef.current?.requestFullscreen) {
        await stageContainerRef.current.requestFullscreen();
        setIsTheaterFullscreen(true);
        return;
      }
    } catch {
      // Fall back to CSS viewport fullscreen overlay
    }
    setIsTheaterFullscreen((prev) => !prev);
  };

  // Independent Camera & Voice toggles for both Hiring Client and Engineer
  const toggleCamera = async () => {
    unlockRemoteAudioPlayback();
    const nextCam = !camEnabled;
    if (!nextCam) {
      if (viewerRole === "candidate" && startedRef.current && interviewMode === "AI" && status !== "COMPLETED") {
        setMediaNotice("Camera must stay ON during the recorded AI Interview.");
        return;
      }
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      if (videoSenderRef.current && !localScreenSharingRef.current) {
        await videoSenderRef.current.replaceTrack(null).catch(() => {});
      }
      if (localVideoRef.current && !localScreenSharingRef.current) {
        localVideoRef.current.srcObject = null;
      }
      camEnabledRef.current = false;
      setCamEnabled(false);
      if (viewerRole === "candidate") {
        setMediaActive(micEnabled);
        await postLive({
          action: "SYNC_STATE",
          isVideoActive: localScreenSharingRef.current,
        });
      } else {
        await postLive({
          action: "SYNC_CLIENT_MEDIA",
          coHostActive: micEnabled,
          isVideoActive: false,
          videoFrameDataUrl: null,
        });
      }
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMediaNotice("Camera API is unavailable. Open the page over https:// or http://localhost.");
      return;
    }

    let camStream: MediaStream;
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    } catch (err) {
      const domErr = err as { name?: string; message?: string } | undefined;
      const errName = domErr?.name || "Error";
      if (errName === "NotReadableError" || errName === "AbortError" || errName === "TrackStartError") {
        setMediaNotice(
          "Camera is already in use by another tab or app on this device (if testing both Client & Engineer tabs on the same PC, turn Camera Off in the other tab first)."
        );
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setMediaNotice("No camera device was found on this computer.");
      } else if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setMediaNotice(
          "Camera permission is blocked. Click the site settings icon in Chrome's address bar and set Camera to Allow."
        );
      } else {
        setMediaNotice(`Could not access camera (${errName}${domErr?.message ? `: ${domErr.message}` : ""}).`);
      }
      return;
    }

    try {
      setMediaNotice(null);
      const camTrack = camStream.getVideoTracks()[0];
      if (!camTrack) return;

      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      localStreamRef.current.addTrack(camTrack);

      if (localVideoRef.current && !localScreenSharingRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
        void localVideoRef.current.play().catch(() => {});
      }

      ensurePeerConnection();
      if (!localScreenSharingRef.current && videoSenderRef.current) {
        await videoSenderRef.current.replaceTrack(camTrack);
      }

      camEnabledRef.current = true;
      setCamEnabled(true);
      if (viewerRole === "candidate") {
        setMediaActive(true);
        if (startedRef.current) {
          await postLive({
            action: "SYNC_STATE",
            isVideoActive: true,
          });
        }
      } else {
        await postLive({
          action: "SYNC_CLIENT_MEDIA",
          coHostActive: true,
          isVideoActive: true,
        });
      }
      await createAndSendOffer();
    } catch {
      // Camera captured locally even if peer signaling is still connecting
    }
  };

  const toggleVoice = async () => {
    unlockRemoteAudioPlayback();
    const nextMic = !micEnabled;
    if (!nextMic) {
      if (viewerRole === "candidate" && startedRef.current && interviewMode === "AI" && status !== "COMPLETED") {
        setMediaNotice("Voice (Microphone) must stay ON during the AI Interview.");
        return;
      }
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      if (audioSenderRef.current) {
        await audioSenderRef.current.replaceTrack(null).catch(() => {});
      }
      setMicEnabled(false);
      if (viewerRole === "candidate") {
        setMediaActive(camEnabled);
      } else {
        await postLive({
          action: "SYNC_CLIENT_MEDIA",
          coHostActive: camEnabled,
        });
      }
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMediaNotice("Microphone is not available in this browser.");
      return;
    }

    let micStream: MediaStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (err) {
      const domErr = err as { name?: string; message?: string } | undefined;
      const errName = domErr?.name || "Error";
      if (errName === "NotReadableError" || errName === "AbortError" || errName === "TrackStartError") {
        setMediaNotice("Microphone is in use by another tab or application on this device.");
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setMediaNotice("No microphone device was found on this computer.");
      } else if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        setMediaNotice("Microphone permission is blocked. Allow Microphone in your browser site settings.");
      } else {
        setMediaNotice(`Could not access microphone (${errName}).`);
      }
      return;
    }

    try {
      setMediaNotice(null);
      const micTrack = micStream.getAudioTracks()[0];
      if (!micTrack) return;

      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream();
      }
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      localStreamRef.current.addTrack(micTrack);

      ensurePeerConnection();
      if (audioSenderRef.current) {
        await audioSenderRef.current.replaceTrack(micTrack);
      }

      setMicEnabled(true);
      if (viewerRole === "candidate") {
        setMediaActive(true);
      } else {
        await postLive({
          action: "SYNC_CLIENT_MEDIA",
          coHostActive: true,
        });
      }
      await createAndSendOffer();
    } catch {
      // Microphone captured locally even if peer signaling is still connecting
    }
  };

  // Hiring Client: Send live follow-up question right into the active interview
  const handleAskLiveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = liveQuestionInput.trim();
    if (!q) return;
    setSendingQuestion(true);
    setClientQuestionFeedback(null);
    try {
      const res = await postLive({
        action: "ASK_LIVE_QUESTION",
        question: q,
      });
      if (res && res.ok) {
        const data = await res.json();
        if (Array.isArray(data.questions)) {
          setQuestions(data.questions);
        }
        setLiveQuestionInput("");
        setClientQuestionFeedback("Live question queued for the engineer & AI prompt.");
        setTimeout(() => setClientQuestionFeedback(null), 4000);
      } else {
        setClientQuestionFeedback("Failed to send live question.");
      }
    } finally {
      setSendingQuestion(false);
    }
  };

  // Hiring Client: Reveal timed AI questions to the engineer & start the interview Q&A phase
  const handleClientStartQuestions = async () => {
    if (startingQuestions || questionsStarted) return;
    setStartingQuestions(true);
    try {
      const res = await postLive({ action: "START_QUESTIONS" });
      if (res && res.ok) {
        setQuestionsStarted(true);
        prevQuestionsStartedRef.current = true;
        setStatus("IN_PROGRESS");
        setMediaNotice(null);
      } else {
        setMediaNotice("Unable to start interview questions. Please retry.");
      }
    } finally {
      setStartingQuestions(false);
    }
  };

  // Hiring Client: End & complete the live interview call
  const handleClientEndCall = async () => {
    if (endingCall) return;
    setEndingCall(true);
    try {
      const res = await postLive({ action: "CLIENT_END_CALL" });
      if (res && res.ok) {
        const data = await res.json();
        if (Array.isArray(data.transcript)) {
          setTranscript(data.transcript);
        }
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
        screenStreamRef.current?.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
        pcRef.current?.close();
        pcRef.current = null;
        setCamEnabled(false);
        camEnabledRef.current = false;
        setMicEnabled(false);
        setIsLocalScreenSharing(false);
        localScreenSharingRef.current = false;

        setStatus("COMPLETED");
        setCompletedInfo({
          summary: data.interview?.aiSummary || "Interview completed and archived.",
          score: data.interview?.overallScore ?? 0,
          recordingUrl: data.interview?.recordingUrl ?? null,
        });
      } else {
        setMediaNotice("Unable to complete interview call. Please try again.");
      }
    } finally {
      setEndingCall(false);
    }
  };

  // Completed State View (shared nicely for both Client and Engineer)
  if (status === "COMPLETED" && completedInfo) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-8 shadow-lg space-y-6">
        <div className="text-center space-y-3">
          <div className="mx-auto h-14 w-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="font-heading text-2xl font-extrabold text-[#0A0F1A]">
            Interview Completed &amp; Archived
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {completedInfo.summary.replace(/\s*\(Score:\s*\d+\/100\)/gi, "")}
          </p>
        </div>

        {viewerRole === "client" && completedInfo.recordingUrl && (
          <video
            controls
            src={completedInfo.recordingUrl}
            className="w-full rounded-xl border border-slate-200 bg-black"
          />
        )}

        {(completedInfo.driveFileName || completedInfo.recordingUrl) && (
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[#0A0F1A]">
                Recorded Interview Video File:{" "}
                <span className="font-mono text-[#1D4ED8]">
                  {completedInfo.driveFileName || `${profileCode}-${companyName}.webm`}
                </span>
              </div>
              {completedInfo.driveUploadStatus === "UPLOADED" ? (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  Saved in Google Drive ✓
                </span>
              ) : (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                  {completedInfo.driveUploadStatus === "NEEDS_FOLDER_ID"
                    ? "Drive Folder Not Set"
                    : completedInfo.driveUploadStatus === "NEEDS_DRIVE_CREDENTIALS"
                      ? "Saved Locally · Awaiting Drive Credentials"
                      : completedInfo.driveUploadStatus || "Archived"}
                </span>
              )}
            </div>
            {completedInfo.driveUploadError && (
              <div className="text-[11px] text-amber-800">{completedInfo.driveUploadError}</div>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {completedInfo.driveFileUrl && (
                <a
                  href={completedInfo.driveFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-1.5 font-bold text-white hover:bg-[#0A192F]"
                >
                  Open Video in Google Drive →
                </a>
              )}
              {viewerRole === "client" && completedInfo.recordingUrl && (
                <a
                  href={`${completedInfo.recordingUrl}?download=1`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#0A192F] bg-white px-4 py-1.5 font-bold text-[#0A192F] hover:bg-slate-100"
                >
                  Download Video Copy
                </a>
              )}
              {viewerRole === "client" &&
                completedInfo.recordingUrl &&
                !completedInfo.driveFileUrl && (
                  <button
                    type="button"
                    disabled={retryingDrive}
                    onClick={async () => {
                      setRetryingDrive(true);
                      try {
                        const res = await fetch(`/api/interview/${token}/retry-drive`, {
                          method: "POST",
                        });
                        const data = await res.json();
                        if (res.ok && data.meta) {
                          setCompletedInfo((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  driveFileUrl: data.meta.driveFileUrl,
                                  driveFileName: data.meta.driveFileName,
                                  driveUploadStatus: data.meta.driveUploadStatus,
                                  driveUploadError: null,
                                }
                              : prev
                          );
                        } else if (data?.error) {
                          setCompletedInfo((prev) =>
                            prev ? { ...prev, driveUploadError: data.error } : prev
                          );
                        }
                      } finally {
                        setRetryingDrive(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#1D4ED8] bg-white px-4 py-1.5 font-bold text-[#1D4ED8] hover:bg-sky-50 disabled:opacity-50"
                  >
                    {retryingDrive ? "Uploading to Drive..." : "Upload Recording to Google Drive"}
                  </button>
                )}
            </div>
          </div>
        )}

        {transcript.length > 0 && (
          <div className="space-y-2.5 text-left border-t border-slate-100 pt-5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Recorded Q&amp;A Transcript ({transcript.length})
            </div>
            {transcript.map((item, i) => (
              <div key={i} className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5 text-xs space-y-1">
                <div className="font-bold text-[#0A192F]">
                  Q{i + 1}: {item.question}
                </div>
                <div className="text-slate-700">{item.answer}</div>
                {item.aiEvaluation && (
                  <div className="text-[11px] font-medium text-[#1D4ED8] pt-0.5">
                    {item.aiEvaluation.replace(/\s*\(\d+\/100\)/g, "")}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 flex justify-center">
          <Link
            href={viewerRole === "client" ? "/portal" : "/engineer"}
            className="rounded-full bg-[#0A192F] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#1E3A8A]"
          >
            {viewerRole === "client"
              ? "Return to Client Portal →"
              : "Return to Employer Portal →"}
          </Link>
        </div>
      </div>
    );
  }

  // ============================================================================
  // HIRING CLIENT VIEW: WATCH LIVE + CO-INTERVIEW + ASK LIVE QUESTIONS
  // ============================================================================
  if (viewerRole === "client") {
    const activeQuestionText =
      questions[liveQuestionIndex] || questions[questions.length - 1] || "Waiting for question...";

    return (
      <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-7">
        {/* Left: Live Broadcast Feed from Engineer */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-[#0A0F1A] text-white overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-sky-300">
                <Eye className="h-4 w-4" />
                Live Broadcast — {profileCode}
              </span>
              <div className="flex items-center gap-2">
                {isEngineerScreenSharing && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2.5 py-0.5 text-[10px] font-bold text-sky-300">
                    <MonitorUp className="h-3 w-3" /> SCREEN SHARE
                  </span>
                )}
                {isEngineerOnline ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[11px] font-bold text-rose-300">
                    <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                    ENGINEER LIVE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                    WAITING FOR ENGINEER
                  </span>
                )}
              </div>
            </div>

            <div
              ref={stageContainerRef}
              className={`bg-[#0A192F] relative flex items-center justify-center ${
                isTheaterFullscreen ? "fixed inset-0 z-50 w-screen h-screen" : "aspect-video"
              }`}
            >
              <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />
              <video
                ref={remoteVideoRef}
                autoPlay
                muted
                playsInline
                className={`h-full w-full ${
                  isEngineerScreenSharing || isTheaterFullscreen ? "object-contain bg-black" : "object-cover"
                } ${remoteStreamActive && isEngineerVideoActive ? "block" : "hidden"}`}
              />
              {!remoteStreamActive && isEngineerVideoActive && liveFrameDataUrl && isEngineerOnline && (
                <img
                  src={liveFrameDataUrl}
                  alt="Live candidate feed"
                  className={`h-full w-full ${
                    isEngineerScreenSharing || isTheaterFullscreen ? "object-contain bg-black" : "object-cover"
                  }`}
                />
              )}
              <button
                type="button"
                onClick={() => void toggleStageFullscreen()}
                title={isTheaterFullscreen ? "Exit full screen" : "Full screen"}
                className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 rounded-lg bg-black/65 hover:bg-black/85 px-2.5 py-1.5 text-[11px] font-semibold text-white transition"
              >
                {isTheaterFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" /> Exit
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" /> Full Screen
                  </>
                )}
              </button>
              {(!isEngineerVideoActive || (!remoteStreamActive && !liveFrameDataUrl) || !isEngineerOnline) && (
                <div className="text-center p-6 space-y-2.5">
                  <div className="mx-auto h-14 w-14 rounded-full bg-white/10 flex items-center justify-center">
                    <Video className="h-7 w-7 text-sky-300" />
                  </div>
                  <div className="text-xs font-medium text-slate-200">
                    {isEngineerOnline
                      ? "Transcript Capture Active"
                      : "Waiting for the engineer to start their interview session..."}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Live camera, screen share, audio, and real-time responses will appear here automatically.
                  </div>
                </div>
              )}

              {speakerBlocked && (
                <button
                  type="button"
                  onClick={unlockRemoteAudioPlayback}
                  className="absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white shadow transition"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Enable Speaker Audio
                </button>
              )}

              {/* Local Client Camera PiP when camera enabled */}
              <div
                className={`absolute bottom-3 right-3 w-32 aspect-video rounded-lg overflow-hidden border-2 border-sky-400 bg-black shadow-lg ${
                  camEnabled ? "block" : "hidden"
                }`}
              >
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-full w-full object-cover"
                />
              </div>
              {/* Local Client Shared Screen Preview PiP when sharing */}
              <div
                className={`absolute bottom-3 left-3 w-36 aspect-video rounded-lg overflow-hidden border-2 border-emerald-400 bg-black shadow-lg ${
                  isLocalScreenSharing ? "block" : "hidden"
                }`}
              >
                <video
                  ref={clientScreenPreviewRef}
                  autoPlay
                  muted
                  playsInline
                  className="h-full w-full object-contain"
                />
                <span className="absolute top-1 left-1 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
                  YOUR SCREEN
                </span>
              </div>
            </div>

            <div className="p-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 text-xs">
              <div>
                <div className="font-semibold text-white">
                  {profileCode} — {roleTitle}
                </div>
                <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                  <span>Status: {status === "IN_PROGRESS" ? "Interview In Progress" : status}</span>
                  {remoteVoiceActive && (
                    <span className="text-emerald-300 font-semibold">· Receiving Audio</span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleScreenShare()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                    isLocalScreenSharing
                      ? "bg-amber-600 text-white hover:bg-amber-700"
                      : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {isLocalScreenSharing ? (
                    <>
                      <MonitorOff className="h-3.5 w-3.5" /> Stop Screen Share
                    </>
                  ) : (
                    <>
                      <MonitorUp className="h-3.5 w-3.5" /> Share Screen
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleCamera()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                    camEnabled
                      ? "bg-[#1D4ED8] text-white hover:bg-sky-600"
                      : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {camEnabled ? (
                    <>
                      <Video className="h-3.5 w-3.5" /> Camera On
                    </>
                  ) : (
                    <>
                      <VideoOff className="h-3.5 w-3.5" /> Open Camera
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleVoice()}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                    micEnabled
                      ? "bg-emerald-600 text-white hover:bg-emerald-700"
                      : "bg-white/15 text-white hover:bg-white/25"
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
                {!questionsStarted && (
                  <button
                    type="button"
                    disabled={startingQuestions}
                    onClick={() => void handleClientStartQuestions()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {startingQuestions ? "Starting..." : "Start Interview"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={endingCall}
                  onClick={() => void handleClientEndCall()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 transition"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {endingCall ? "Ending Call..." : "Done — End Call"}
                </button>
              </div>
            </div>
          </div>

          {mediaNotice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {mediaNotice}
            </div>
          )}

          {/* Ask Live Follow-Up Question Card */}
          <form
            onSubmit={handleAskLiveQuestion}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[#0A192F]">
              <MessageSquarePlus className="h-4 w-4 text-[#1D4ED8]" />
              Ask a Live Question During This Interview
            </div>
            <p className="text-[11px] text-slate-500">
              Send a custom question directly into the engineer&apos;s active session. The AI Interviewer will queue and read it aloud to the engineer.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={liveQuestionInput}
                onChange={(e) => setLiveQuestionInput(e.target.value)}
                placeholder="e.g. How did you handle database failover in your last production release?"
                className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs focus:border-[#0A192F] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingQuestion || !liveQuestionInput.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A192F] px-4 py-2 text-xs font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {sendingQuestion ? "Sending..." : "Ask Live"}
              </button>
            </div>
            {clientQuestionFeedback && (
              <div className="text-[11px] font-semibold text-emerald-700">
                {clientQuestionFeedback}
              </div>
            )}
          </form>
        </div>

        {/* Right: Live Active Response + Question Queue & Transcript */}
        <div className="lg:col-span-6 space-y-5">
          {/* Currently Active Question & Live Draft Stream */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-[#1D4ED8]">
                {!questionsStarted
                  ? `Pre-Interview Call Active (${questions.length} Queued Question(s))`
                  : liveQuestionIndex >= questions.length && questions.length > 0
                    ? `All ${questions.length} AI Questions Answered · Live Call Active`
                    : `Active Question (${Math.min(liveQuestionIndex + 1, questions.length)} of ${questions.length})`}
              </span>
              <span className="text-slate-500">
                {!questionsStarted
                  ? "Engineer cannot see questions yet"
                  : liveQuestionIndex >= questions.length && questions.length > 0
                    ? "Click Done — End Call when finished"
                    : isEngineerOnline
                      ? "Live typing & speech synced"
                      : "Awaiting engineer answer"}
              </span>
            </div>

            {!questionsStarted && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
                <span>
                  Talk with the engineer using Camera &amp; Mic first. Click <strong>Start Interview</strong> when you are ready for the timed questions to appear on the engineer&apos;s screen.
                </span>
                <button
                  type="button"
                  disabled={startingQuestions}
                  onClick={() => void handleClientStartQuestions()}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {startingQuestions ? "Starting..." : "Start Interview"}
                </button>
              </div>
            )}

            <div className="rounded-xl bg-[#0A192F] p-4 text-white text-sm font-semibold leading-snug">
              {activeQuestionText}
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 min-h-[110px] space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Engineer&apos;s Live Response Stream
              </div>
              <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                {liveDraftAnswer
                  ? liveDraftAnswer
                  : isEngineerOnline
                  ? "Engineer is speaking or composing response..."
                  : "No live response yet."}
              </p>
            </div>
          </div>

          {/* Questions & Submitted Answers Feed */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Interview Questions &amp; Live Answers ({transcript.length}/{questions.length})
              </h3>
            </div>
            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {questions.map((q, idx) => {
                const answered = transcript[idx];
                const isCurrent = isEngineerOnline && idx === liveQuestionIndex;
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
                      isCurrent
                        ? "border-[#1D4ED8] bg-sky-50/40"
                        : answered
                        ? "border-emerald-200 bg-emerald-50/30"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0A192F]">Question {idx + 1}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          answered
                            ? "bg-emerald-100 text-emerald-800"
                            : isCurrent
                            ? "bg-sky-100 text-[#1D4ED8]"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {answered ? "Answered" : isCurrent ? "Live Now" : "Queued"}
                      </span>
                    </div>
                    <div className="font-medium text-slate-800">{q}</div>
                    {answered && (
                      <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-slate-700">
                        {answered.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // ENGINEER / CANDIDATE INTERVIEW ROOM VIEW
  // ============================================================================
  const showClientPrimary =
    (remoteStreamActive && (isClientVideoActive || isClientScreenSharing)) ||
    (isClientScreenSharing && Boolean(clientScreenFrameDataUrl)) ||
    (isClientVideoActive && Boolean(clientVideoFrameDataUrl));

  return (
    <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Left: Video/AI Stage (Hiring Client fills stage when live/sharing; Full-Screen capable) */}
      <div className="lg:col-span-6 space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-[#0A0F1A] text-white overflow-hidden shadow-lg">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-300">
              <Bot className="h-4 w-4" />
              {showClientPrimary
                ? isClientScreenSharing
                  ? `${companyName} — Live Shared Screen`
                  : `${companyName} — Live Interviewer`
                : "Via Codos AI Interviewer"}
            </span>
            <div className="flex items-center gap-2">
              {isClientWatching && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <Eye className="h-3 w-3" /> Client Live
                </span>
              )}
              {mediaActive && (
                <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                  <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" /> REC
                </span>
              )}
            </div>
          </div>

          <div
            ref={stageContainerRef}
            className={`bg-[#0A192F] relative flex items-center justify-center ${
              isTheaterFullscreen ? "fixed inset-0 z-50 w-screen h-screen" : "aspect-video"
            }`}
          >
            <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />
            {isRecordingVideo && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/90 px-2.5 py-1 text-[10px] font-bold text-white absolute top-3 left-3 z-20 shadow">
                <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                REC ● VIDEO + VOICE
              </span>
            )}
            {/* Hiring Client Primary Full Stage (WebRTC live feed or live screen/camera fallback) */}
            <video
              ref={remoteVideoRef}
              autoPlay
              muted
              playsInline
              className={`h-full w-full ${
                isClientScreenSharing ? "object-contain bg-black" : "object-cover bg-black"
              } ${remoteStreamActive && (isClientVideoActive || isClientScreenSharing) ? "block" : "hidden"}`}
            />
            {!(remoteStreamActive && (isClientVideoActive || isClientScreenSharing)) &&
              isClientScreenSharing &&
              clientScreenFrameDataUrl && (
                <img
                  src={clientScreenFrameDataUrl}
                  alt="Hiring client live screen share"
                  className="h-full w-full object-contain bg-black"
                />
              )}
            {!(remoteStreamActive && (isClientVideoActive || isClientScreenSharing)) &&
              !isClientScreenSharing &&
              isClientVideoActive &&
              clientVideoFrameDataUrl && (
                <img
                  src={clientVideoFrameDataUrl}
                  alt="Hiring client live camera"
                  className="h-full w-full object-cover bg-black"
                />
              )}
            {speakerBlocked && (
              <button
                type="button"
                onClick={unlockRemoteAudioPlayback}
                className="absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white shadow transition"
              >
                <Volume2 className="h-3.5 w-3.5" /> Enable Speaker Audio
              </button>
            )}

            {/* Engineer Local Feed: full stage when client isn't presenting video/screen, OR corner PiP when client IS live */}
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={
                showClientPrimary
                  ? `absolute bottom-3 right-3 w-28 aspect-video rounded-lg border-2 border-sky-400 bg-black object-cover shadow-lg z-10 ${
                      camEnabled || isLocalScreenSharing ? "block" : "hidden"
                    }`
                  : `h-full w-full ${
                      isLocalScreenSharing ? "object-contain bg-black" : "object-cover"
                    } ${camEnabled || isLocalScreenSharing ? "block" : "hidden"}`
              }
            />

            {!showClientPrimary && !camEnabled && !isLocalScreenSharing && (
              <div className="text-center p-6 space-y-2">
                <div className="mx-auto h-14 w-14 rounded-full bg-white/10 flex items-center justify-center">
                  <Video className="h-7 w-7 text-sky-300" />
                </div>
                <div className="text-xs text-slate-300">
                  {started
                    ? "Transcript Capture Active"
                    : "Camera & Microphone will initialize when you start"}
                </div>
              </div>
            )}

            {/* Full Screen Expand Button */}
            {(showClientPrimary || camEnabled || isLocalScreenSharing) && (
              <button
                type="button"
                onClick={() => void toggleStageFullscreen()}
                title={isTheaterFullscreen ? "Exit full screen" : "Full screen client feed"}
                className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 rounded-lg bg-black/70 hover:bg-black/90 px-2.5 py-1.5 text-[11px] font-semibold text-white transition"
              >
                {isTheaterFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" /> Exit Full Screen
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" /> Full Screen
                  </>
                )}
              </button>
            )}
          </div>

          <div className="p-4 text-xs text-slate-300 space-y-2.5">
            <div className="space-y-1">
              <div>
                <strong>Profile:</strong> {profileCode} — {roleTitle}
              </div>
              <div>
                <strong>Hiring Client:</strong> {companyName}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isClientWatching && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-emerald-300 font-medium">
                  <UserCheck className="h-3.5 w-3.5" />
                  {clientCoHostActive
                    ? "Hiring Client on live mic/cam"
                    : "Hiring Client watching live"}
                </span>
              )}
              {status !== "COMPLETED" && (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleCamera()}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                      camEnabled
                        ? "bg-[#1D4ED8] text-white hover:bg-sky-600"
                        : "bg-white/15 text-white hover:bg-white/25"
                    }`}
                  >
                    {camEnabled ? (
                      <>
                        <Video className="h-3.5 w-3.5" /> Camera On
                      </>
                    ) : (
                      <>
                        <VideoOff className="h-3.5 w-3.5" /> Open Camera
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleVoice()}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                      micEnabled
                        ? "bg-emerald-600 text-white hover:bg-emerald-700"
                        : "bg-white/15 text-white hover:bg-white/25"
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
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                      isLocalScreenSharing
                        ? "bg-amber-600 text-white hover:bg-amber-700"
                        : "bg-white/15 text-white hover:bg-white/25"
                    }`}
                  >
                    {isLocalScreenSharing ? (
                      <>
                        <MonitorOff className="h-3.5 w-3.5" /> Stop Sharing Screen
                      </>
                    ) : (
                      <>
                        <MonitorUp className="h-3.5 w-3.5" /> Share My Screen
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {mediaNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {mediaNotice}
          </div>
        )}

        {newQuestionToast && (
          <div className="rounded-xl border border-sky-300 bg-sky-50 p-3.5 text-xs font-semibold text-[#0A192F] shadow-sm">
            {newQuestionToast}
          </div>
        )}
      </div>

      {/* Right: Interactive AI Questions & Response Capture */}
      <div className="lg:col-span-6">
        {!started ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm space-y-5">
            <h2 className="font-heading text-2xl font-bold text-[#0A0F1A]">
              {interviewMode === "AI"
                ? "AI Timed Voice & Video Interview Room"
                : "Join Your Live Client & AI Interview Room"}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Before clicking <strong>Start Interview</strong>, you must turn{" "}
              <strong>ON both Camera and Voice (Microphone)</strong>. Each question gives{" "}
              <strong>1 minute (01:00)</strong> to answer using your voice while your video is
              recorded and archived to Google Drive for <strong>{companyName}</strong>.
            </p>

            {/* Mandatory Camera + Voice Pre-Check */}
            <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#0A192F]">
                Step 1 · Turn On Both Camera &amp; Voice (Mandatory)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 font-semibold ${
                    camEnabled
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {camEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                    Camera: {camEnabled ? "ON ✓" : "OFF (Required)"}
                  </span>
                </div>
                <div
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 font-semibold ${
                    micEnabled
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-800"
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                    Voice: {micEnabled ? "ON ✓" : "OFF (Required)"}
                  </span>
                  {micEnabled && (
                    <span
                      className="inline-block h-2 rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${Math.max(6, Math.min(28, Math.round(micLevel / 3)))}px` }}
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void enableMandatoryCameraAndVoice()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A192F] transition"
                >
                  <Video className="h-3.5 w-3.5" />
                  <Mic className="h-3.5 w-3.5" />
                  {camEnabled && micEnabled
                    ? "Camera & Voice Ready ✓"
                    : "Turn On Camera & Voice"}
                </button>
              </div>
            </div>

            {(!camEnabled || !micEnabled) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-900">
                <strong>Start Interview Locked:</strong> Turn ON both Camera and Voice above before you can click Start Interview.
              </div>
            )}

            <button
              type="button"
              disabled={!camEnabled || !micEnabled || startingAi}
              onClick={() => void startSession()}
              className="inline-flex items-center gap-2 rounded-full bg-[#0A192F] px-6 py-3 text-sm font-bold text-white hover:bg-[#1E3A8A] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed transition"
            >
              <Play className="h-4 w-4" />
              {startingAi ? "Starting Interview & Recording..." : "Start Interview"}
            </button>
          </div>
        ) : !questionsStarted ? (
          <div className="rounded-2xl border border-sky-200 bg-white p-7 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-[#1D4ED8]">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                Live Camera &amp; Mic Call Connected
              </span>
              <span className="text-xs text-slate-500">
                Waiting for client to start Q&amp;A
              </span>
            </div>

            <div className="rounded-xl bg-[#0A192F] p-5 text-white space-y-1.5">
              <h3 className="font-heading text-lg font-bold">
                Communicate Live with {companyName}
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed">
                Your microphone and camera are ready — you can speak directly with the hiring client now using the camera, voice, and screen-share controls on the left. Timed AI interview questions will appear here as soon as the client clicks <strong>Start Interview</strong>.
              </p>
            </div>
          </div>
        ) : currentIdx >= questions.length ? (
          <div className="rounded-2xl border border-emerald-200 bg-white p-7 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                Live Client &amp; Engineer Call Active
              </span>
              <span className="text-xs text-slate-500">
                {transcript.length} question(s) answered
              </span>
            </div>

            <div className="rounded-xl bg-[#0A192F] p-5 text-white space-y-1.5">
              <h3 className="font-heading text-lg font-bold">
                All AI Questions Answered
              </h3>
              <p className="text-xs text-slate-200 leading-relaxed">
                {interviewMode === "AI"
                  ? "Review your saved responses below and click Finish & Submit Interview to save your recorded video to Google Drive and complete your AI Interview."
                  : `Your Q&A responses are saved. Keep your camera, voice, or screen share active to continue speaking with ${companyName}, or click Finish & Submit Interview when ready.`}
              </p>
            </div>

            {transcript.length > 0 && (
              <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Saved Responses ({transcript.length})
                </div>
                {transcript.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-xs space-y-1"
                  >
                    <div className="font-bold text-[#0A192F]">
                      Q{idx + 1}: {item.question}
                    </div>
                    <div className="text-slate-700">{item.answer}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void finalizeAiInterview(transcript)}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-700 px-6 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 shadow-sm transition"
              >
                <CheckCircle2 className="h-4 w-4" />
                {submitting ? "Saving Recording & Finishing..." : "Finish & Submit Interview"}
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#1D4ED8]">
              <div className="flex items-center gap-2.5">
                <span>
                  Question {currentIdx + 1}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums transition ${
                    questionSecondsLeft <= 15
                      ? "bg-rose-100 text-rose-700 animate-pulse"
                      : "bg-sky-50 text-[#0A192F] border border-sky-200"
                  }`}
                >
                  <Clock className="h-3 w-3" />
                  {String(Math.floor(questionSecondsLeft / 60)).padStart(2, "0")}:
                  {String(questionSecondsLeft % 60).padStart(2, "0")}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={toggleVoiceDictation}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                    dictating
                      ? "bg-rose-100 text-rose-700"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <Mic className="h-3 w-3" />
                  {dictating ? "Stop Voice-to-Text" : "Dictate Answer"}
                </button>
                <button
                  type="button"
                  onClick={() => speakQuestion(questions[currentIdx])}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Replay Voice Prompt
                </button>
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full transition-all duration-1000 ease-linear ${
                  questionSecondsLeft <= 15 ? "bg-rose-500" : "bg-[#1D4ED8]"
                }`}
                style={{
                  width: `${Math.max(0, Math.min(100, (questionSecondsLeft / QUESTION_TIME_LIMIT_SEC) * 100))}%`,
                }}
              />
            </div>

            <div className="rounded-xl bg-[#0A192F] p-5 text-white">
              <p className="font-heading text-lg font-bold leading-snug">
                {questions[currentIdx]}
              </p>
            </div>

            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-[#0A0F1A] mb-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      dictating || micEnabled ? "bg-rose-600 animate-pulse" : "bg-slate-400"
                    }`}
                  />
                  Voice Answer Capture (Live Recording &amp; Speech-to-Text)
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                  <Mic className="h-3 w-3" />
                  {dictating
                    ? "Listening to your voice answer..."
                    : speechSupported
                      ? "Mic recording active"
                      : "Speak aloud (audio recorded)"}
                </span>
              </label>
              <textarea
                rows={5}
                value={answerText}
                readOnly={interviewMode === "AI" && speechSupported}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder={
                  interviewMode === "AI" && speechSupported
                    ? "Speak your answer aloud using your microphone — your spoken words appear here live as you speak..."
                    : "Your voice is being recorded on video. Speak clearly (optional notes allowed if speech-to-text is unavailable in this browser)..."
                }
                className={`w-full rounded-xl border border-slate-300 px-4 py-3 text-sm focus:border-[#0A192F] focus:outline-none ${
                  interviewMode === "AI" && speechSupported ? "bg-[#F8FAFC] text-slate-800" : "bg-white"
                }`}
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">
                {transcript.length} question(s) answered
              </span>
              <button
                type="button"
                disabled={submitting}
                onClick={handleNextOrFinish}
                className="inline-flex items-center gap-2 rounded-full bg-[#0A192F] px-6 py-3 text-sm font-bold text-white hover:bg-[#1E3A8A] disabled:opacity-50"
              >
                {currentIdx + 1 < questions.length ? (
                  <>
                    Save &amp; Next Question <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    <ArrowRight className="h-4 w-4" />
                    Save Answer &amp; Review to Finish
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "../../../../shims/next-server";
import { prisma } from "../../../../next-lib/prisma";
import { getClientSession, getEngineerSession } from "../../../../next-lib/auth";

async function synthesizeWindowsSpeechWav(text: string): Promise<Buffer | null> {
  if (process.platform !== "win32") return null;

  const tmpPath = path.join(os.tmpdir(), `vc-tts-${crypto.randomUUID()}.wav`);
  const psScript = [
    "$t = [Console]::In.ReadToEnd()",
    "Add-Type -AssemblyName System.Speech",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    "$s.Rate = 0",
    `$s.SetOutputToWaveFile('${tmpPath.replace(/'/g, "''")}')`,
    "$s.Speak($t)",
    "$s.Dispose()",
  ].join("; ");

  try {
    const res = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      {
        input: text,
        encoding: "utf8",
        timeout: 12000,
      }
    );
    if (res.status !== 0) return null;
    const wavBuf = await fs.readFile(tmpPath);
    return wavBuf.length > 44 ? wavBuf : null;
  } catch {
    return null;
  } finally {
    await fs.unlink(tmpPath).catch(() => {});
  }
}

async function synthesizeFallbackHttpMp3(text: string): Promise<Buffer | null> {
  try {
    const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
      text.slice(0, 200)
    )}&tl=en&client=tw-ob`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return arr.byteLength > 100 ? Buffer.from(arr) : null;
  } catch {
    return null;
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const [clientSession, engineerSession] = await Promise.all([
    getClientSession(),
    getEngineerSession(),
  ]);

  if (!clientSession && !engineerSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const session = await prisma.aiInterviewSession.findUnique({
    where: { token },
    select: {
      pipelineRequest: { select: { clientId: true, talentId: true } },
    },
  });

  if (!session) {
    return NextResponse.json({ error: "Interview room not found." }, { status: 404 });
  }

  const authorized =
    (clientSession && clientSession.clientId === session.pipelineRequest.clientId) ||
    (engineerSession && engineerSession.talentId === session.pipelineRequest.talentId);

  if (!authorized) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as { text?: string };
  const cleanText = String(body.text || "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, 500);

  if (!cleanText) {
    return NextResponse.json({ error: "Text is required." }, { status: 400 });
  }

  const wavBuf = await synthesizeWindowsSpeechWav(cleanText);
  if (wavBuf) {
    return new NextResponse(new Uint8Array(wavBuf), {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
      },
    });
  }

  const mp3Buf = await synthesizeFallbackHttpMp3(cleanText);
  if (mp3Buf) {
    return new NextResponse(new Uint8Array(mp3Buf), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json(
    { error: "Server TTS unavailable." },
    { status: 503 }
  );
}


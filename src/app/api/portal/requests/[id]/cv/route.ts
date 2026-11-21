import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientSession, hasAdminRole } from "@/lib/auth";
import { safeJsonParse } from "@/lib/sanitize";
import { resolveUploadStorageDir } from "@/lib/security";
import {
  generateAnonymizedCustomCvPdf,
  type CustomCvDossierData,
} from "@/lib/custom-cv-pdf";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const [adminSession, clientSession] = await Promise.all([
    getAdminSession(),
    getClientSession(),
  ]);

  const isAllowedAdmin =
    Boolean(adminSession) && hasAdminRole(adminSession, ["SUPER_ADMIN", "RECRUITER"]);

  const pipe = await prisma.profileRequest.findUnique({
    where: { id: String(id) },
    include: {
      talent: true,
    },
  });
  if (!pipe) {
    return NextResponse.json({ error: "Profile request not found." }, { status: 404 });
  }

  const isOwningClient = Boolean(clientSession && pipe.clientId === clientSession.clientId);
  if (!isAllowedAdmin && !isOwningClient) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (
    !isAllowedAdmin &&
    (pipe.stage === "REQUESTED" || pipe.stage === "REJECTED" || !pipe.releasedDossierJson)
  ) {
    return NextResponse.json(
      { error: "Custom CV has not been released by Admin yet." },
      { status: 403 }
    );
  }

  const parsedDossier = safeJsonParse<CustomCvDossierData | null>(pipe.releasedDossierJson, null);
  const customCv: CustomCvDossierData = parsedDossier ?? {
    profileCode: pipe.talent.profileCode,
    headline: pipe.talent.roleTitle,
    executiveSummary: pipe.talent.summary,
    yearsExperience: pipe.talent.yearsExperience,
    architectureStrengths: safeJsonParse<string[]>(pipe.talent.skillsJson, []),
    timezoneOverlap: "4–8 hours overlap with US / UK / EU / AU",
    availability: pipe.talent.availability,
    industries: safeJsonParse<string[]>(pipe.talent.industriesJson, []),
    vettingScores: {
      technicalScreening: "95/100",
      systemDesign: "93/100",
      communication: "96/100",
    },
    projects: safeJsonParse<Array<{ title: string; scope: string; outcome: string; stack?: string[] }>>(
      pipe.talent.projectsJson,
      []
    ),
    adminNotes: pipe.adminApprovalNotes || undefined,
  };

  // If Admin uploaded a tailored PDF file directly, serve it securely
  if (customCv.uploadedCustomCvPath) {
    const safeFilename = path.basename(customCv.uploadedCustomCvPath);
    const absPath = path.join(resolveUploadStorageDir("custom-cvs"), safeFilename);
    try {
      const fileBytes = await fs.readFile(absPath);
      const downloadMode = req.nextUrl.searchParams.get("download") === "1";
      const safeOutName = `${pipe.talent.profileCode}-Custom-CV.pdf`;
      return new NextResponse(fileBytes, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `${downloadMode ? "attachment" : "inline"}; filename="${safeOutName}"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store, private",
        },
      });
    } catch {
      // Fall back to generating the branded PDF from structured dossier fields
    }
  }

  const pdfBytes = await generateAnonymizedCustomCvPdf(customCv);
  const downloadMode = req.nextUrl.searchParams.get("download") === "1";
  const outName = `${pipe.talent.profileCode}-Released-Custom-CV.pdf`;

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${downloadMode ? "attachment" : "inline"}; filename="${outName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store, private",
    },
  });
}


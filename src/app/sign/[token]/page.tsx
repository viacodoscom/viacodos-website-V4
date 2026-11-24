import React from "react";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PublicShell } from "@/components/SiteChrome";
import { SignaturePadClient } from "@/components/SignaturePadClient";
import {
  ensurePipelineSignatureSuiteForRequest,
  isEngineerContractTag,
  sortPipelineSignatureRequests,
} from "@/lib/legal-templates";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Electronic Signature",
  "Private Via Codos document signature room."
);

export const dynamic = "force-dynamic";

export default async function ClientSignPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const sigReq = await prisma.signatureRequest.findUnique({
    where: { token },
  });

  if (!sigReq) {
    notFound();
  }

  if (sigReq.status === "PENDING") {
    await prisma.signatureRequest.update({
      where: { id: sigReq.id },
      data: { status: "VIEWED" },
    });
  }

  let pipelineDocs: Array<{
    id: string;
    token: string;
    documentTitle: string;
    status: string;
  }> = [];

  if (sigReq.pipelineRequestId) {
    const pipe = await prisma.profileRequest.findUnique({
      where: { id: sigReq.pipelineRequestId },
      include: { client: true, talent: true },
    });
    if (pipe) {
      await ensurePipelineSignatureSuiteForRequest(pipe, sigReq.createdBy || sigReq.clientEmail);
    }

    const siblings = sortPipelineSignatureRequests(
      await prisma.signatureRequest.findMany({
        where: { pipelineRequestId: sigReq.pipelineRequestId },
        include: { document: { select: { slug: true } } },
        orderBy: { createdAt: "asc" },
      })
    );
    pipelineDocs = siblings.map((s) => ({
      id: s.id,
      token: s.token,
      documentTitle: s.documentTitle,
      status: s.status === "PENDING" && s.token === token ? "VIEWED" : s.status,
    }));

    // Enforce strict sequential signing: cannot view/sign Doc 2 or Doc 3 before signing earlier docs
    const firstUnsigned = pipelineDocs.find((d) => d.status !== "SIGNED");
    if (sigReq.status !== "SIGNED" && firstUnsigned && firstUnsigned.token !== token) {
      redirect(`/sign/${firstUnsigned.token}`);
    }
  }

  return (
    <PublicShell>
      <section className="bg-[#0A192F] text-white py-10 border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-xs font-bold uppercase tracking-widest text-sky-300">
            Via Codos Secure Electronic Execution · Dual-Party Signing
          </div>
          <h1 className="font-heading mt-1 text-2xl sm:text-3xl font-extrabold">
            Review &amp; Sign: {sigReq.documentTitle}
          </h1>
          <p className="mt-1 text-xs text-slate-300">
            Between <strong>{sigReq.partyBName} (PV 00360256)</strong> &amp;{" "}
            <strong>{sigReq.clientName}</strong>
            {sigReq.clientCompany ? ` (${sigReq.clientCompany})` : ""} · Dual-party stamped PDF copy will be emailed upon signing.
          </p>
        </div>
      </section>

      <section className="py-10 bg-[#F8FAFC]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SignaturePadClient
            initialRequest={{
              id: sigReq.id,
              token: sigReq.token,
              documentTitle: sigReq.documentTitle,
              documentVersion: sigReq.documentVersion,
              renderedHtml: sigReq.renderedHtml,
              clientName: sigReq.clientName,
              clientEmail: sigReq.clientEmail,
              clientCompany: sigReq.clientCompany,
              partyBName: sigReq.partyBName,
              partyBEmail: sigReq.partyBEmail,
              status: sigReq.status,
              signerFullName: sigReq.signerFullName,
              signedDateText: sigReq.signedDateText,
              verificationHash: sigReq.verificationHash,
              signedPdfPath: sigReq.signedPdfPath,
            }}
            initialPipelineDocs={pipelineDocs}
            isEngineerContract={isEngineerContractTag(sigReq.createdBy)}
          />
        </div>
      </section>
    </PublicShell>
  );
}

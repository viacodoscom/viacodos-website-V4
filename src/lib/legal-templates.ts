import { prisma } from "@/lib/prisma";
import { escapeHtml, sanitizeRichHtml } from "@/lib/security";
import { safeJsonParse } from "@/lib/sanitize";
import crypto from "node:crypto";

export interface PipelineAgreementSpec {
  order: number;
  typeSlug: string;
  typeName: string;
  typeDescription: string;
  slug: string;
  title: string;
  version: string;
  summary: string;
  titleSuffix: (profileCode: string) => string;
  contentHtml: string;
}

export const PIPELINE_AGREEMENT_SPECS: PipelineAgreementSpec[] = [
  {
    order: 1,
    typeSlug: "nda-agreement",
    typeName: "Non-Disclosure Agreement (NDA)",
    typeDescription: "Executable bilateral Mutual NDA between Client and Via Codos (Pvt) Ltd.",
    slug: "template-mutual-nda",
    title: "Mutual Non-Disclosure Agreement (NDA)",
    version: "4.0",
    summary: "Bilateral confidentiality agreement between Via Codos (Pvt) Ltd and Client.",
    titleSuffix: (profileCode) => `Mutual Non-Disclosure Agreement (NDA) — ${profileCode}`,
    contentHtml: `
<h2>Mutual Non-Disclosure Agreement</h2>
<p><em>Confidentiality Agreement between Via Codos (Pvt) Ltd and Client</em></p>
<p>This Mutual Non-Disclosure Agreement ("Agreement") is entered into as of <strong>{{effectiveDate}}</strong> ("Effective Date") by and between:</p>
<ul>
  <li><strong>Via Codos (Pvt) Ltd</strong> (Registration No. PV 00360256), a company incorporated in Sri Lanka with its registered office at Galle, Ginthota, Sri Lanka ("Via Codos"); and</li>
  <li><strong>{{clientCompany}}</strong>, a company organized under the laws of <strong>{{clientCountry}}</strong> with its office at <strong>{{clientAddress}}</strong>, represented by <strong>{{clientName}}</strong> ({{clientEmail}}) ("Client"),</li>
</ul>
<p>each a "Party" and together the "Parties."</p>
<p>WHEREAS, the Parties wish to explore, evaluate and potentially enter into a business relationship concerning the outsourced provision of software engineering personnel and related managed services (the "Purpose", including engagement with Specialist <strong>{{profileCode}} — {{roleTitle}}</strong>); and</p>
<p>WHEREAS, in connection with the Purpose, each Party may disclose to the other certain confidential, proprietary or trade secret information;</p>
<p>NOW, THEREFORE, in consideration of the mutual promises contained herein, the Parties agree as follows:</p>

<h3>1. Definition of Confidential Information</h3>
<p>"Confidential Information" means any non-public information disclosed by either Party (the "Disclosing Party") to the other (the "Receiving Party"), whether orally, in writing, electronically or by any other means, that is designated as confidential or that reasonably should be understood to be confidential given the nature of the information and the circumstances of disclosure. This includes, without limitation: business plans, client and candidate data, engineer CVs and vetting scorecards, source code, system architecture, pricing, financial information, and the terms of this Agreement and any resulting Master Service Agreement or Statement of Work.</p>

<h3>2. Obligations of the Receiving Party</h3>
<p>The Receiving Party shall: (a) use the Confidential Information solely for the Purpose; (b) protect it using at least the same degree of care it uses for its own confidential information, and no less than a reasonable degree of care; (c) not disclose it to any third party without the Disclosing Party's prior written consent, except to employees, contractors or advisors who have a need to know and are bound by confidentiality obligations at least as protective as those in this Agreement; and (d) not reverse engineer, decompile or disassemble any software, prototype or system made available under this Agreement.</p>

<h3>3. Exclusions</h3>
<p>Confidential Information does not include information that: (a) is or becomes publicly available through no fault of the Receiving Party; (b) was rightfully known to the Receiving Party prior to disclosure; (c) is rightfully received from a third party without a duty of confidentiality; or (d) is independently developed without use of or reference to the Disclosing Party's Confidential Information. The Receiving Party may disclose Confidential Information to the extent required by law, regulation or court order, provided it gives the Disclosing Party prompt written notice (where legally permitted) to allow it to seek a protective order.</p>

<h3>4. Term</h3>
<p>This Agreement is effective as of <strong>{{effectiveDate}}</strong> and continues for two (2) years thereafter, unless earlier terminated by either Party on thirty (30) days' written notice. The confidentiality obligations in Clause 2 survive termination or expiration of this Agreement for a period of three (3) years, except that obligations relating to trade secrets survive for as long as the information remains a trade secret under applicable law.</p>

<h3>5. Return or Destruction of Materials</h3>
<p>Upon the Disclosing Party's written request, or upon termination of discussions regarding the Purpose, the Receiving Party shall promptly return or destroy all documents, files and other materials containing Confidential Information, and certify such destruction in writing if requested, save for one archival copy retained solely for legal compliance purposes.</p>

<h3>6. No License; No Obligation to Proceed</h3>
<p>Nothing in this Agreement grants either Party any license, right or interest in the other Party's Confidential Information, intellectual property, or business, other than the limited right to use such information for the Purpose. Nothing in this Agreement obligates either Party to enter into any further agreement, engagement or transaction.</p>

<h3>7. Remedies</h3>
<p>Each Party acknowledges that unauthorized use or disclosure of Confidential Information may cause irreparable harm for which monetary damages would be an inadequate remedy, and that the Disclosing Party shall be entitled to seek injunctive relief in addition to any other remedies available at law or in equity.</p>

<h3>8. Governing Law and Dispute Resolution</h3>
<p>This Agreement shall be governed by and construed in accordance with the laws of Sri Lanka (and/or Client's mutually designated jurisdiction), without regard to its conflict-of-law principles. Any dispute arising out of or in connection with this Agreement shall first be referred to good-faith negotiation between senior representatives of the Parties, failing which it shall be resolved by competent courts or arbitration in Colombo, Sri Lanka, as further specified in the Master Service Agreement.</p>

<h3>9. General Provisions &amp; Electronic Execution</h3>
<p>This Agreement constitutes the entire understanding between the Parties regarding its subject matter and supersedes all prior discussions on confidentiality. Neither Party may assign this Agreement without the other's prior written consent, except to an affiliate or successor in connection with a merger, acquisition or sale of substantially all assets. This Agreement may be executed in counterparts, including electronically via the Via Codos Management E-Sign Platform, each of which shall be deemed an original.</p>

<h3>Signatures</h3>
<p>IN WITNESS WHEREOF, the Parties have caused this Mutual Non-Disclosure Agreement to be executed electronically as of <strong>{{effectiveDate}}</strong> by <strong>Via Codos (Pvt) Ltd (Director Seal PV 00360256)</strong> and <strong>{{clientCompany}} ({{clientName}})</strong>.</p>
`,
  },
  {
    order: 2,
    typeSlug: "msa-agreement",
    typeName: "Master Service Agreement (MSA)",
    typeDescription: "Master Staff Augmentation & Managed Engineering Services Agreement.",
    slug: "template-master-service-agreement",
    title: "Master Service Agreement (MSA)",
    version: "4.0",
    summary: "Master engineering staff augmentation agreement covering IP ownership, replacement guarantee, and billing.",
    titleSuffix: (profileCode) => `Master Service Agreement (MSA) — ${profileCode}`,
    contentHtml: `
<h2>Master Service Agreement</h2>
<p><em>Staff Augmentation &amp; Managed Engineering Services</em></p>
<p>This Master Service Agreement ("Agreement" or "MSA") is made and entered into as of <strong>{{effectiveDate}}</strong> ("Effective Date") by and between:</p>
<ul>
  <li><strong>Via Codos (Pvt) Ltd</strong> (Registration No. PV 00360256), a company duly incorporated under the laws of Sri Lanka, with its registered office at Galle, Ginthota, Sri Lanka ("Via Codos", "we" or "us"); and</li>
  <li><strong>{{clientCompany}}</strong>, a company organized in <strong>{{clientCountry}}</strong> with its office at <strong>{{clientAddress}}</strong>, represented by <strong>{{clientName}}</strong> ({{clientEmail}}) ("Client"),</li>
</ul>
<p>together the "Parties" and each a "Party." This Agreement sets out the general terms governing the engagement of Via Codos engineering personnel by Client. Specific personnel, roles, rates and start dates for each engagement are set out in individual Statements of Work ("SOW") executed under this Agreement, each of which forms part of, and is governed by, this Agreement.</p>

<h3>1. Services</h3>
<p>Via Codos shall recruit, vet, employ and assign qualified software engineering personnel ("Assigned Personnel") across the disciplines it maintains — including Software Engineering, Full Stack Development, DevOps &amp; Cloud, Data Engineering, AI &amp; Machine Learning, Cybersecurity, QA &amp; Automation, Mobile Development, and Blockchain &amp; Web3 — to work under Client's day-to-day functional direction pursuant to one or more SOWs (the "Services").</p>
<p>Via Codos remains the legal employer of all Assigned Personnel at all times. Client shall direct the day-to-day tasks, priorities and technical output of Assigned Personnel, while Via Codos retains sole responsibility for employment matters, including payroll, statutory benefits, HR administration, performance management, and provision of equipment and a managed office environment.</p>

<h3>2. Statements of Work</h3>
<p>Each SOW shall specify, at minimum: the Assigned Personnel (by Profile ID, role/level, or named individual), the engineering discipline, the monthly fee, start date, working hours and time-zone overlap, reporting line, and any discipline-specific terms. In the event of any conflict between this Agreement and a SOW, this Agreement shall prevail unless the SOW expressly states that it varies a named clause of this Agreement.</p>

<h3>3. Fees, Invoicing and Payment</h3>
<p>Client shall pay the monthly fee(s) set out in the applicable SOW(s), invoiced monthly in advance/arrears through the Via Codos Client Portal Payments workflow (PayHere) or bank transfer to the account nominated by Via Codos. Invoices are payable within thirty (30) days of the invoice date or on the configured recurring payment date.</p>
<p>Late payments accrue interest at 1.5% per month (or the maximum permitted by applicable law, if lower). Via Codos may suspend the Services if any invoice remains unpaid more than fifteen (15) days after the due date, following written notice. Annual rate reviews, if any, will be communicated to Client in writing at least sixty (60) days before the applicable SOW renewal date.</p>

<h3>4. Term and Termination</h3>
<p>This Agreement commences on the Effective Date and continues until terminated as set out herein. Either Party may terminate this Agreement, or any individual SOW, for convenience on ninety (90) days' prior written notice (or 30 days per SOW notice terms). Either Party may terminate immediately on written notice for uncured material breach (30 days after notice) or insolvency.</p>
<p>Termination of a single SOW does not terminate this Agreement or any other active SOW. All accrued and unpaid fees become due immediately upon termination.</p>

<h3>5. Replacement Guarantee &amp; Continuity</h3>
<p>If any Assigned Personnel resigns, is unable to continue, or is found by Client, acting reasonably, not to meet the standard specified in the SOW, Via Codos shall propose a suitably qualified replacement within ten (10) business days of written notice from Client, at no additional placement fee. Via Codos maintains a qualified backup bench for each active engagement and will use commercially reasonable efforts to ensure continuity of service during any transition period.</p>

<h3>6. Intellectual Property</h3>
<p>All work product, code, documentation, designs and other deliverables created by Assigned Personnel in the performance of the Services ("Work Product") shall be the sole and exclusive property of Client upon creation, to the maximum extent permitted by law. Via Codos assigns, and shall ensure Assigned Personnel assign, all right, title and interest (including intellectual property rights) in the Work Product to Client.</p>
<p>For the avoidance of doubt, this Agreement does not transfer any right in Via Codos' pre-existing tools, methodologies, vetting processes, or general engineering know-how not specific to Client's Work Product.</p>

<h3>7. Confidentiality and Data Protection</h3>
<p>The confidentiality obligations set out in the Mutual Non-Disclosure Agreement between the Parties dated <strong>{{effectiveDate}}</strong> are incorporated by reference into this Agreement and apply to all information exchanged under it. Where Assigned Personnel process personal data on Client's behalf, applicable technical and organizational safeguards under GDPR, POPIA, or relevant data protection legislation apply.</p>

<h3>8. Non-Solicitation</h3>
<p>During the term of this Agreement and for twelve (12) months following termination, Client shall not directly or indirectly solicit, hire, engage or contract any Assigned Personnel (or other Via Codos employee introduced to Client) other than through Via Codos, except with Via Codos' prior written consent, which may include a direct-hire conversion fee as separately agreed.</p>

<h3>9. Warranties and Service Levels</h3>
<p>Via Codos warrants that Assigned Personnel will be reasonably skilled and qualified for the role specified in the applicable SOW, and that Services will be performed with reasonable care and skill. Via Codos shall provide dedicated project management oversight, daily written progress reporting, fully-equipped workstations, and a supervised, secure office environment for all Assigned Personnel.</p>

<h3>10. Limitation of Liability</h3>
<p>Except for breaches of confidentiality, IP assignment obligations, or gross negligence/willful misconduct, neither Party's aggregate liability under this Agreement shall exceed the total fees paid by Client under the relevant SOW in the twelve (12) months preceding the claim. Neither Party shall be liable for indirect, incidental, or consequential damages, including loss of profits or data.</p>

<h3>11. Indemnification</h3>
<p>Each Party shall indemnify and hold harmless the other Party from third-party claims arising from its gross negligence, willful misconduct, or breach of this Agreement, subject to Clause 10.</p>

<h3>12. Independent Contractor Status</h3>
<p>Via Codos is an independent contractor providing managed staffing services. Nothing in this Agreement creates an employer-employee relationship, partnership, or joint venture between Client and Assigned Personnel, or between the Parties.</p>

<h3>13. Force Majeure</h3>
<p>Neither Party shall be liable for delay or failure to perform resulting from causes beyond its reasonable control, including natural disasters, government action, power or internet infrastructure failure, or public health emergencies, provided the affected Party gives prompt notice and uses reasonable efforts to mitigate.</p>

<h3>14. Governing Law and Dispute Resolution</h3>
<p>This Agreement is governed by the laws of Sri Lanka. Disputes shall first be escalated to senior management of both Parties for good-faith resolution within fifteen (15) business days, failing which either Party may pursue resolution through competent courts or arbitration in Colombo, Sri Lanka.</p>

<h3>15. General Provisions</h3>
<p>This Agreement, together with all SOWs, NDA, and any Data Processing Agreement, constitutes the entire agreement between the Parties and supersedes all prior discussions on this subject matter. No amendment is effective unless in writing and signed by both Parties. If any provision is held unenforceable, the remainder remains in effect. Neither Party may assign this Agreement without the other's prior written consent, except to an affiliate or successor entity. This Agreement may be executed in counterparts, including electronically.</p>

<h3>Signatures</h3>
<p>IN WITNESS WHEREOF, the Parties have caused this Master Service Agreement to be executed by their duly authorized representatives (<strong>Via Codos Management Seal PV 00360256</strong> and <strong>{{clientCompany}}</strong>) as of <strong>{{effectiveDate}}</strong>.</p>
`,
  },
  {
    order: 3,
    typeSlug: "sow-staff-aug",
    typeName: "Staff Augmentation SOW",
    typeDescription: "Engineer Placement Order Statement of Work issued under the MSA.",
    slug: "template-staff-augmentation-sow",
    title: "Statement of Work (SOW)",
    version: "4.0",
    summary: "Engineer Placement Order SOW specifying profile, rate, schedule, and operational boundaries.",
    titleSuffix: (profileCode) => `Statement of Work (SOW) — ${profileCode}`,
    contentHtml: `
<h2>Statement of Work</h2>
<p><em>Engineer Placement Order — Issued under the Master Service Agreement</em></p>
<p>This Statement of Work ("SOW") No. <strong>{{sowReference}}</strong> is entered into as of <strong>{{effectiveDate}}</strong> pursuant to, and incorporates by reference the terms of, the Master Service Agreement dated <strong>{{effectiveDate}}</strong> ("MSA") between <strong>Via Codos (Pvt) Ltd</strong> (Registration No. PV 00360256, "Via Codos") and <strong>{{clientCompany}}</strong> ("Client"). In the event of a conflict, the MSA shall prevail unless this SOW expressly varies a named clause.</p>

<h3>1. Engagement Summary</h3>
<table>
  <tbody>
    <tr><td><strong>SOW Reference</strong></td><td>{{sowReference}}</td></tr>
    <tr><td><strong>Client Legal Name</strong></td><td>{{clientCompany}} ({{clientCountry}})</td></tr>
    <tr><td><strong>Client Contact / Sponsor</strong></td><td>{{clientName}} ({{clientEmail}})</td></tr>
    <tr><td><strong>Via Codos Account Manager</strong></td><td>Via Codos Delivery Management (info@viacodos.com)</td></tr>
    <tr><td><strong>Engineering Discipline</strong></td><td>{{domainName}}</td></tr>
    <tr><td><strong>Experience Level</strong></td><td>{{experienceLevel}} ({{yearsExperience}} years experience)</td></tr>
    <tr><td><strong>Number of Engineers</strong></td><td>1 Dedicated Full-Time Specialist</td></tr>
    <tr><td><strong>Assigned Engineer</strong></td><td>{{profileCode}} — {{roleTitle}}</td></tr>
  </tbody>
</table>

<h3>2. Term &amp; Schedule</h3>
<table>
  <tbody>
    <tr><td><strong>Start Date</strong></td><td>Upon completion of Step 6 Onboarding Payment after {{effectiveDate}}</td></tr>
    <tr><td><strong>Initial Term</strong></td><td>Monthly ongoing engagement (auto-renewing monthly)</td></tr>
    <tr><td><strong>Working Hours</strong></td><td>8 hours/day, Monday–Friday</td></tr>
    <tr><td><strong>Timezone Overlap</strong></td><td>Configured per Client &amp; Delivery Management alignment</td></tr>
    <tr><td><strong>Notice Period</strong></td><td>30 days written notice (per MSA)</td></tr>
  </tbody>
</table>

<h3>3. Commercial Terms</h3>
<table>
  <tbody>
    <tr><td><strong>Engagement Fee</strong></td><td>USD \${{monthlyRateUsd}} / cycle (5% Initial Pipeline Deposit up to USD $3,600, or USD $135 flat deposit above USD $3,600 at onboarding; remaining balance after 1st month/week/task finishes; 100% per subsequent cycle via Client Portal Payments tab)</td></tr>
    <tr><td><strong>Payment Gateways</strong></td><td>PayHere · Bank Transfer · Western Union (with official PDF Monthly Payslips)</td></tr>
    <tr><td><strong>Payment Terms</strong></td><td>Settled via Client Portal per recurring due date configured in Admin Billing Plan</td></tr>
    <tr><td><strong>Currency</strong></td><td>USD</td></tr>
  </tbody>
</table>

<h3>4. Scope of Work</h3>
<p>Assigned Personnel (<strong>{{profileCode}} — {{roleTitle}}</strong>) will provide software engineering and delivery services under Client's day-to-day functional direction, while remaining employed by Via Codos:</p>
<ul>
  <li>Design, build, test, and maintain systems across Client's core technical stack ({{skillsSummary}}).</li>
  <li>Participate in Client daily stand-ups, code reviews, sprint demos, and architecture discussions inside Client's repositories and tools.</li>
  <li>Collaborate via the Via Codos Client Portal, Employer Portal, and Management Portal with daily progress visibility.</li>
</ul>
<p>Reporting line: Assigned Personnel reports functionally to <strong>{{clientName}} ({{clientCompany}})</strong>, with Via Codos providing dedicated Delivery Management oversight as described in the MSA.</p>

<h3>5. Tools &amp; Access Requirements</h3>
<ul>
  <li>Client shall provision: Source control / repository access, project management / ticketing access, communication tools (Slack/Teams), and VPN/network access where required.</li>
  <li>Via Codos shall provide: High-spec workstation(s), dual monitors, reliable power backup and internet, and a supervised office environment, per MSA Clause 9.</li>
</ul>

<h3>6. Replacement &amp; Escalation</h3>
<p>Per MSA Clause 5, Via Codos will propose a qualified replacement within ten (10) business days of written notice, at no additional placement fee. Escalation contact for this SOW: Via Codos Delivery Management (info@viacodos.com).</p>

<h3>7. Special Terms &amp; Governing Reference</h3>
<p>This SOW is governed by, and incorporates the full terms of, the Mutual Non-Disclosure Agreement and Master Service Agreement between Via Codos (Pvt) Ltd and {{clientCompany}}.</p>

<h3>Signatures</h3>
<p>IN WITNESS WHEREOF, the Parties execute this Statement of Work electronically via the Via Codos E-Sign Workflow (<strong>Via Codos Management Seal PV 00360256</strong> and <strong>{{clientCompany}}</strong>) as of <strong>{{effectiveDate}}</strong>.</p>
`,
  },
];

export interface AgreementRenderVariables {
  effectiveDate: string;
  clientCompany: string;
  clientName: string;
  clientEmail: string;
  clientCountry: string;
  clientAddress: string;
  profileCode: string;
  roleTitle: string;
  domainName: string;
  yearsExperience: number;
  experienceLevel: string;
  monthlyRateUsd: number;
  sowReference: string;
  skillsSummary: string;
}

export function renderAgreementTemplateHtml(
  templateHtml: string,
  vars: AgreementRenderVariables
): string {
  const replaced = templateHtml
    .replace(/\{\{effectiveDate\}\}/g, escapeHtml(vars.effectiveDate))
    .replace(/\{\{clientCompany\}\}/g, escapeHtml(vars.clientCompany))
    .replace(/\{\{clientName\}\}/g, escapeHtml(vars.clientName))
    .replace(/\{\{clientEmail\}\}/g, escapeHtml(vars.clientEmail))
    .replace(/\{\{clientCountry\}\}/g, escapeHtml(vars.clientCountry))
    .replace(/\{\{clientAddress\}\}/g, escapeHtml(vars.clientAddress))
    .replace(/\{\{profileCode\}\}/g, escapeHtml(vars.profileCode))
    .replace(/\{\{roleTitle\}\}/g, escapeHtml(vars.roleTitle))
    .replace(/\{\{domainName\}\}/g, escapeHtml(vars.domainName))
    .replace(/\{\{yearsExperience\}\}/g, escapeHtml(String(vars.yearsExperience)))
    .replace(/\{\{experienceLevel\}\}/g, escapeHtml(vars.experienceLevel))
    .replace(/\{\{monthlyRateUsd\}\}/g, escapeHtml(String(vars.monthlyRateUsd)))
    .replace(/\{\{sowReference\}\}/g, escapeHtml(vars.sowReference))
    .replace(/\{\{skillsSummary\}\}/g, escapeHtml(vars.skillsSummary));

  return sanitizeRichHtml(replaced);
}

/**
 * Ensures the 3 canonical pipeline agreements (Mutual NDA, MSA, SOW) exist in
 * LegalDocument / LegalDocumentType and upgrades legacy v<=3 templates cleanly.
 */
export async function ensurePipelineAgreementTemplates() {
  const result = [];
  for (const spec of PIPELINE_AGREEMENT_SPECS) {
    const docType = await prisma.legalDocumentType.upsert({
      where: { slug: spec.typeSlug },
      update: {
        name: spec.typeName,
        description: spec.typeDescription,
        isPublicPolicy: false,
        isPrivateTemplate: true,
      },
      create: {
        slug: spec.typeSlug,
        name: spec.typeName,
        description: spec.typeDescription,
        isPublicPolicy: false,
        isPrivateTemplate: true,
      },
    });

    const existing = await prisma.legalDocument.findUnique({ where: { slug: spec.slug } });
    const shouldUpgradeFromSeed =
      !existing || ["1.0", "2.0", "2.2", "2.4", "3.0"].includes(existing.version);

    const doc = existing
      ? shouldUpgradeFromSeed
        ? await prisma.legalDocument.update({
            where: { id: existing.id },
            data: {
              typeId: docType.id,
              title: spec.title,
              version: spec.version,
              summary: spec.summary,
              contentHtml: spec.contentHtml.trim(),
              status: "PUBLISHED",
              isTemplate: true,
              isPublic: false,
            },
          })
        : existing
      : await prisma.legalDocument.create({
          data: {
            typeId: docType.id,
            slug: spec.slug,
            title: spec.title,
            version: spec.version,
            summary: spec.summary,
            contentHtml: spec.contentHtml.trim(),
            status: "PUBLISHED",
            isTemplate: true,
            isPublic: false,
          },
        });

    result.push({ spec, doc });
  }
  return result;
}

export async function ensurePipelineSignatureSuiteForRequest(
  pipe: {
    id: string;
    talent: {
      profileCode: string;
      roleTitle: string;
      domainName: string;
      yearsExperience: number;
      monthlyRateUsd: number;
      skillsJson: string;
    };
    client: {
      name: string;
      email: string;
      companyName: string;
      companyCountry: string | null;
      companyWebsite: string | null;
    };
  },
  createdByEmail: string
) {
  const templateEntries = await ensurePipelineAgreementTemplates();
  const existingAll = await prisma.signatureRequest.findMany({
    where: { pipelineRequestId: pipe.id },
    orderBy: { createdAt: "desc" },
  });

  // Deduplicate rows per documentId: keep SIGNED (or newest unsigned) and remove stale unsigned duplicates
  const keptByDocId = new Map<string, (typeof existingAll)[number]>();
  const duplicateUnsignedIds: string[] = [];

  for (const row of existingAll) {
    const prev = keptByDocId.get(row.documentId);
    if (!prev) {
      keptByDocId.set(row.documentId, row);
    } else if (row.status === "SIGNED" && prev.status !== "SIGNED") {
      duplicateUnsignedIds.push(prev.id);
      keptByDocId.set(row.documentId, row);
    } else if (row.status !== "SIGNED") {
      duplicateUnsignedIds.push(row.id);
    }
  }

  if (duplicateUnsignedIds.length > 0) {
    await prisma.signatureRequest.deleteMany({
      where: { id: { in: duplicateUnsignedIds } },
    });
  }

  const skills = safeJsonParse<string[]>(pipe.talent.skillsJson, []);
  const exp = pipe.talent.yearsExperience;
  const experienceLevel =
    exp >= 7 ? "Principal (7-10+ yrs)" : exp >= 3 ? "Core (3-6 yrs)" : "Foundation (0-2 yrs)";

  const effectiveDate = new Date().toISOString().slice(0, 10);
  const renderVars: AgreementRenderVariables = {
    effectiveDate,
    clientCompany: pipe.client.companyName,
    clientName: pipe.client.name,
    clientEmail: pipe.client.email,
    clientCountry: pipe.client.companyCountry || "Global Jurisdiction",
    clientAddress: pipe.client.companyWebsite
      ? `${pipe.client.companyCountry || "Global"} (${pipe.client.companyWebsite})`
      : pipe.client.companyCountry || "Client Registered Office",
    profileCode: pipe.talent.profileCode,
    roleTitle: pipe.talent.roleTitle,
    domainName: pipe.talent.domainName,
    yearsExperience: exp,
    experienceLevel,
    monthlyRateUsd: pipe.talent.monthlyRateUsd,
    sowReference: `SOW-${pipe.id.slice(-6).toUpperCase()}`,
    skillsSummary: skills.slice(0, 8).join(", ") || pipe.talent.domainName,
  };

  const orderedSuite = [];
  for (const { spec, doc } of templateEntries) {
    const existing = keptByDocId.get(doc.id);
    if (existing) {
      const isAdminEdited = String(existing.createdBy || "").startsWith("admin-edited:");
      if (existing.status !== "SIGNED" && !isAdminEdited && existing.documentVersion !== doc.version) {
        const refreshedHtml = renderAgreementTemplateHtml(doc.contentHtml, renderVars);
        const updated = await prisma.signatureRequest.update({
          where: { id: existing.id },
          data: {
            documentTitle: spec.titleSuffix(pipe.talent.profileCode),
            documentVersion: doc.version,
            renderedHtml: refreshedHtml,
          },
        });
        orderedSuite.push(updated);
      } else {
        orderedSuite.push(existing);
      }
      continue;
    }

    const token = `sign-${crypto.randomBytes(10).toString("hex")}`;
    const renderedHtml = renderAgreementTemplateHtml(doc.contentHtml, renderVars);
    const created = await prisma.signatureRequest.create({
      data: {
        token,
        documentId: doc.id,
        documentTitle: spec.titleSuffix(pipe.talent.profileCode),
        documentVersion: doc.version,
        renderedHtml,
        clientName: pipe.client.name,
        clientEmail: pipe.client.email,
        clientCompany: pipe.client.companyName,
        pipelineRequestId: pipe.id,
        createdBy: createdByEmail,
      },
    });
    orderedSuite.push(created);
  }

  return orderedSuite;
}

export function sortPipelineSignatureRequests<
  T extends { document?: { slug: string } | null; status: string; documentId?: string }
>(rows: T[]): T[] {
  const rank = (slug?: string | null) =>
    slug === "template-mutual-nda"
      ? 1
      : slug === "template-master-service-agreement"
        ? 2
        : slug === "template-staff-augmentation-sow"
          ? 3
          : 4;
  return [...rows].sort((a, b) => rank(a.document?.slug) - rank(b.document?.slug));
}

// ============================================================================
// ENGINEER REGISTRATION — CONTRACT OF EMPLOYMENT (06_Employment_Contract.docx)
// ============================================================================
export const EMPLOYMENT_CONTRACT_SPEC = {
  typeSlug: "employment-contract",
  typeName: "Contract of Employment",
  typeDescription: "Engineer & technical staff Contract of Employment with Via Codos (Pvt) Ltd.",
  slug: "template-employment-contract",
  title: "Contract of Employment — Via Codos (Pvt) Ltd",
  version: "4.0",
  summary: "Standard Sri Lankan Engineering Staff Contract of Employment required during engineer registration.",
  contentHtml: `
<h2>Contract of Employment</h2>
<p><em>Via Codos (Pvt) Ltd — Engineering Staff</em></p>
<p>This Contract of Employment ("Contract") is made on <strong>{{effectiveDate}}</strong> between:</p>
<ul>
  <li><strong>Via Codos (Pvt) Ltd</strong> (Registration No. PV 00360256), a company incorporated in Sri Lanka with its registered office at Galle, Ginthota, Sri Lanka ("the Company"); and</li>
  <li><strong>{{employeeName}}</strong> (Email: {{employeeEmail}}, Phone: {{employeePhone}}), holder of National Identity Card / ID No. <strong>{{employeeNic}}</strong>, residing at <strong>{{employeeAddress}}</strong> ("the Employee").</li>
</ul>

<h3>1. Position and Duties</h3>
<p>The Employee is engaged as <strong>{{jobTitle}}</strong> within the Company's <strong>{{discipline}}</strong> practice, reporting to Via Codos Delivery Management Lead. The Employee may be assigned by the Company to work under the functional direction of one or more Company clients, pursuant to the Company's staff augmentation arrangements, while remaining employed exclusively by the Company at all times.</p>
<p>The Employee shall perform such duties as are reasonably assigned, consistent with the role, and shall at all times act in the best interests of the Company and its clients.</p>

<h3>2. Commencement and Probation</h3>
<p>This Contract commences on onboarding confirmation following verification on or after <strong>{{effectiveDate}}</strong>. The first six (6) months constitute a probationary period, during which either party may terminate employment on two (2) weeks' written notice. Confirmation of permanent employment will be communicated in writing following satisfactory completion of probation.</p>

<h3>3. Remuneration</h3>
<p>The Employee shall receive a gross monthly compensation benchmarked around <strong>USD \${{expectedRateUsd}} / LKR equivalent</strong> (as finalized upon role activation), payable in arrears on or before the last working day of each month, subject to applicable statutory deductions including Employees' Provident Fund (EPF) and Employees' Trust Fund (ETF) contributions as required by Sri Lankan law.</p>
<p>The Company shall contribute EPF (12%) and ETF (3%) on the Employee's gross salary in accordance with statutory requirements. Salary reviews are conducted annually / per Company policy and are at the Company's discretion.</p>

<h3>4. Working Hours and Location</h3>
<p>The Employee's standard working hours are 8 hours/day, Monday to Friday, with the specific schedule and any client timezone overlap requirements communicated by the Company from time to time. The Employee's primary place of work is the Company's managed office at Galle, Ginthota, Sri Lanka (or designated hybrid/remote arrangement), with equipment, workstation and connectivity provided by the Company.</p>

<h3>5. Leave Entitlement</h3>
<p>The Employee is entitled to statutory annual leave, casual leave, and medical leave in accordance with the Shop and Office Employees (Regulation of Employment and Remuneration) Act and Company policy, as set out in the Employee Handbook. Public holidays follow the official Sri Lankan calendar.</p>

<h3>6. Confidentiality</h3>
<p>The Employee shall not, during or after employment, disclose any confidential information belonging to the Company or any Company client to any third party, except as required in the proper performance of duties or by law. This obligation survives termination of employment indefinitely with respect to trade secrets, and for three (3) years with respect to other confidential information.</p>

<h3>7. Intellectual Property</h3>
<p>All work product, code, inventions, and documentation created by the Employee in the course of employment belong to the Company (or, where applicable, are assigned by the Company to the relevant client pursuant to its Master Service Agreements). The Employee hereby assigns all such rights to the Company and agrees to execute any documents reasonably required to perfect such assignment.</p>

<h3>8. Client Non-Circumvention</h3>
<p>The Employee acknowledges that the Company's business depends on maintaining exclusive employment relationships with its engineering staff. The Employee shall not, during employment or for twelve (12) months thereafter, accept direct employment or contract engagement from any Company client to which the Employee was assigned, other than through the Company, without the Company's prior written consent.</p>

<h3>9. Termination</h3>
<p>After probation, either party may terminate this Contract on one (1) calendar month's written notice, or payment in lieu thereof. The Company may terminate the Employee's employment without notice in cases of gross misconduct, as defined in the Employee Handbook. Upon termination, the Employee shall complete the offboarding process set out in the Company's Offboarding Checklist, including return of all Company and client equipment, and revocation of all system access.</p>

<h3>10. Code of Conduct</h3>
<p>The Employee shall comply with the Company's Code of Conduct, security policies, and any client-specific policies communicated during onboarding, including NDA obligations toward client information and adherence to the Company's daily reporting and project management processes.</p>

<h3>11. Governing Law</h3>
<p>This Contract is governed by the laws of the Democratic Socialist Republic of Sri Lanka. Any dispute shall be subject to the exclusive jurisdiction of the courts of Sri Lanka, without prejudice to any statutory labour tribunal process available to the Employee.</p>

<h3>12. Entire Agreement</h3>
<p>This Contract, together with the Employee Handbook and any onboarding documentation, constitutes the entire agreement between the parties regarding the Employee's employment and supersedes all prior discussions or agreements on this subject.</p>

<h3>Signatures</h3>
<p>IN WITNESS WHEREOF, the parties have executed this Contract of Employment electronically as of <strong>{{effectiveDate}}</strong> between <strong>Via Codos (Pvt) Ltd (Director Seal PV 00360256)</strong> and <strong>{{employeeName}}</strong>.</p>
`.trim(),
};

export async function ensureEmploymentContractTemplate() {
  const docType = await prisma.legalDocumentType.upsert({
    where: { slug: EMPLOYMENT_CONTRACT_SPEC.typeSlug },
    update: {
      name: EMPLOYMENT_CONTRACT_SPEC.typeName,
      description: EMPLOYMENT_CONTRACT_SPEC.typeDescription,
      isPublicPolicy: false,
      isPrivateTemplate: true,
    },
    create: {
      slug: EMPLOYMENT_CONTRACT_SPEC.typeSlug,
      name: EMPLOYMENT_CONTRACT_SPEC.typeName,
      description: EMPLOYMENT_CONTRACT_SPEC.typeDescription,
      isPublicPolicy: false,
      isPrivateTemplate: true,
    },
  });

  return prisma.legalDocument.upsert({
    where: { slug: EMPLOYMENT_CONTRACT_SPEC.slug },
    update: {
      typeId: docType.id,
      title: EMPLOYMENT_CONTRACT_SPEC.title,
      version: EMPLOYMENT_CONTRACT_SPEC.version,
      summary: EMPLOYMENT_CONTRACT_SPEC.summary,
      contentHtml: EMPLOYMENT_CONTRACT_SPEC.contentHtml,
      status: "PUBLISHED",
      isTemplate: true,
      isPublic: false,
    },
    create: {
      typeId: docType.id,
      slug: EMPLOYMENT_CONTRACT_SPEC.slug,
      title: EMPLOYMENT_CONTRACT_SPEC.title,
      version: EMPLOYMENT_CONTRACT_SPEC.version,
      summary: EMPLOYMENT_CONTRACT_SPEC.summary,
      contentHtml: EMPLOYMENT_CONTRACT_SPEC.contentHtml,
      status: "PUBLISHED",
      isTemplate: true,
      isPublic: false,
    },
  });
}

export async function createApplicationEmploymentSignatureRequest(input: {
  applicationId: string;
  applicantName: string;
  applicantEmail: string;
  applicantPhone?: string | null;
  nicNumber?: string | null;
  residentialAddress?: string | null;
  domainName: string;
  jobTitle: string;
  expectedMonthlyRateUsd?: number | null;
}) {
  const template = await ensureEmploymentContractTemplate();
  const effectiveDate = new Date().toISOString().slice(0, 10);

  const renderedHtml = sanitizeRichHtml(
    template.contentHtml
      .replace(/\{\{effectiveDate\}\}/g, escapeHtml(effectiveDate))
      .replace(/\{\{employeeName\}\}/g, escapeHtml(input.applicantName))
      .replace(/\{\{employeeEmail\}\}/g, escapeHtml(input.applicantEmail))
      .replace(/\{\{employeePhone\}\}/g, escapeHtml(input.applicantPhone || "Provided on File"))
      .replace(/\{\{employeeNic\}\}/g, escapeHtml(input.nicNumber || "On File"))
      .replace(/\{\{employeeAddress\}\}/g, escapeHtml(input.residentialAddress || "Sri Lanka"))
      .replace(/\{\{jobTitle\}\}/g, escapeHtml(input.jobTitle))
      .replace(/\{\{discipline\}\}/g, escapeHtml(input.domainName))
      .replace(
        /\{\{expectedRateUsd\}\}/g,
        escapeHtml(input.expectedMonthlyRateUsd ? String(input.expectedMonthlyRateUsd) : "Agreed Rate")
      )
  );

  const token = `sign-${crypto.randomBytes(10).toString("hex")}`;
  return prisma.signatureRequest.create({
    data: {
      token,
      documentId: template.id,
      documentTitle: `Contract of Employment — ${input.applicantName} (${input.domainName})`,
      documentVersion: template.version,
      renderedHtml,
      clientName: input.applicantName,
      clientEmail: input.applicantEmail,
      clientCompany: `${input.domainName} Engineer Registration`,
      pipelineRequestId: null,
      createdBy: `careers-registration:${input.applicationId}`,
    },
  });
}

export function isEngineerContractTag(tag: string | null | undefined): boolean {
  const s = String(tag || "");
  return s.startsWith("careers-registration:") || s.startsWith("engineer-engagement:");
}

export function extractPipelineIdFromEngineerTag(tag: string | null | undefined): string | null {
  const s = String(tag || "");
  if (!s.startsWith("engineer-engagement:")) return null;
  const parts = s.split(":");
  return parts[1]?.trim() || null;
}

export async function getEngineerContractForPipeline(pipelineRequestId: string) {
  return prisma.signatureRequest.findFirst({
    where: { createdBy: { startsWith: `engineer-engagement:${pipelineRequestId}:` } },
    orderBy: { createdAt: "desc" },
  });
}

export function canAdminEditSignatureRequest(
  sigReq: { status?: string | null } | null | undefined
): boolean {
  if (!sigReq) return false;
  return String(sigReq.status || "").toUpperCase() !== "SIGNED";
}

/** Custom CV cannot be edited once released past REQUESTED stage. */
export function isCustomCvReleasedLocked(
  pipe: { stage?: string | null; releasedDossierJson?: string | null } | null | undefined
): boolean {
  if (!pipe) return false;
  return String(pipe.stage || "").toUpperCase() !== "REQUESTED" && Boolean(pipe.releasedDossierJson);
}

/** Checks if a client or engineer contract is already released or signed and therefore locked from editing. */
export function isPipelineContractReleasedLocked(
  sigReq: { status?: string | null; createdBy?: string | null } | null | undefined,
  pipelineStage?: string | null
): boolean {
  if (!sigReq) return false;
  const status = String(sigReq.status || "").toUpperCase();
  if (status === "SIGNED") return true;
  const createdBy = String(sigReq.createdBy || "");
  if (createdBy.startsWith("engineer-engagement:") || createdBy.startsWith("admin-released:")) {
    return true;
  }
  const stage = String(pipelineStage || "").toUpperCase();
  return stage === "PAYMENT" || stage === "HIRED";
}

export async function prepareEngineerEmploymentContractDraft(pipelineRequestId: string) {
  const pipe = await prisma.profileRequest.findUnique({
    where: { id: pipelineRequestId },
    include: { client: true, talent: true, meetings: true },
  });
  if (!pipe) {
    return { error: "Pipeline request not found.", status: 404 as const };
  }

  const meetingFinished =
    pipe.meetings.some((m) => m.status === "COMPLETED") ||
    ["CONTRACT", "PAYMENT", "HIRED"].includes(pipe.stage);
  if (!meetingFinished) {
    return {
      error:
        "Client must finish the 3-way Management meeting before preparing or releasing the Employment Agreement to the engineer.",
      status: 400 as const,
    };
  }

  const existing = await getEngineerContractForPipeline(pipe.id);
  const accRows = await prisma.$queryRaw<
    Array<{ id: string; email: string; name: string; applicationId: string | null }>
  >`
    SELECT "id", "email", "name", "applicationId"
    FROM "EngineerAccount"
    WHERE "talentId" = ${pipe.talentId}
    LIMIT 1
  `;
  const acc = accRows[0] ?? null;

  const app = await prisma.jobApplication.findFirst({
    where: {
      OR: [
        ...(acc?.applicationId ? [{ id: acc.applicationId }] : []),
        ...(pipe.talent.internalCandidateId ? [{ id: pipe.talent.internalCandidateId }] : []),
        { convertedProfileId: pipe.talentId },
      ],
    },
    orderBy: { createdAt: "desc" },
  });

  const engineerName =
    app?.applicantName || acc?.name || pipe.talent.displayName || pipe.talent.profileCode;
  const engineerEmail =
    acc?.email ||
    app?.applicantEmail ||
    `engineer.${pipe.talent.profileCode.toLowerCase()}@viacodos.com`;
  const notesMatch = String(app?.screeningNotes || "").match(
    /NIC:\s*([^|]+)\s*\|\s*Address:\s*([^|]+)/i
  );

  const template = await ensureEmploymentContractTemplate();
  const effectiveDate = new Date().toISOString().slice(0, 10);

  const defaultHtml = sanitizeRichHtml(
    template.contentHtml
      .replace(/\{\{effectiveDate\}\}/g, escapeHtml(effectiveDate))
      .replace(/\{\{employeeName\}\}/g, escapeHtml(engineerName))
      .replace(/\{\{employeeEmail\}\}/g, escapeHtml(engineerEmail))
      .replace(/\{\{employeePhone\}\}/g, escapeHtml(app?.applicantPhone || "On File"))
      .replace(/\{\{employeeNic\}\}/g, escapeHtml(notesMatch?.[1]?.trim() || "On File"))
      .replace(/\{\{employeeAddress\}\}/g, escapeHtml(notesMatch?.[2]?.trim() || "Sri Lanka"))
      .replace(/\{\{jobTitle\}\}/g, escapeHtml(pipe.talent.roleTitle))
      .replace(/\{\{discipline\}\}/g, escapeHtml(pipe.talent.domainName))
      .replace(
        /\{\{expectedRateUsd\}\}/g,
        escapeHtml(
          String(app?.expectedMonthlyRateUsd || pipe.talent.monthlyRateUsd || "Agreed Rate")
        )
      )
  );
  const defaultTitle = `Employment Agreement — ${pipe.talent.profileCode} (${pipe.client.companyName})`;

  return {
    pipe,
    template,
    existing,
    engineerName,
    engineerEmail,
    documentTitle: existing?.documentTitle || defaultTitle,
    renderedHtml: existing?.renderedHtml || defaultHtml,
  };
}

export async function releaseEngineerEmploymentContractForPipeline(
  pipelineRequestId: string,
  custom?: { documentTitle?: string; renderedHtml?: string }
) {
  const prep = await prepareEngineerEmploymentContractDraft(pipelineRequestId);
  if ("error" in prep) {
    return { error: prep.error, status: prep.status };
  }
  const { pipe, template, existing, engineerName, engineerEmail } = prep;
  const finalTitle = custom?.documentTitle?.trim() || prep.documentTitle;
  const finalHtml = custom?.renderedHtml?.trim()
    ? sanitizeRichHtml(custom.renderedHtml)
    : prep.renderedHtml;

  if (existing) {
    return {
      signatureRequest: existing,
      alreadyReleased: true,
      updatedContent: false,
      engineerEmail,
      engineerName,
      pipe,
    };
  }

  const token = `sign-${crypto.randomBytes(10).toString("hex")}`;
  const created = await prisma.signatureRequest.create({
    data: {
      token,
      documentId: template.id,
      documentTitle: finalTitle,
      documentVersion: template.version,
      renderedHtml: finalHtml,
      clientName: engineerName,
      clientEmail: engineerEmail,
      clientCompany: `${pipe.client.companyName} · ${pipe.talent.profileCode}`,
      pipelineRequestId: null,
      createdBy: `engineer-engagement:${pipe.id}:${pipe.talentId}`,
    },
  });

  if (pipe.stage === "MEETING") {
    await prisma.profileRequest.update({
      where: { id: pipe.id },
      data: { stage: "CONTRACT" },
    });
  }

  return {
    signatureRequest: created,
    alreadyReleased: false,
    updatedContent: false,
    engineerEmail,
    engineerName,
    pipe,
  };
}

export type AgreementDownloadActor =
  | { kind: "admin"; isActive: boolean }
  | { kind: "client"; clientId: string; email: string }
  | { kind: "engineer"; talentId: string; email: string; applicationId?: string | null };

/**
 * Enforces portal-scoped download access for signed legal agreements:
 * - Active Admins can download ALL signed agreements.
 * - Clients can download ONLY their own Client-Company agreements (NDA, MSA, SOW), never Engineer contracts.
 * - Engineers can download ONLY their own Engineer Registration & Employment Agreements, never Client agreements.
 */
export function canDownloadAgreementForActor(
  sigReq: {
    createdBy?: string | null;
    clientEmail: string;
    pipelineClientId?: string | null;
  },
  actor: AgreementDownloadActor
): boolean {
  if (actor.kind === "admin") {
    return Boolean(actor.isActive);
  }

  const createdByTag = String(sigReq.createdBy || "");
  const isEngineerDoc = isEngineerContractTag(createdByTag);

  if (actor.kind === "client") {
    if (isEngineerDoc) return false;
    if (sigReq.pipelineClientId && sigReq.pipelineClientId === actor.clientId) {
      return true;
    }
    return sigReq.clientEmail.toLowerCase().trim() === actor.email.toLowerCase().trim();
  }

  if (actor.kind === "engineer") {
    if (!isEngineerDoc) return false;
    if (createdByTag.endsWith(`:${actor.talentId}`)) {
      return true;
    }
    if (
      actor.applicationId &&
      createdByTag === `careers-registration:${actor.applicationId}`
    ) {
      return true;
    }
    return sigReq.clientEmail.toLowerCase().trim() === actor.email.toLowerCase().trim();
  }

  return false;
}


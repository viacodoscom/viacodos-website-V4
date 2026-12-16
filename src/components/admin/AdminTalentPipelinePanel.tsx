"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  XCircle,
  UserCheck,
  Sparkles,
  Download,
  ExternalLink,
  FileText,
  FileEdit,
  Plus,
  Trash2,
  Users,
  CreditCard,
  Video,
} from "lucide-react";
import { RichTextEditor } from "@/components/RichTextEditor";
import { MeetingTimeWithAllTimezones } from "@/components/TimezoneSchedulingTools";
import { getLiveMeetingPlatformLabel } from "@/lib/interview-policy";
import {
  AdminBillingPlansPanel,
  CompleteThreeWayMeetingModal,
} from "./AdminBillingPlansPanel";
import { CustomInquiryCard, AddCustomRequestModal } from "./AdminCustomRequestsSection";

function safeParseArray<T>(raw: string | null | undefined, fallback: T[]): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function AdminTalentPipelinePanel({
  clients,
  requests,
  inquiries,
  billingPlans = [],
  projectUnits = [],
  engineers = [],
  talentData,
  onReload,
  notify,
}: {
  clients: any[];
  requests: any[];
  inquiries: any[];
  billingPlans?: any[];
  projectUnits?: any[];
  engineers?: any[];
  talentData: { profiles: any[]; metrics: any };
  onReload: () => void;
  notify: (msg: string) => void;
}) {
  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [pipelineTypeFilter, setPipelineTypeFilter] = useState<"ALL" | "NORMAL" | "CUSTOM">("ALL");
  const [pipelineStageFilter, setPipelineStageFilter] = useState<string>("ALL");
  const [inquiryStatusFilter, setInquiryStatusFilter] = useState<string>("ALL");
  const [pipelineSort, setPipelineSort] = useState<"NEWEST" | "OLDEST">("NEWEST");
  const [pipelineSearch, setPipelineSearch] = useState<string>("");
  const [showAddCustomReqModal, setShowAddCustomReqModal] = useState(false);

  // Approve & Create Custom CV modal state (also reused for Custom Client Requests -> Pipeline)
  const [cvModalReq, setCvModalReq] = useState<any | null>(null);
  const [cvModalInquiry, setCvModalInquiry] = useState<any | null>(null);
  const [cvSelectedTalentId, setCvSelectedTalentId] = useState("");
  const [cvTalentSearch, setCvTalentSearch] = useState("");
  const [cvHeadline, setCvHeadline] = useState("");
  const [cvYearsExp, setCvYearsExp] = useState("5");
  const [cvAvailability, setCvAvailability] = useState("IMMEDIATE");
  const [cvTimezone, setCvTimezone] = useState("4–8 hours overlap with US / UK / EU / AU");
  const [cvSummary, setCvSummary] = useState("");
  const [cvSkillsText, setCvSkillsText] = useState("");
  const [cvIndustriesText, setCvIndustriesText] = useState("");
  const [cvProjects, setCvProjects] = useState<
    Array<{ title: string; scope: string; outcome: string }>
  >([]);
  const [cvEduText, setCvEduText] = useState("");
  const [cvCustomHighlights, setCvCustomHighlights] = useState("");
  const [cvScoreTech, setCvScoreTech] = useState("95/100");
  const [cvScoreDesign, setCvScoreDesign] = useState("93/100");
  const [cvScoreComm, setCvScoreComm] = useState("96/100");
  const [cvIsProjectBased, setCvIsProjectBased] = useState(false);
  const [cvPlanTitle, setCvPlanTitle] = useState("");
  const [cvPlanDeadline, setCvPlanDeadline] = useState("");
  const [cvPlanCountry, setCvPlanCountry] = useState("");
  const [cvPlanSavings, setCvPlanSavings] = useState("");
  const [cvPlanExpertise, setCvPlanExpertise] = useState("");
  const [cvPlanDescription, setCvPlanDescription] = useState("");
  const [cvNotes, setCvNotes] = useState("");
  const [cvPdfFile, setCvPdfFile] = useState<File | null>(null);
  const [cvSubmitting, setCvSubmitting] = useState(false);

  // Step 4 Done Meeting + Admin Pricing modal state
  const [doneMeetingModal, setDoneMeetingModal] = useState<{
    requestId: string;
    label: string;
  } | null>(null);

  // Step 3 Via Codos Agent Interview Done + Send Recording Link modal state
  const [agentDoneModal, setAgentDoneModal] = useState<{
    requestId: string;
    interviewId?: string;
    label: string;
    recordingUrl: string;
    notes: string;
  } | null>(null);
  const [savingAgentDone, setSavingAgentDone] = useState(false);

  // Admin Pre-Send / Unsigned Contract Editor Modals (Client NDA/MSA/SOW + Engineer Employment Agreement)
  const [engContractModal, setEngContractModal] = useState<{
    requestId: string;
    label: string;
    signatureId: string | null;
    status: string;
    alreadyReleased: boolean;
    editable: boolean;
    engineerName: string;
    engineerEmail: string;
    documentTitle: string;
    renderedHtml: string;
  } | null>(null);
  const [savingEngContract, setSavingEngContract] = useState(false);

  const [clientContractsModal, setClientContractsModal] = useState<{
    requestId: string;
    label: string;
    contracts: Array<{
      id: string;
      token: string;
      documentTitle: string;
      documentVersion: string;
      renderedHtml: string;
      status: string;
      editable: boolean;
      signedAt: string | null;
    }>;
    selectedId: string;
    notifyClient: boolean;
  } | null>(null);
  const [savingClientContract, setSavingClientContract] = useState(false);

  // Google Drive Recording Storage config state
  const [driveFolderInput, setDriveFolderInput] = useState("");
  const [driveSaJson, setDriveSaJson] = useState("");
  const [driveStatusInfo, setDriveStatusInfo] = useState<{
    folderId: string | null;
    folderUrl: string | null;
    hasCredentials: boolean;
    hasOAuthClient?: boolean;
    authMode: string;
    clientEmailHint: string | null;
    source: string;
  } | null>(null);
  const [savingDriveConfig, setSavingDriveConfig] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      const driveErr = qs.get("driveError");
      const driveOk = qs.get("driveConnected");
      if (driveOk === "1") {
        notify("Google Drive connected via OAuth 2.0! Meeting & interview recordings will now upload automatically.");
        window.history.replaceState(null, "", "/admin?tab=PIPELINE");
      } else if (driveErr) {
        notify(driveErr);
        window.history.replaceState(null, "", "/admin?tab=PIPELINE");
      }
    }
    void fetch("/api/admin/integrations/google-drive")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setDriveStatusInfo(d);
          if (d.folderUrl || d.folderId) {
            setDriveFolderInput(d.folderUrl || d.folderId || "");
          }
        }
      })
      .catch(() => {});
  }, []);

  const saveDriveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDriveConfig(true);
    try {
      const res = await fetch("/api/admin/integrations/google-drive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folderUrlOrId: driveFolderInput.trim(),
          serviceAccountJson: driveSaJson.trim() || undefined,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        setDriveSaJson("");
        notify("Saved Google Drive recording storage configuration!");
        const refreshed = await fetch("/api/admin/integrations/google-drive").then((r) =>
          r.json()
        );
        setDriveStatusInfo(refreshed);
      } else {
        notify(d.error || "Failed to save Google Drive config.");
      }
    } finally {
      setSavingDriveConfig(false);
    }
  };

  const verifyClient = async (clientId: string, status: "VERIFIED" | "REJECTED") => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "VERIFY_CLIENT",
        clientId,
        status,
        notes: status === "VERIFIED" ? "Company verified by Admin." : "Verification declined.",
      }),
    });
    if (res.ok) {
      notify(`Client marked ${status}`);
      onReload();
    }
  };

  const applyTalentDefaultsForInquiry = (talent: any, inq: any) => {
    const talentSkills = safeParseArray<string>(talent?.skillsJson, []);
    const talentProjects = safeParseArray<{ title: string; scope: string; outcome: string }>(
      talent?.projectsJson,
      []
    );
    const talentIndustries = safeParseArray<string>(talent?.industriesJson, []);
    const reqSkills = String(inq?.skillsText || "")
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean);
    const mergedSkills = Array.from(new Set([...reqSkills, ...talentSkills]));

    setCvHeadline(inq?.roleNeeded || talent?.roleTitle || "");
    setCvYearsExp(String(talent?.yearsExperience ?? 5));
    setCvAvailability(talent?.availability || "IMMEDIATE");
    setCvTimezone(inq?.timezoneOverlap || "4–8 hours overlap with US / UK / EU / AU");
    setCvSummary(talent?.summary || "");
    setCvSkillsText(mergedSkills.join(", "));
    setCvIndustriesText(talentIndustries.join(", "));
    setCvProjects(
      talentProjects.length > 0
        ? talentProjects
        : [
            {
              title: `${talent?.domainName || inq?.domain || "Enterprise"} Delivery Engagement`,
              scope: `Matched for ${inq?.company || inq?.name} (${inq?.referenceCode}) requirements.`,
              outcome: "Production-grade architecture with automated QA & CI/CD.",
            },
          ]
    );
    setCvEduText("");
    setCvCustomHighlights(
      `Tailored for ${inq?.company || inq?.name} (${inq?.referenceCode}): ${inq?.roleNeeded || inq?.domain || "Dedicated Specialist"}${inq?.timeline ? ` · Timeline: ${inq.timeline}` : ""}.`
    );
    setCvScoreTech("95/100");
    setCvScoreDesign("93/100");
    setCvScoreComm("96/100");
    const isProjectQuote = String(inq?.engagementModel || "").toUpperCase() === "PROJECT_BASED";
    setCvIsProjectBased(isProjectQuote);
    if (isProjectQuote) {
      const msgText = String(inq?.message || "");
      const readField = (prefix: string) => {
        const line = msgText
          .split(/\r?\n/)
          .find((l) => l.trim().toLowerCase().startsWith(prefix.toLowerCase()));
        return line ? line.slice(line.indexOf(":") + 1).trim() : "";
      };
      const splitIdx = msgText.indexOf("\n\n");
      const scopeBody = splitIdx >= 0 ? msgText.slice(splitIdx + 2).trim() : msgText.trim();
      setCvPlanTitle(readField("Project:") || inq?.roleNeeded || "Project-Based Delivery Plan");
      setCvPlanDeadline(
        readField("Deadline:") || String(inq?.timeline || "").replace(/^Deadline:\s*/i, "").trim()
      );
      setCvPlanCountry(readField("Country Market:"));
      setCvPlanSavings(readField("Cost Saving Expectation:"));
      setCvPlanExpertise(readField("Expertise Level:") || inq?.roleNeeded || "");
      setCvPlanDescription(scopeBody);
    } else {
      setCvPlanTitle("");
      setCvPlanDeadline("");
      setCvPlanCountry("");
      setCvPlanSavings("");
      setCvPlanExpertise("");
      setCvPlanDescription("");
    }
    setCvNotes(
      isProjectQuote
        ? `Project Quote ${inq?.referenceCode || ""} approved — anonymized CV + Project Plan & Deadline interface attached for Step 2.`
        : `Custom CV matched & tailored from request ${inq?.referenceCode || ""} for Agent interview & 6-stage pipeline.`
    );
  };

  const openCustomCvFromInquiry = (inq: any) => {
    const profiles = talentData.profiles || [];
    const domainLower = String(inq?.domain || "").toLowerCase();
    const roleLower = String(inq?.roleNeeded || "").toLowerCase();
    const bestMatch =
      profiles.find(
        (p) =>
          p.placementStatus === "AVAILABLE" &&
          ((domainLower && String(p.domainName || "").toLowerCase().includes(domainLower.split(" ")[0])) ||
            (roleLower && String(p.roleTitle || "").toLowerCase().includes(roleLower.split(" ")[0])))
      ) ||
      profiles.find((p) => p.placementStatus === "AVAILABLE") ||
      profiles[0] ||
      null;

    setCvModalReq(null);
    setCvModalInquiry(inq);
    setCvTalentSearch("");
    setCvSelectedTalentId(bestMatch?.id || "");
    setCvPdfFile(null);
    if (bestMatch) {
      applyTalentDefaultsForInquiry(bestMatch, inq);
    }
  };

  const openCustomCvModal = (r: any) => {
    const released = r.releasedDossier || null;
    const talentSkills = safeParseArray<string>(r.talent?.skillsJson, []);
    const talentProjects = safeParseArray<{ title: string; scope: string; outcome: string }>(
      r.talent?.projectsJson,
      []
    );
    const talentIndustries = safeParseArray<string>(r.talent?.industriesJson, []);
    const submittedSkills: string[] = Array.isArray(r.submittedCv?.skills)
      ? r.submittedCv.skills
      : [];

    setCvModalInquiry(null);
    setCvSelectedTalentId("");
    setCvTalentSearch("");
    setCvModalReq(r);
    setCvHeadline(released?.headline || r.talent?.roleTitle || "");
    setCvYearsExp(
      String(
        released?.yearsExperience ??
          r.submittedCv?.yearsExperience ??
          r.talent?.yearsExperience ??
          5
      )
    );
    setCvAvailability(released?.availability || r.talent?.availability || "IMMEDIATE");
    setCvTimezone(
      released?.timezoneOverlap || "4–8 hours overlap with US / UK / EU / AU"
    );
    setCvSummary(
      released?.executiveSummary ||
        r.talent?.summary ||
        r.submittedCv?.summary ||
        ""
    );
    const combinedSkills =
      released?.architectureStrengths && released.architectureStrengths.length > 0
        ? released.architectureStrengths
        : talentSkills.length > 0
          ? talentSkills
          : submittedSkills;
    setCvSkillsText(combinedSkills.join(", "));
    setCvIndustriesText(
      (released?.industries && released.industries.length > 0
        ? released.industries
        : talentIndustries
      ).join(", ")
    );
    setCvProjects(
      released?.projects && released.projects.length > 0
        ? released.projects.map((p: any) => ({
            title: String(p.title || ""),
            scope: String(p.scope || ""),
            outcome: String(p.outcome || ""),
          }))
        : talentProjects.length > 0
          ? talentProjects
          : [
              {
                title: `${r.talent?.domainName || "Enterprise"} Production Architecture`,
                scope: `End-to-end delivery across ${r.talent?.yearsExperience || 5}+ years of commercial software engagements.`,
                outcome: "Delivered production-grade system with automated QA & CI/CD.",
              },
            ]
    );
    setCvEduText(released?.educationAndCertifications || "");
    setCvCustomHighlights(released?.customHighlights || "");
    setCvScoreTech(released?.vettingScores?.technicalScreening || "95/100");
    setCvScoreDesign(released?.vettingScores?.systemDesign || "93/100");
    setCvScoreComm(released?.vettingScores?.communication || "96/100");
    const plan = released?.projectPlan;
    setCvIsProjectBased(Boolean(plan?.isProjectBased));
    setCvPlanTitle(plan?.planTitle || "");
    setCvPlanDeadline(plan?.deadline || "");
    setCvPlanCountry(plan?.targetCountry || "");
    setCvPlanSavings(plan?.costSavingExpectation || "");
    setCvPlanExpertise(plan?.expertiseLevel || "");
    setCvPlanDescription(plan?.planDescription || "");
    setCvNotes(
      r.adminApprovalNotes ||
        "Approved for full anonymized Custom CV release and Agent interview scheduling."
    );
    setCvPdfFile(null);
  };

  const handleReleaseCustomCv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cvModalReq && !cvModalInquiry) return;
    if (cvModalInquiry && !cvSelectedTalentId) {
      notify("Please select an engineer / specialist profile to match this custom request.");
      return;
    }
    setCvSubmitting(true);
    try {
      const action = cvModalInquiry
        ? "PROMOTE_CUSTOM_REQUEST"
        : cvModalReq.stage === "REQUESTED"
          ? "APPROVE_PROFILE_REQUEST"
          : "UPDATE_RELEASED_CUSTOM_CV";

      const payload: Record<string, any> = {
        action,
        ...(cvModalInquiry
          ? {
              inquiryId: cvModalInquiry.id,
              talentId: cvSelectedTalentId,
              clientId: cvModalInquiry.matchedClientId || undefined,
            }
          : { requestId: cvModalReq.id }),
        notes: cvNotes.trim(),
        customCv: {
          headline: cvHeadline.trim(),
          executiveSummary: cvSummary.trim(),
          yearsExperience: Number(cvYearsExp) || 5,
          availability: cvAvailability.trim() || "IMMEDIATE",
          timezoneOverlap: cvTimezone.trim(),
          architectureStrengths: cvSkillsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          industries: cvIndustriesText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          projects: cvProjects
            .filter((p) => p.title.trim() || p.scope.trim())
            .map((p) => ({
              title: p.title.trim(),
              scope: p.scope.trim(),
              outcome: p.outcome.trim(),
            })),
          educationAndCertifications: cvEduText.trim(),
          customHighlights: cvCustomHighlights.trim(),
          vettingScores: {
            technicalScreening: cvScoreTech.trim() || "95/100",
            systemDesign: cvScoreDesign.trim() || "93/100",
            communication: cvScoreComm.trim() || "96/100",
          },
          projectPlan: cvIsProjectBased
            ? {
                isProjectBased: true,
                planTitle: cvPlanTitle.trim(),
                deadline: cvPlanDeadline.trim(),
                targetCountry: cvPlanCountry.trim(),
                costSavingExpectation: cvPlanSavings.trim(),
                expertiseLevel: cvPlanExpertise.trim(),
                planDescription: cvPlanDescription.trim(),
              }
            : { isProjectBased: false },
          adminNotes: cvNotes.trim(),
        },
      };

      let res: Response;
      if (cvPdfFile) {
        const fd = new FormData();
        fd.append("action", action);
        if (cvModalReq?.id) fd.append("requestId", cvModalReq.id);
        fd.append("payload", JSON.stringify(payload));
        fd.append("customCvFile", cvPdfFile);
        res = await fetch("/api/admin/pipeline", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/admin/pipeline", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const data = await res.json();
      if (res.ok) {
        const wasInquiry = Boolean(cvModalInquiry);
        setCvModalReq(null);
        setCvModalInquiry(null);
        setCvSelectedTalentId("");
        notify(
          wasInquiry
            ? `Sent Custom CV & added ${data?.dossier?.profileCode || "specialist"} to 6-Stage Client Pipeline!`
            : action === "APPROVE_PROFILE_REQUEST"
              ? "Approved profile & released Custom CV to Client Portal!"
              : "Updated released Custom CV for Client Portal!"
        );
        onReload();
      } else {
        notify(data.error || "Failed to release custom CV.");
      }
    } finally {
      setCvSubmitting(false);
    }
  };

  const openCompleteThreeWayModal = (requestId: string, label: string) => {
    setDoneMeetingModal({ requestId, label });
  };

  const markPlaced = async (requestId: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "MARK_PLACED", requestId }),
    });
    if (res.ok) {
      notify("Engineer marked PLACED.");
      onReload();
    }
  };

  const releaseEngineer = async (talentId: string, profileCode: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "RELEASE_ENGINEER", talentId }),
    });
    if (res.ok) {
      notify(`Released ${profileCode} back to Available on Talent Bench.`);
      onReload();
    } else {
      notify("Failed to release engineer.");
    }
  };

  const openEngineerContractEditor = async (requestId: string, label: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "PREVIEW_ENGINEER_CONTRACT", requestId }),
    });
    const d = await res.json();
    if (res.ok && d.draft) {
      setEngContractModal({
        requestId,
        label,
        signatureId: d.draft.signatureId || null,
        status: d.draft.status || "DRAFT",
        alreadyReleased: Boolean(d.draft.alreadyReleased),
        editable: Boolean(d.draft.editable),
        engineerName: d.draft.engineerName || "",
        engineerEmail: d.draft.engineerEmail || "",
        documentTitle: d.draft.documentTitle || "",
        renderedHtml: d.draft.renderedHtml || "",
      });
    } else {
      notify(d.error || "Failed to load engineer employment contract draft.");
    }
  };

  const submitEngineerContractRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!engContractModal) return;
    setSavingEngContract(true);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          engContractModal.alreadyReleased && engContractModal.signatureId
            ? {
                action: "UPDATE_CONTRACT_CONTENT",
                signatureId: engContractModal.signatureId,
                documentTitle: engContractModal.documentTitle,
                renderedHtml: engContractModal.renderedHtml,
                notifyRecipient: true,
              }
            : {
                action: "RELEASE_ENGINEER_CONTRACT",
                requestId: engContractModal.requestId,
                documentTitle: engContractModal.documentTitle,
                renderedHtml: engContractModal.renderedHtml,
              }
        ),
      });
      const d = await res.json();
      if (res.ok) {
        notify(
          engContractModal.alreadyReleased
            ? "Updated unsigned Employment Agreement & notified Engineer!"
            : "Saved & Released customized Employment Agreement to Engineer Portal!"
        );
        setEngContractModal(null);
        onReload();
      } else {
        notify(d.error || "Failed to save & release Employment Agreement.");
      }
    } finally {
      setSavingEngContract(false);
    }
  };

  const openClientContractsEditor = async (requestId: string, label: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "PREPARE_CLIENT_CONTRACTS", requestId }),
    });
    const d = await res.json();
    if (res.ok && Array.isArray(d.contracts) && d.contracts.length > 0) {
      const firstEditable = d.contracts.find((c: any) => c.editable) || d.contracts[0];
      setClientContractsModal({
        requestId,
        label,
        contracts: d.contracts,
        selectedId: firstEditable.id,
        notifyClient: true,
      });
    } else {
      notify(d.error || "Failed to load client contracts.");
    }
  };

  const submitClientContractEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientContractsModal) return;
    const current = clientContractsModal.contracts.find(
      (c) => c.id === clientContractsModal.selectedId
    );
    if (!current || !current.editable) return;
    setSavingClientContract(true);
    try {
      const res = await fetch("/api/admin/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_CONTRACT_CONTENT",
          signatureId: current.id,
          documentTitle: current.documentTitle,
          renderedHtml: current.renderedHtml,
          notifyRecipient: clientContractsModal.notifyClient,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        notify(
          `Saved "${current.documentTitle}"${clientContractsModal.notifyClient ? " & sent to Client Portal" : ""}.`
        );
        onReload();
      } else {
        notify(d.error || "Failed to update client contract.");
      }
    } finally {
      setSavingClientContract(false);
    }
  };

  const updateInquiry = async (inquiryId: string, status: string) => {
    const res = await fetch("/api/admin/pipeline", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_INQUIRY_STATUS", inquiryId, status }),
    });
    if (res.ok) {
      notify(`Inquiry status updated to ${status}`);
      onReload();
    }
  };

  return (
    <div className="space-y-8">
      {/* Sample vs Real Ratio Tracker */}
      <div className="rounded-2xl border border-[#0A192F]/20 bg-[#0A192F] text-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
              Talent Bench Composition (Sample vs Real Ratio)
            </div>
            <div className="font-heading text-2xl font-extrabold mt-1">
              {talentData.metrics?.realCount || 0} Real Profiles /{" "}
              {talentData.metrics?.sampleCount || 0} Sample Profiles (
              {talentData.metrics?.realRatioPct || 0}% Real)
            </div>
          </div>
          <div className="text-xs text-slate-300">
            Total Published Bench: <strong>{talentData.metrics?.totalPublished || 0}</strong>
          </div>
        </div>
        <div className="mt-4 h-3 w-full rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full bg-emerald-400 transition-all"
            style={{ width: `${talentData.metrics?.realRatioPct || 0}%` }}
          />
        </div>
      </div>

      {/* 1. Client Verification Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
          Client Company Verification ({clients.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {clients.map((c) => (
            <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-bold text-sm text-[#0A0F1A]">
                  {c.companyName} — {c.name} ({c.email})
                </div>
                <div className="text-slate-500">
                  {c.companyCountry || "Global"} · {c.companyWebsite || "No website"} · Status:{" "}
                  <strong>{c.verificationStatus}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {c.verificationStatus === "VERIFIED" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-3 py-1.5 font-bold">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => verifyClient(c.id, "VERIFIED")}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800 transition"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                  </button>
                )}
                {c.verificationStatus !== "VERIFIED" && c.verificationStatus !== "REJECTED" ? (
                  <button
                    type="button"
                    onClick={() => verifyClient(c.id, "REJECTED")}
                    className="inline-flex items-center gap-1 rounded-full border border-red-300 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50 transition"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                ) : c.verificationStatus === "REJECTED" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-100 text-red-700 px-3 py-1.5 font-bold">
                    <XCircle className="h-3.5 w-3.5" /> Rejected
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 1.5 Google Drive AI Interview Recording Storage Config */}
      <form
        onSubmit={saveDriveConfig}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
              Google Drive Recording Archive (Meetings &amp; AI Interviews)
            </h3>
            <p className="text-xs text-slate-500">
              All Online Meeting &amp; AI Interview recordings are automatically named{" "}
              <code>StaffID - Client Company - YYYY-MM-DD HH-mm-ss.webm</code> and uploaded to the configured Google Drive folder.
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-bold ${
              driveStatusInfo?.folderId && driveStatusInfo?.hasCredentials
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {driveStatusInfo?.folderId && driveStatusInfo?.hasCredentials
              ? `Connected (${driveStatusInfo.authMode})`
              : driveStatusInfo?.folderId
                ? "Folder Set · Credentials Needed"
                : "Configure Drive Folder & Credentials"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Target Google Drive Folder URL or Folder ID
            </label>
            <input
              type="text"
              value={driveFolderInput}
              onChange={(e) => setDriveFolderInput(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Google Service Account JSON (optional if set via .env)
            </label>
            <input
              type="password"
              value={driveSaJson}
              onChange={(e) => setDriveSaJson(e.target.value)}
              placeholder={
                driveStatusInfo?.clientEmailHint
                  ? `Configured (${driveStatusInfo.clientEmailHint}) — paste to replace`
                  : '{"type":"service_account","client_email":...,"private_key":...}'
              }
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-3">
            {driveStatusInfo?.folderUrl ? (
              <a
                href={driveStatusInfo.folderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#1D4ED8] hover:underline"
              >
                Open Configured Google Drive Folder <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span className="text-[11px] text-slate-500">
                Connect Google OAuth below or paste Service Account JSON to authorize uploads.
              </span>
            )}
            {driveStatusInfo?.hasOAuthClient && (
              <a
                href="/api/admin/integrations/google-drive/oauth/start"
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {driveStatusInfo.hasCredentials && driveStatusInfo.authMode === "OAUTH_REFRESH"
                  ? "Reconnect Google Drive (OAuth)"
                  : "Connect Google Drive (OAuth)"}
              </a>
            )}
          </div>
          <button
            type="submit"
            disabled={savingDriveConfig}
            className="rounded-full bg-[#0A192F] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {savingDriveConfig ? "Saving..." : "Save Google Drive Settings"}
          </button>
        </div>
      </form>

      {/* 2. Client Profile Requests & Hiring Pipeline (Normal + Custom Requests unified) */}
      {(() => {
        const isCustomReq = (reqItem: any) =>
          String(reqItem?.requestNotes || "").includes("[Custom Request ");
        const extractCustomRef = (reqItem: any) => {
          const match = String(reqItem?.requestNotes || "").match(
            /\[Custom Request (VC-REQ-[A-Z0-9-]+)\]/i
          );
          return match?.[1] || "Custom";
        };
        const pendingInquiries = inquiries.filter(
          (inq) => !Array.isArray(inq.linkedRequests) || inq.linkedRequests.length === 0
        );
        const normalCount = requests.filter((reqItem) => !isCustomReq(reqItem)).length;
        const promotedCustomCount = requests.filter((reqItem) => isCustomReq(reqItem)).length;
        const customTotalCount = promotedCustomCount + pendingInquiries.length;
        const allTotalCount = requests.length + pendingInquiries.length;

        const filteredRequests = requests.filter((reqItem) => {
          const isCustom = isCustomReq(reqItem);
          if (pipelineTypeFilter === "NORMAL" && isCustom) return false;
          if (pipelineTypeFilter === "CUSTOM" && !isCustom) return false;
          if (
            pipelineStageFilter !== "ALL" &&
            String(reqItem.stage || "").toUpperCase() !== pipelineStageFilter
          ) {
            return false;
          }
          const q = pipelineSearch.trim().toLowerCase();
          if (q) {
            const hay = `${reqItem.talent?.profileCode || ""} ${reqItem.client?.companyName || ""} ${reqItem.client?.name || ""} ${reqItem.talent?.roleTitle || ""} ${reqItem.requestNotes || ""}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        const filteredPendingInquiries =
          pipelineTypeFilter === "NORMAL" ||
          (pipelineStageFilter !== "ALL" && pipelineStageFilter !== "REQUESTED")
            ? []
            : pendingInquiries.filter((inq) => {
                if (
                  pipelineTypeFilter === "CUSTOM" &&
                  inquiryStatusFilter !== "ALL" &&
                  String(inq.status || "NEW").toUpperCase() !== inquiryStatusFilter
                ) {
                  return false;
                }
                const q = pipelineSearch.trim().toLowerCase();
                if (q) {
                  const hay = `${inq.referenceCode || ""} ${inq.name || ""} ${inq.email || ""} ${inq.company || ""} ${inq.domain || ""} ${inq.roleNeeded || ""} ${inq.skillsText || ""} ${inq.message || ""}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              });

        const totalFiltered = filteredRequests.length + filteredPendingInquiries.length;

        const parseTimeMs = (val: unknown) => {
          const ts = val ? new Date(String(val)).getTime() : 0;
          return Number.isFinite(ts) ? ts : 0;
        };

        const unifiedItems = [
          ...filteredPendingInquiries.map((inq) => ({
            kind: "INQUIRY" as const,
            item: inq,
            createdMs: parseTimeMs(inq.createdAt),
          })),
          ...filteredRequests.map((r) => ({
            kind: "REQUEST" as const,
            item: r,
            createdMs: parseTimeMs(r.createdAt),
          })),
        ].sort((a, b) =>
          pipelineSort === "OLDEST" ? a.createdMs - b.createdMs : b.createdMs - a.createdMs
        );

        const TYPE_TABS: Array<{ id: "ALL" | "NORMAL" | "CUSTOM"; label: string; count: number }> = [
          { id: "ALL", label: "ALL", count: allTotalCount },
          { id: "NORMAL", label: "NORMAL REQUEST", count: normalCount },
          { id: "CUSTOM", label: "CUSTOM REQUEST", count: customTotalCount },
        ];

        return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
              Profile Requests &amp; 6-Stage Pipeline ({totalFiltered}
              {totalFiltered !== allTotalCount ? ` of ${allTotalCount}` : ""})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Unified view of normal bench requests and custom client requests — filter by type, customize &amp; release CVs, and manage all 6 stages.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddCustomReqModal(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8] transition"
          >
            <Plus className="h-3.5 w-3.5" /> Add Custom Request
          </button>
        </div>

        {/* Request Type Pill Tabs (All / Normal Request / Custom Request) & Stage / Search Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {TYPE_TABS.map((t) => {
              const active = pipelineTypeFilter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPipelineTypeFilter(t.id)}
                  className={`rounded-full px-3.5 py-1.5 text-[11px] font-bold transition ${
                    active
                      ? "bg-[#0A192F] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {t.label} ({t.count})
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {pipelineTypeFilter === "CUSTOM" && (
              <select
                value={inquiryStatusFilter}
                onChange={(e) => setInquiryStatusFilter(e.target.value)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700"
              >
                <option value="ALL">All Custom Statuses</option>
                <option value="NEW">NEW</option>
                <option value="CONTACTED">CONTACTED</option>
                <option value="QUALIFIED">QUALIFIED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            )}
            <select
              value={pipelineStageFilter}
              onChange={(e) => setPipelineStageFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700"
            >
              <option value="ALL">All Stages</option>
              <option value="REQUESTED">REQUESTED</option>
              <option value="APPROVED">APPROVED</option>
              <option value="INTERVIEW">INTERVIEW</option>
              <option value="MEETING">MEETING</option>
              <option value="CONTRACT">CONTRACT</option>
              <option value="PAYMENT">PAYMENT</option>
              <option value="HIRED">HIRED</option>
            </select>
            <select
              value={pipelineSort}
              onChange={(e) => setPipelineSort(e.target.value === "OLDEST" ? "OLDEST" : "NEWEST")}
              aria-label="Sort requests"
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700"
            >
              <option value="NEWEST">Newest to Oldest</option>
              <option value="OLDEST">Oldest to Newest</option>
            </select>
            <input
              type="text"
              value={pipelineSearch}
              onChange={(e) => setPipelineSearch(e.target.value)}
              placeholder="Filter by VC code, company, role, skills..."
              className="w-56 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-[11px] focus:border-[#0A192F] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {totalFiltered === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
            <p>No requests match the selected tab/filter.</p>
            <button
              type="button"
              onClick={() => {
                setPipelineTypeFilter("ALL");
                setPipelineStageFilter("ALL");
                setInquiryStatusFilter("ALL");
                setPipelineSort("NEWEST");
                setPipelineSearch("");
              }}
              className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-[#0A192F] hover:bg-slate-50"
            >
              Reset Filters
            </button>
          </div>
        ) : (
        <div className="divide-y divide-slate-100">
          {unifiedItems.map((entry) => {
            if (entry.kind === "INQUIRY") {
              const inq = entry.item;
              return (
                <CustomInquiryCard
                  key={`inq-${inq.id}`}
                  inq={inq}
                  onUpdateStatus={updateInquiry}
                  onOpenSendCustomCv={openCustomCvFromInquiry}
                />
              );
            }
            const r = entry.item;
            return (
            <div key={r.id} className="py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded">
                    {r.talent.profileCode}
                  </span>
                  <strong className="text-sm text-[#0A0F1A]">{r.client.companyName}</strong>
                  {isCustomReq(r) ? (
                    <span className="rounded-full bg-indigo-100 text-indigo-800 px-2.5 py-0.5 font-bold">
                      Custom Request ({extractCustomRef(r)})
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 text-slate-700 px-2.5 py-0.5 font-bold">
                      Normal Request
                    </span>
                  )}
                  <span className="rounded-full bg-sky-100 text-sky-800 px-2.5 py-0.5 font-bold">
                    {r.stage}
                  </span>
                  {r.talent.placementStatus === "PLACED" && (
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-bold">
                      PLACED
                    </span>
                  )}
                  {r.engineerContract?.status === "SIGNED" && (
                    <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 font-bold">
                      Engineer Agreement Signed
                    </span>
                  )}
                  {r.engineerContract && r.engineerContract.status !== "SIGNED" && (
                    <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 font-bold">
                      Engineer Agreement Pending Sign
                    </span>
                  )}
                  {(() => {
                    const plan = billingPlans.find((bp: any) => bp.pipelineRequestId === r.id);
                    if (!plan && !["CONTRACT", "PAYMENT", "HIRED"].includes(r.stage)) return null;
                    if (!plan || !plan.priceConfigured) {
                      return (
                        <button
                          type="button"
                          onClick={() =>
                            document
                              .getElementById("admin-billing-plans-section")
                              ?.scrollIntoView({ behavior: "smooth" })
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 font-bold hover:bg-amber-200"
                        >
                          <CreditCard className="h-3 w-3" /> Set Plan &amp; Price →
                        </button>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          document
                            .getElementById("admin-billing-plans-section")
                            ?.scrollIntoView({ behavior: "smooth" })
                        }
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold border ${
                          plan.paymentGateLocked
                            ? "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200"
                            : "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100"
                        }`}
                      >
                        <CreditCard className="h-3 w-3" />
                        {String(plan.planType || "MONTHLY").replace("_", "-")} · $
                        {Number(plan.fullMonthlyRateUsd || 0).toLocaleString()} (Due: $
                        {Number(plan.amountDueNowUsd || 0).toLocaleString()})
                        {plan.paymentGateLocked ? " · Locked" : ""}
                      </button>
                    );
                  })()}
                </div>
                <div className="text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Role: {r.talent.roleTitle} · Interviews: {r.interviews?.length || 0} · Meetings:{" "}
                    {r.meetings?.length || 0}
                    {r.createdAt ? ` · ${new Date(r.createdAt).toLocaleString()}` : ""}
                  </span>
                  {r.meetings?.[0]?.meetingLink && (() => {
                    const mt = r.meetings[0];
                    const rawLink = String(mt.externalMeetingUrl || mt.meetingLink || "").trim();
                    const isExternal = /^https?:\/\//i.test(rawLink);
                    const codeMatch = rawLink.match(/(3way-[a-z0-9-]+|mgmt-[a-z0-9-]+)$/i);
                    const href = isExternal
                      ? rawLink
                      : codeMatch
                        ? `/admin/meeting/${codeMatch[1]}`
                        : rawLink;
                    const platLabel = mt.meetingPlatform
                      ? getLiveMeetingPlatformLabel(mt.meetingPlatform, rawLink)
                      : isExternal
                        ? "Third-Party Meeting"
                        : "Management Room";
                    return (
                      <div className="w-full mt-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 px-2.5 py-2 text-[11px] text-slate-700 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-indigo-950">
                            Step 4 ({platLabel}) · {mt.status}
                          </span>
                          <a
                            href={href}
                            target={isExternal ? "_blank" : undefined}
                            rel={isExternal ? "noopener noreferrer" : undefined}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#0A192F]"
                          >
                            Join {isExternal ? platLabel : "Room"} →
                          </a>
                        </div>
                        <div className="truncate">
                          <strong>Link:</strong>{" "}
                          <a
                            href={href}
                            target={isExternal ? "_blank" : undefined}
                            rel={isExternal ? "noopener noreferrer" : undefined}
                            className="text-[#1D4ED8] underline break-all"
                          >
                            {rawLink}
                          </a>
                        </div>
                        {(mt.externalMeetingId || mt.externalMeetingPassword) && (
                          <div className="flex flex-wrap gap-3">
                            {mt.externalMeetingId && (
                              <span>
                                <strong>Meeting ID:</strong>{" "}
                                <code className="font-mono bg-white px-1 rounded border border-slate-200">
                                  {mt.externalMeetingId}
                                </code>
                              </span>
                            )}
                            {mt.externalMeetingPassword && (
                              <span>
                                <strong>Password:</strong>{" "}
                                <code className="font-mono bg-white px-1 rounded border border-slate-200">
                                  {mt.externalMeetingPassword}
                                </code>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {r.interviews?.find((iv: any) => iv.driveFileUrl || iv.recordingUrl) && (() => {
                    const recIv = r.interviews.find(
                      (iv: any) => iv.driveFileUrl || iv.recordingUrl
                    );
                    return recIv.driveFileUrl ? (
                      <a
                        href={recIv.driveFileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:underline"
                      >
                        Interview Video (Drive) →
                      </a>
                    ) : (
                      <a
                        href={recIv.recordingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:underline"
                      >
                        Interview Video ({recIv.driveUploadStatus || "Local"}) →
                      </a>
                    );
                  })()}
                </div>
                {(() => {
                  const liveIv = r.interviews?.find(
                    (iv: any) =>
                      iv.interviewMode === "LIVE" &&
                      (iv.externalMeetingUrl || iv.meetingUrl || iv.meetingCode)
                  );
                  if (!liveIv) return null;
                  const joinHref =
                    liveIv.externalMeetingUrl ||
                    (liveIv.meetingCode ? `/admin/meeting/${liveIv.meetingCode}` : liveIv.meetingUrl);
                  const isExt = Boolean(liveIv.externalMeetingUrl);
                  const platformLabel = isExt
                    ? getLiveMeetingPlatformLabel(liveIv.meetingPlatform, liveIv.externalMeetingUrl)
                    : "Via Codos Live Meeting";
                  return (
                    <div className="mt-2 rounded-xl border border-sky-200 bg-sky-50/60 p-3 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-[#0A192F] text-sky-200 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                            Step 3: {platformLabel}
                          </span>
                          <span className="rounded-full bg-white border border-sky-200 text-[#1D4ED8] px-2 py-0.5 text-[10px] font-bold">
                            {liveIv.status}
                          </span>
                        </div>
                        {joinHref && (
                          <a
                            href={joinHref}
                            target={isExt ? "_blank" : undefined}
                            rel={isExt ? "noopener noreferrer" : undefined}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#0A192F] transition"
                          >
                            <Video className="h-3 w-3" />
                            Join {isExt ? platformLabel : "Meeting Room"}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <MeetingTimeWithAllTimezones
                        scheduledSlot={liveIv.scheduledSlot}
                        timezone={liveIv.timezone}
                      />
                      {isExt && (
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700 pt-0.5">
                          <span className="break-all">
                            <strong>Link:</strong>{" "}
                            <a
                              href={liveIv.externalMeetingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#1D4ED8] underline font-medium"
                            >
                              {liveIv.externalMeetingUrl}
                            </a>
                          </span>
                          {liveIv.externalMeetingId && (
                            <span>
                              <strong>ID:</strong>{" "}
                              <code className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                                {liveIv.externalMeetingId}
                              </code>
                            </span>
                          )}
                          {liveIv.externalMeetingPassword && (
                            <span>
                              <strong>Password:</strong>{" "}
                              <code className="font-mono bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                                {liveIv.externalMeetingPassword}
                              </code>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {(() => {
                  const agentIv = r.interviews?.find((iv: any) => iv.interviewMode === "AGENT");
                  if (!agentIv) return null;
                  const agentQuestions = safeParseArray<string>(agentIv.questionsJson, [])
                    .map((q) => String(q || "").trim())
                    .filter(Boolean);
                  const recLink = agentIv.recordingUrl || agentIv.driveFileUrl || "";
                  return (
                    <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-[#0A192F] text-sky-200 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                            Step 3: Via Codos Agent Interview
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              agentIv.status === "COMPLETED"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-white border border-indigo-200 text-[#1D4ED8]"
                            }`}
                          >
                            {agentIv.status}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAgentDoneModal({
                              requestId: r.id,
                              interviewId: agentIv.id,
                              label: `${r.client.companyName} / ${r.talent.profileCode}`,
                              recordingUrl: recLink,
                              notes: agentIv.aiSummary || "",
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 transition"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {agentIv.status === "COMPLETED"
                            ? "Update Recording Link"
                            : "Done & Send Recording Link"}
                        </button>
                      </div>
                      <MeetingTimeWithAllTimezones
                        scheduledSlot={agentIv.scheduledSlot}
                        timezone={agentIv.timezone}
                      />
                      <div className="rounded-lg border border-indigo-100 bg-white px-2.5 py-2 text-[11px] text-slate-700">
                        <div className="font-bold text-[#0A0F1A] mb-0.5">
                          Client Optional Interview Questions:
                        </div>
                        {agentQuestions.length > 0 ? (
                          <ul className="list-disc pl-4 space-y-0.5">
                            {agentQuestions.map((q, qi) => (
                              <li key={qi}>{q}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-slate-500">
                            No custom questions submitted — conduct standard Via Codos screening.
                          </span>
                        )}
                      </div>
                      {recLink && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <strong className="text-emerald-900">Shared Recording Link:</strong>
                          <a
                            href={recLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-emerald-700 underline break-all"
                          >
                            {recLink}
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {r.stage === "REQUESTED" ? (
                  <button
                    type="button"
                    onClick={() => openCustomCvModal(r)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-4 py-1.5 font-bold text-white hover:bg-[#1D4ED8] transition"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Approve Profile Release &amp; Create CV
                  </button>
                ) : r.stage !== "REJECTED" ? (
                  <>
                    {!(r.isCustomCvLocked ?? Boolean(r.releasedDossierJson)) ? (
                      <button
                        type="button"
                        onClick={() => openCustomCvModal(r)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#1D4ED8] bg-white px-3 py-1.5 font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white transition"
                      >
                        <FileText className="h-3.5 w-3.5" /> Edit / Release Custom CV
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Custom CV Released (Locked)
                      </span>
                    )}
                    {r.releasedDossierJson && (
                      <a
                        href={`/api/portal/requests/${r.id}/cv`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-[#0A192F]"
                      >
                        <ExternalLink className="h-3 w-3" /> View Client CV
                      </a>
                    )}
                  </>
                ) : null}
                {r.stage !== "REQUESTED" &&
                  r.stage !== "REJECTED" &&
                  !["CONTRACT", "PAYMENT", "HIRED"].includes(r.stage) &&
                  !r.interviews?.some((iv: any) => iv.status === "COMPLETED") && (
                    <button
                      type="button"
                      onClick={() => {
                        const existingIv = r.interviews?.[0];
                        setAgentDoneModal({
                          requestId: r.id,
                          interviewId: existingIv?.id,
                          label: `${r.client.companyName} / ${r.talent.profileCode}`,
                          recordingUrl: existingIv?.recordingUrl || existingIv?.driveFileUrl || "",
                          notes: existingIv?.aiSummary || "",
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#1D4ED8] bg-white px-3.5 py-1.5 font-bold text-[#1D4ED8] hover:bg-sky-50 transition"
                    >
                      <Video className="h-3.5 w-3.5" /> Done Agent Interview &amp; Send Recording
                    </button>
                  )}
                {r.stage !== "REQUESTED" &&
                  r.stage !== "REJECTED" &&
                  !["CONTRACT", "PAYMENT", "HIRED"].includes(r.stage) &&
                  !r.meetings?.some((m: any) => m.status === "COMPLETED") && (
                    <button
                      type="button"
                      onClick={() =>
                        openCompleteThreeWayModal(
                          r.id,
                          `${r.client.companyName} / ${r.talent.profileCode}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-700 transition"
                    >
                      Complete 3-Way Session / Done Meeting ✓
                    </button>
                  )}
                {r.stage !== "HIRED" && r.stage !== "REQUESTED" && (
                  <button
                    type="button"
                    onClick={() => markPlaced(r.id)}
                    className="rounded-full border border-emerald-700 px-3.5 py-1.5 font-bold text-emerald-800 hover:bg-emerald-50"
                  >
                    Mark Placed
                  </button>
                )}
                {(r.meetings?.some((m: any) => m.status === "COMPLETED") ||
                  ["CONTRACT", "PAYMENT", "HIRED"].includes(r.stage)) && (
                  <button
                    type="button"
                    onClick={() =>
                      void openClientContractsEditor(
                        r.id,
                        `${r.client.companyName} / ${r.talent.profileCode}`
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 font-bold transition ${
                      r.isClientContractsLocked
                        ? "border border-slate-300 bg-white text-slate-700 hover:border-[#0A192F]"
                        : "bg-[#0A192F] text-white hover:bg-[#1D4ED8]"
                    }`}
                  >
                    {r.isClientContractsLocked ? (
                      <>
                        <ExternalLink className="h-3.5 w-3.5" /> View Client Contracts (Locked)
                      </>
                    ) : (
                      <>
                        <FileEdit className="h-3.5 w-3.5" /> Edit Client Contracts (NDA · MSA · SOW)
                      </>
                    )}
                  </button>
                )}
                {!r.engineerContract &&
                  (r.meetings?.some((m: any) => m.status === "COMPLETED") ||
                    ["CONTRACT", "PAYMENT", "HIRED"].includes(r.stage)) && (
                    <button
                      type="button"
                      onClick={() =>
                        void openEngineerContractEditor(
                          r.id,
                          `${r.client.companyName} / ${r.talent.profileCode}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-700 px-3.5 py-1.5 font-bold text-white hover:bg-indigo-800"
                    >
                      <FileEdit className="h-3.5 w-3.5" /> Edit &amp; Send Employment Agreement to Engineer
                    </button>
                  )}
                {r.engineerContract?.status === "SIGNED" && r.engineerContract.pdfUrl && (
                  <a
                    href={r.engineerContract.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Download className="h-3 w-3" /> Engineer Agreement PDF
                  </a>
                )}
                {r.engineerContract && r.engineerContract.status !== "SIGNED" && (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 font-bold text-indigo-800">
                      <CheckCircle2 className="h-3 w-3" /> Engineer Contract Released (Locked)
                    </span>
                    <a
                      href={`/sign/${r.engineerContract.token}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      <ExternalLink className="h-3 w-3" /> View Engineer Agreement
                    </a>
                  </>
                )}
                {(r.talent.placementStatus === "PLACED" ||
                  !["REJECTED", "RELEASED"].includes(r.stage)) && (
                  <button
                    type="button"
                    onClick={() => void releaseEngineer(r.talentId, r.talent.profileCode)}
                    className="rounded-full border border-amber-600 bg-amber-50 px-3.5 py-1.5 font-bold text-amber-800 hover:bg-amber-100"
                  >
                    Release Engineer
                  </button>
                )}
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=FULL_WORK_DOSSIER&month=${encodeURIComponent(reportMonth)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-3 py-1.5 font-bold text-white hover:bg-[#1E3A8A]"
                >
                  <Download className="h-3 w-3" /> Full Work PDF
                </a>
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=MONTHLY_REPORT&month=${encodeURIComponent(reportMonth)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-[#0A192F]"
                >
                  Report (05)
                </a>
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=ONBOARDING`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  Onboarding (07)
                </a>
                <a
                  href={`/api/admin/engineers/${r.talentId}/report?type=OFFBOARDING`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Offboarding (08)
                </a>
              </div>
            </div>
            );
          })}
        </div>
        )}
      </div>
        );
      })()}

      {/* 2B. Assigned Engineers — Full Work Details, Onboarding/Offboarding Checklists & Monthly Performance Reports */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
              Assigned Engineers &amp; Website Work Reports ({engineers.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Download each assigned employee&apos;s complete work dossier alongside Monthly Performance Report (05), Onboarding Checklist (07), and Offboarding Checklist (08) populated with live portal tasks, website assignment, contract, and billing data.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="font-semibold text-slate-600">Report Month:</label>
            <input
              type="month"
              value={reportMonth}
              onChange={(e) => setReportMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        {engineers.length === 0 ? (
          <p className="text-xs text-slate-500">
            No registered or client-assigned engineers found yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {engineers.map((eng: any) => (
              <div
                key={eng.talentId}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold bg-[#0A192F] text-white px-2 py-0.5 rounded">
                      {eng.profileCode}
                    </span>
                    <strong className="text-sm text-[#0A0F1A]">{eng.name}</strong>
                    <span className="text-slate-500">({eng.email})</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        eng.portalStatus === "ACTIVE"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      Portal: {eng.portalStatus}
                    </span>
                    {eng.contractStatus && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                        Contract: {eng.contractStatus}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-600">
                    {eng.roleTitle} · {eng.domainName} · Tasks:{" "}
                    <strong>
                      {eng.taskStats?.done || 0} Done / {eng.taskStats?.inProgress || 0} Active /{" "}
                      {eng.taskStats?.todo || 0} Todo
                    </strong>
                  </div>
                  {eng.assignments && eng.assignments.length > 0 ? (
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {eng.assignments.map((asg: any) => (
                        <span
                          key={asg.pipelineRequestId}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] text-[#0A192F]"
                        >
                          <strong>{asg.clientCompany}</strong>
                          {asg.clientWebsite ? (
                            <span className="text-[#1D4ED8] font-mono">
                              ({asg.clientWebsite})
                            </span>
                          ) : (
                            <span className="text-slate-500">(No website on file)</span>
                          )}
                          · {asg.stage}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      Not yet assigned to a client website engagement.
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=FULL_WORK_DOSSIER&month=${encodeURIComponent(reportMonth)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-bold text-white hover:bg-[#0A192F] transition"
                  >
                    <Download className="h-3.5 w-3.5" /> Full Work Detail PDF
                  </a>
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=MONTHLY_REPORT&month=${encodeURIComponent(reportMonth)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white px-3 py-1.5 font-semibold text-[#0A192F] hover:border-[#0A192F]"
                  >
                    <Download className="h-3 w-3" /> Monthly Report (05)
                  </a>
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=ONBOARDING`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Download className="h-3 w-3" /> Onboarding (07)
                  </a>
                  <a
                    href={`/api/admin/engineers/${eng.talentId}/report?type=OFFBOARDING`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <Download className="h-3 w-3" /> Offboarding (08)
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3 & 4. Admin Pricing Plans (Monthly / Weekly / Task-Based: 5% -> 95% -> 100%) & Project Task Units */}
      <AdminBillingPlansPanel
        billingPlans={billingPlans}
        projectUnits={projectUnits}
        onReload={onReload}
        notify={notify}
        showExtras
      />

      {showAddCustomReqModal && (
        <AddCustomRequestModal
          clients={clients}
          onClose={() => setShowAddCustomReqModal(false)}
          onReload={onReload}
          notify={notify}
          onCreatedOpenCustomCv={openCustomCvFromInquiry}
        />
      )}

      {/* Modal: Edit & Send Client Agreements (NDA / MSA / SOW) */}
      {clientContractsModal && (() => {
        const activeContract =
          clientContractsModal.contracts.find((c) => c.id === clientContractsModal.selectedId) ||
          clientContractsModal.contracts[0];
        if (!activeContract) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
            <form
              onSubmit={submitClientContractEdit}
              className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                    Admin Client Contract Editor (NDA · MSA · SOW)
                  </div>
                  <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                    {clientContractsModal.label}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setClientContractsModal(null)}
                  className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600"
                >
                  Close
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {clientContractsModal.contracts.map((c, idx) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setClientContractsModal({
                        ...clientContractsModal,
                        selectedId: c.id,
                      })
                    }
                    className={`rounded-full px-3.5 py-1.5 font-bold transition ${
                      c.id === activeContract.id
                        ? "bg-[#0A192F] text-white"
                        : "border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {idx + 1}. {c.documentTitle.split("—")[0].trim()} ({c.status})
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-bold mb-1">Agreement Title</label>
                <input
                  required
                  disabled={!activeContract.editable}
                  value={activeContract.documentTitle}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClientContractsModal({
                      ...clientContractsModal,
                      contracts: clientContractsModal.contracts.map((c) =>
                        c.id === activeContract.id ? { ...c, documentTitle: val } : c
                      ),
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold disabled:bg-slate-100"
                />
              </div>

              {!activeContract.editable ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2.5">
                  <div className="font-bold text-emerald-900">
                    {activeContract.status === "SIGNED"
                      ? "✓ Already Signed by Client — Cryptographic PDF Archived (Locked)"
                      : "✓ Agreement Released to Client — Locked from Further Editing"}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeContract.status === "SIGNED" ? (
                      <a
                        href={`/api/sign/${activeContract.token}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-4 py-1.5 font-bold text-white"
                      >
                        <Download className="h-3.5 w-3.5" /> Download Signed PDF
                      </a>
                    ) : (
                      <a
                        href={`/sign/${activeContract.token}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-4 py-1.5 font-bold text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> View Released Agreement
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] font-bold mb-1">
                      Contract Content (Editable Before Client Signs)
                    </label>
                    <RichTextEditor
                      value={activeContract.renderedHtml}
                      onChange={(html) => {
                        setClientContractsModal({
                          ...clientContractsModal,
                          contracts: clientContractsModal.contracts.map((c) =>
                            c.id === activeContract.id ? { ...c, renderedHtml: html } : c
                          ),
                        });
                      }}
                    />
                  </div>
                  <label className="flex items-center gap-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={clientContractsModal.notifyClient}
                      onChange={(e) =>
                        setClientContractsModal({
                          ...clientContractsModal,
                          notifyClient: e.target.checked,
                        })
                      }
                    />
                    Send email &amp; Client Portal bell notification when saving
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setClientContractsModal(null)}
                      className="rounded-full border border-slate-300 px-4 py-2 font-semibold"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={savingClientContract}
                      className="rounded-full bg-[#1D4ED8] px-5 py-2 font-bold text-white hover:bg-[#0A192F] disabled:opacity-50"
                    >
                      {savingClientContract
                        ? "Saving..."
                        : clientContractsModal.notifyClient
                          ? "Save & Send to Client Portal"
                          : "Save Contract Changes"}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        );
      })()}

      {/* Modal: Edit & Release Employment Agreement to Engineer */}
      {engContractModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
          <form
            onSubmit={submitEngineerContractRelease}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                  Admin Engineer / Employee Contract Editor
                </div>
                <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                  {engContractModal.label} — {engContractModal.engineerName} ({engContractModal.engineerEmail})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEngContractModal(null)}
                className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600"
              >
                Close
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1">Employment Agreement Title</label>
              <input
                required
                disabled={!engContractModal.editable}
                value={engContractModal.documentTitle}
                onChange={(e) =>
                  setEngContractModal({ ...engContractModal, documentTitle: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold mb-1">
                Employment Contract Clauses &amp; Terms (Edit Before Sending to Engineer)
              </label>
              <RichTextEditor
                value={engContractModal.renderedHtml}
                onChange={(html) =>
                  setEngContractModal({ ...engContractModal, renderedHtml: html })
                }
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEngContractModal(null)}
                className="rounded-full border border-slate-300 px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEngContract || !engContractModal.editable}
                className="rounded-full bg-indigo-700 px-5 py-2 font-bold text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                {savingEngContract
                  ? "Saving..."
                  : engContractModal.alreadyReleased
                    ? "Save Updates & Notify Engineer"
                    : "Save & Release Employment Agreement to Engineer →"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Complete 3-Way Management Meeting & Set Pricing Plan */}
      {doneMeetingModal && (
        <CompleteThreeWayMeetingModal
          title={doneMeetingModal.label}
          onClose={() => setDoneMeetingModal(null)}
          onSubmit={async ({ planType, totalDurationCycles, fullPriceUsd, nextDueDate }) => {
            const res = await fetch("/api/admin/pipeline", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "COMPLETE_THREE_WAY_MEETING",
                requestId: doneMeetingModal.requestId,
                planType,
                totalDurationCycles,
                fullPriceUsd,
                nextDueDate,
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
              notify(
                fullPriceUsd
                  ? `Done Meeting ✓ & ${planType.replace("_", "-")} price ($${fullPriceUsd.toLocaleString()}) added to Payment Section for ${doneMeetingModal.label}.`
                  : `3-Way Management session completed for ${doneMeetingModal.label} — set the price in Payments & Billing.`
              );
              setDoneMeetingModal(null);
              onReload();
            } else {
              notify(data.error || "Failed to complete 3-way session.");
            }
          }}
        />
      )}

      {/* Modal: Complete Via Codos Agent Interview & Send Recording Link to Client */}
      {agentDoneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!agentDoneModal.recordingUrl.trim() || savingAgentDone) return;
              setSavingAgentDone(true);
              try {
                const res = await fetch("/api/admin/pipeline", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "COMPLETE_AGENT_INTERVIEW",
                    requestId: agentDoneModal.requestId,
                    interviewId: agentDoneModal.interviewId,
                    recordingUrl: agentDoneModal.recordingUrl.trim(),
                    notes: agentDoneModal.notes.trim() || undefined,
                  }),
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                  notify(`Agent Interview marked Done & recording link sent to client (${agentDoneModal.label}).`);
                  setAgentDoneModal(null);
                  onReload();
                } else {
                  notify(data.error || "Failed to send recording link.");
                }
              } finally {
                setSavingAgentDone(false);
              }
            }}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Step 3 · Via Codos Agent Interview
                </div>
                <h3 className="font-heading text-base font-extrabold text-[#0A0F1A]">
                  Done Meeting &amp; Send Recording Link — {agentDoneModal.label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAgentDoneModal(null)}
                className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600"
              >
                Close
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                Meeting Recording Link (URL) *
              </label>
              <input
                type="url"
                required
                placeholder="https://drive.google.com/file/d/... or https://zoom.us/rec/..."
                value={agentDoneModal.recordingUrl}
                onChange={(e) =>
                  setAgentDoneModal({ ...agentDoneModal, recordingUrl: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Appears immediately in Step 3 of the Client Portal with &ldquo;Agent Meeting is Done&rdquo; and is emailed to the client.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-[#0A0F1A] mb-1">
                Interviewer Notes / Summary (optional)
              </label>
              <textarea
                rows={3}
                placeholder="Optional feedback from the Via Codos Agent interview..."
                value={agentDoneModal.notes}
                onChange={(e) => setAgentDoneModal({ ...agentDoneModal, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingAgentDone}
                onClick={() => setAgentDoneModal(null)}
                className="rounded-full border border-slate-300 px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAgentDone}
                className="rounded-full bg-emerald-700 px-5 py-2 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {savingAgentDone ? "Sending..." : "Mark Done & Send Recording Link"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Approve Profile Release & Create / Edit Custom CV (also promotes Custom Client Requests) */}
      {(cvModalReq || cvModalInquiry) && (() => {
        const activeTalent = cvModalInquiry
          ? (talentData.profiles || []).find((p) => p.id === cvSelectedTalentId) || null
          : cvModalReq?.talent;
        const filteredProfiles = (talentData.profiles || []).filter((p) => {
          const q = cvTalentSearch.trim().toLowerCase();
          if (!q) return true;
          return `${p.profileCode} ${p.displayName || ""} ${p.roleTitle} ${p.domainName} ${p.skillsJson}`
            .toLowerCase()
            .includes(q);
        });
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 overflow-y-auto">
          <form
            onSubmit={handleReleaseCustomCv}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  {cvModalInquiry
                    ? `Custom Request ${cvModalInquiry.referenceCode} → Pipeline Custom CV Builder`
                    : "Anonymized Client Release & Custom CV Builder"}
                </div>
                <h3 className="font-heading text-lg font-extrabold text-[#0A0F1A] mt-0.5">
                  {cvModalInquiry
                    ? `${activeTalent?.profileCode || "Select Specialist"} — Custom CV for ${cvModalInquiry.company || cvModalInquiry.name}`
                    : `${cvModalReq?.talent?.profileCode} — Custom CV for ${cvModalReq?.client?.companyName}`}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {cvModalInquiry
                    ? "Select a specialist profile, tailor their anonymized Custom CV to this client's request, and release directly into the 6-stage Client Pipeline."
                    : "Craft or upload an anonymized Custom CV according to the engineer's submitted CV. The client will immediately see & download this Custom CV upon release."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCvModalReq(null);
                  setCvModalInquiry(null);
                  setCvSelectedTalentId("");
                }}
                className="rounded-full border border-slate-300 px-3 py-1 font-semibold text-slate-600 hover:bg-slate-100"
              >
                Close
              </button>
            </div>

            {cvModalInquiry && (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[#0A192F] text-xs">
                    Client Custom Request Brief ({cvModalInquiry.referenceCode}) — {cvModalInquiry.name} ({cvModalInquiry.email})
                  </div>
                  <span className="rounded-full bg-white border border-sky-200 px-2.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                    {cvModalInquiry.domain} · {cvModalInquiry.headcount} Specialist(s)
                  </span>
                </div>
                <div className="text-[11px] text-slate-700 space-y-1">
                  <div>
                    <strong>Requested Role:</strong> {cvModalInquiry.roleNeeded || cvModalInquiry.serviceLine}
                    {cvModalInquiry.skillsText ? ` · Skills: ${cvModalInquiry.skillsText}` : ""}
                  </div>
                  <div>
                    <strong>Scope:</strong> {cvModalInquiry.message}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <input
                    type="text"
                    value={cvTalentSearch}
                    onChange={(e) => setCvTalentSearch(e.target.value)}
                    placeholder="Filter specialists by code, skill, role..."
                    className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <select
                    required
                    value={cvSelectedTalentId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setCvSelectedTalentId(nextId);
                      const picked = (talentData.profiles || []).find((p) => p.id === nextId);
                      if (picked) applyTalentDefaultsForInquiry(picked, cvModalInquiry);
                    }}
                    className="sm:col-span-2 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="">-- Select Vetted Specialist Profile * --</option>
                    {filteredProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.profileCode} · {p.roleTitle} ({p.domainName}, {p.yearsExperience}y · {p.placementStatus})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Internal Reference: Submitted Engineer CV */}
            {!cvModalInquiry && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#0A192F] text-xs">
                  Admin-Only Reference: Submitted Engineer CV &amp; Application
                </div>
                {cvModalReq?.submittedCv?.cvFileUrl ? (
                  <a
                    href={cvModalReq.submittedCv.cvFileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0A192F] px-3.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Submitted CV (
                    {cvModalReq.submittedCv.cvOriginalName || "CV File"})
                  </a>
                ) : (
                  <span className="text-[11px] text-amber-800 font-semibold">
                    No raw CV file attached on application
                  </span>
                )}
              </div>
              {cvModalReq?.submittedCv ? (
                <div className="text-[11px] text-slate-700 space-y-1">
                  <div>
                    <strong>Applicant:</strong> {cvModalReq.submittedCv.applicantName} (
                    {cvModalReq.submittedCv.applicantEmail}) · Exp:{" "}
                    {cvModalReq.submittedCv.yearsExperience} yrs
                    {cvModalReq.submittedCv.linkedinUrl && (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          href={cvModalReq.submittedCv.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#1D4ED8] underline"
                        >
                          LinkedIn
                        </a>
                      </>
                    )}
                    {cvModalReq.submittedCv.githubUrl && (
                      <>
                        {" "}
                        ·{" "}
                        <a
                          href={cvModalReq.submittedCv.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#1D4ED8] underline"
                        >
                          GitHub
                        </a>
                      </>
                    )}
                    {cvModalReq.submittedCv.portfolioUrl &&
                      !cvModalReq.submittedCv.linkedinUrl &&
                      !cvModalReq.submittedCv.githubUrl && (
                        <>
                          {" "}
                          ·{" "}
                          <a
                            href={cvModalReq.submittedCv.portfolioUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1D4ED8] underline"
                          >
                            Portfolio Link
                          </a>
                        </>
                      )}
                  </div>
                  {cvModalReq.submittedCv.summary && (
                    <div className="text-slate-600">
                      <strong>Submitted Summary:</strong> {cvModalReq.submittedCv.summary}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-slate-600">
                  Pre-populated from bench profile <strong>{cvModalReq?.talent?.profileCode}</strong>. Customize any section below before releasing to the client.
                </div>
              )}
            </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Custom CV Role / Headline (Anonymized) *
                </label>
                <input
                  required
                  type="text"
                  value={cvHeadline}
                  onChange={(e) => setCvHeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Years Experience
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={cvYearsExp}
                  onChange={(e) => setCvYearsExp(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Timezone Overlap
                </label>
                <input
                  type="text"
                  value={cvTimezone}
                  onChange={(e) => setCvTimezone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Availability Status
                </label>
                <input
                  type="text"
                  value={cvAvailability}
                  onChange={(e) => setCvAvailability(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Executive Profile Summary (Shown in Client Portal &amp; Custom CV PDF) *
              </label>
              <textarea
                required
                rows={3}
                value={cvSummary}
                onChange={(e) => setCvSummary(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Core Technical Stack (comma-separated)
                </label>
                <input
                  type="text"
                  value={cvSkillsText}
                  onChange={(e) => setCvSkillsText(e.target.value)}
                  placeholder="TypeScript, Next.js, AWS, Kubernetes, PostgreSQL"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Industry Experience (comma-separated)
                </label>
                <input
                  type="text"
                  value={cvIndustriesText}
                  onChange={(e) => setCvIndustriesText(e.target.value)}
                  placeholder="FinTech, Aerospace Logistics, SaaS"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Key Projects */}
            <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F8FAFC] p-3.5">
              <div className="flex items-center justify-between">
                <label className="font-bold text-[#0A192F]">
                  Key Delivery Projects / Experience
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setCvProjects([...cvProjects, { title: "", scope: "", outcome: "" }])
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-300 px-2.5 py-1 text-[11px] font-semibold hover:border-[#0A192F]"
                >
                  <Plus className="h-3 w-3" /> Add Project
                </button>
              </div>
              {cvProjects.map((proj, idx) => (
                <div
                  key={idx}
                  className="rounded-lg bg-white border border-slate-200 p-2.5 space-y-2"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Project / Engagement Title"
                      value={proj.title}
                      onChange={(e) => {
                        const next = [...cvProjects];
                        next[idx] = { ...next[idx], title: e.target.value };
                        setCvProjects(next);
                      }}
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                    />
                    <button
                      type="button"
                      onClick={() => setCvProjects(cvProjects.filter((_, i) => i !== idx))}
                      className="text-red-600 font-semibold px-2"
                    >
                      Remove
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Architecture / Scope"
                    value={proj.scope}
                    onChange={(e) => {
                      const next = [...cvProjects];
                      next[idx] = { ...next[idx], scope: e.target.value };
                      setCvProjects(next);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Measured Outcome"
                    value={proj.outcome}
                    onChange={(e) => {
                      const next = [...cvProjects];
                      next[idx] = { ...next[idx], outcome: e.target.value };
                      setCvProjects(next);
                    }}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Education &amp; Certifications
                </label>
                <textarea
                  rows={2}
                  value={cvEduText}
                  onChange={(e) => setCvEduText(e.target.value)}
                  placeholder="B.Sc. Computer Science, AWS Certified Solutions Architect..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tailored Custom CV Notes / Highlights
                </label>
                <textarea
                  rows={2}
                  value={cvCustomHighlights}
                  onChange={(e) => setCvCustomHighlights(e.target.value)}
                  placeholder="Specific client-relevant domain highlights adapted from submitted CV..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Technical Screening Score
                </label>
                <input
                  type="text"
                  value={cvScoreTech}
                  onChange={(e) => setCvScoreTech(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  System Design Score
                </label>
                <input
                  type="text"
                  value={cvScoreDesign}
                  onChange={(e) => setCvScoreDesign(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Communication Score
                </label>
                <input
                  type="text"
                  value={cvScoreComm}
                  onChange={(e) => setCvScoreComm(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-[#0A0F1A]">
                    Project Plan &amp; Deadline Interface (Project-Based Client)
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Appears alongside the anonymized CV in Step 2 and inside the generated Custom CV PDF.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0A0F1A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cvIsProjectBased}
                    onChange={(e) => setCvIsProjectBased(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                  />
                  Enable Project Plan Interface
                </label>
              </div>
              {cvIsProjectBased && (
                <div className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Project / Plan Title
                      </label>
                      <input
                        type="text"
                        value={cvPlanTitle}
                        onChange={(e) => setCvPlanTitle(e.target.value)}
                        placeholder="e.g. FinTech Core API & Portal MVP"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Target Deadline / Delivery Window
                      </label>
                      <input
                        type="text"
                        value={cvPlanDeadline}
                        onChange={(e) => setCvPlanDeadline(e.target.value)}
                        placeholder="e.g. 2026-08-30 or 12 Weeks"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Target Country / Market
                      </label>
                      <input
                        type="text"
                        value={cvPlanCountry}
                        onChange={(e) => setCvPlanCountry(e.target.value)}
                        placeholder="e.g. United Kingdom"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Cost Saving Expectations
                      </label>
                      <input
                        type="text"
                        value={cvPlanSavings}
                        onChange={(e) => setCvPlanSavings(e.target.value)}
                        placeholder="e.g. 40% - 50% vs Local Market"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Expertise Level
                      </label>
                      <input
                        type="text"
                        value={cvPlanExpertise}
                        onChange={(e) => setCvPlanExpertise(e.target.value)}
                        placeholder="e.g. Senior / Tech Lead"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Project Plan &amp; Milestone Deadline Description (Shown Alongside CV)
                    </label>
                    <textarea
                      rows={3}
                      value={cvPlanDescription}
                      onChange={(e) => setCvPlanDescription(e.target.value)}
                      placeholder="Outline delivery phases, milestone deadlines, architecture deliverables, and handover schedule..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Optional: Upload Polished Custom CV PDF (or leave blank to auto-generate branded PDF)
                </label>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setCvPdfFile(e.target.files?.[0] || null)}
                  className="w-full rounded-xl border border-slate-300 bg-[#F8FAFC] px-3 py-1.5 text-xs"
                />
                {cvModalReq?.releasedDossier?.uploadedCustomCvName && !cvPdfFile && (
                  <p className="text-[10px] text-emerald-700 mt-1">
                    Current uploaded custom PDF:{" "}
                    <strong>{cvModalReq.releasedDossier.uploadedCustomCvName}</strong>
                  </p>
                )}
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Admin Approval Note to Client
                </label>
                <input
                  type="text"
                  value={cvNotes}
                  onChange={(e) => setCvNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setCvModalReq(null);
                  setCvModalInquiry(null);
                  setCvSelectedTalentId("");
                }}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={cvSubmitting}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] px-6 py-2 text-xs font-bold text-white hover:bg-[#0A192F] disabled:opacity-50 transition"
              >
                <UserCheck className="h-3.5 w-3.5" />
                {cvSubmitting
                  ? "Releasing..."
                  : cvModalInquiry
                    ? "Send Custom CV & Continue Pipeline →"
                    : cvModalReq?.stage === "REQUESTED"
                      ? "Approve & Release Custom CV →"
                      : "Save & Release Updated Custom CV →"}
              </button>
            </div>
          </form>
        </div>
        );
      })()}
    </div>
  );
}

export function AdminCareersScreeningPanel({
  careersData,
  talentMetrics,
  onReload,
  notify,
}: {
  careersData: { domains: any[]; postings: any[]; applications: any[]; sampleProfiles: any[] };
  talentMetrics: any;
  onReload: () => void;
  notify: (msg: string) => void;
}) {
  const [newDomainName, setNewDomainName] = useState("");
  const [newDomainCat, setNewDomainCat] = useState("IT");

  const [jobTitle, setJobTitle] = useState("");
  const [jobDomainSlug, setJobDomainSlug] = useState(careersData.domains[0]?.slug || "software-engineering");
  const [jobExp, setJobExp] = useState("3+ years experience");
  const [jobSkills, setJobSkills] = useState("");

  // Conversion modal
  const [convertApp, setConvertApp] = useState<any | null>(null);
  const [convertRoleTitle, setConvertRoleTitle] = useState("");
  const [convertRate, setConvertRate] = useState("4800");
  const [replaceSampleId, setReplaceSampleId] = useState("");

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "CREATE_DOMAIN", name: newDomainName, category: newDomainCat }),
    });
    if (res.ok) {
      setNewDomainName("");
      notify("Job & Talent domain added.");
      onReload();
    }
  };

  const handleAddJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CREATE_JOB",
        title: jobTitle,
        domainSlug: jobDomainSlug,
        experienceRequired: jobExp,
        skills: jobSkills.split(",").map((s) => s.trim()).filter(Boolean),
        responsibilities: ["Collaborate directly inside client engineering pods"],
      }),
    });
    if (res.ok) {
      setJobTitle("");
      setJobSkills("");
      notify("Open role published to Careers board.");
      onReload();
    }
  };

  const updateScreeningStatus = async (applicationId: string, screeningStatus: string) => {
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "UPDATE_SCREENING", applicationId, screeningStatus }),
    });
    const d = await res.json();
    if (res.ok) {
      notify(
        d.application?.screeningStatus === "APPROVED"
          ? d.profile?.profileCode
            ? `Applicant approved — Engineer Portal unlocked & ${d.profile.profileCode} published to Talent Bench!`
            : "Applicant approved — Engineer Portal is now unlocked."
          : `Applicant moved to ${d.application?.screeningStatus || screeningStatus}`
      );
      onReload();
    } else {
      notify(d.error || "Failed to update applicant status.");
    }
  };

  const approveEngineerPortal = async (app: any) => {
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE_ENGINEER", applicationId: app.id }),
    });
    const d = await res.json();
    if (res.ok) {
      notify(
        d.profile?.profileCode
          ? `${app.applicantName} approved — Portal unlocked & published to Talent Bench (${d.profile.profileCode})!`
          : `${app.applicantName} approved — Engineer Portal login is now unlocked!`
      );
      onReload();
    } else {
      notify(d.error || "Failed to approve engineer request.");
    }
  };

  const handleConvertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertApp) return;
    const res = await fetch("/api/admin/careers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "CONVERT_TO_PROFILE",
        applicationId: convertApp.id,
        roleTitle: convertRoleTitle,
        monthlyRateUsd: Number(convertRate || 4500),
        replaceSampleProfileId: replaceSampleId || null,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setConvertApp(null);
      notify(`Converted applicant to live REAL anonymized profile ${d.profile.profileCode}!`);
      onReload();
    } else {
      alert(d.error || "Conversion failed.");
    }
  };

  return (
    <div className="space-y-8">
      {/* Sample vs Real Bench Tracker */}
      <div className="rounded-2xl border border-[#0A192F]/20 bg-[#0A192F] text-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-sky-300" />
          <div>
            <div className="text-xs uppercase tracking-wider text-sky-300 font-bold">
              Real-Candidate Conversion Ratio
            </div>
            <div className="font-heading text-lg font-bold">
              {talentMetrics?.realCount || 0} Real · {talentMetrics?.sampleCount || 0} Sample (
              {talentMetrics?.realRatioPct || 0}% Live Real Talent)
            </div>
          </div>
        </div>
        <span className="text-xs text-slate-300">
          Convert approved consented applicants below to replace Sample profiles.
        </span>
      </div>

      {/* Add Job Domain + Publish Open Role */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleAddDomain} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="text-xs font-bold uppercase text-[#1D4ED8]">Add Job Domain</div>
          <div className="flex gap-2">
            <input
              required
              value={newDomainName}
              onChange={(e) => setNewDomainName(e.target.value)}
              placeholder="Domain Name"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={newDomainCat}
              onChange={(e) => setNewDomainCat(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="IT">IT</option>
              <option value="MANAGEMENT">MANAGEMENT</option>
            </select>
            <button type="submit" className="rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white">
              Add
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {careersData.domains.map((d) => (
              <span key={d.id} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px]">
                {d.name} · {d.slug} {d.isAutoCreated && "(Auto)"}
              </span>
            ))}
          </div>
        </form>

        <form onSubmit={handleAddJob} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="text-xs font-bold uppercase text-[#1D4ED8]">Publish Open Career Role</div>
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Role Title *"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={jobDomainSlug}
              onChange={(e) => setJobDomainSlug(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              {careersData.domains.map((d) => (
                <option key={d.id} value={d.slug}>
                  {d.name} ({d.slug})
                </option>
              ))}
            </select>
            <input
              value={jobExp}
              onChange={(e) => setJobExp(e.target.value)}
              placeholder="Experience (e.g. 4+ years)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={jobSkills}
              onChange={(e) => setJobSkills(e.target.value)}
              placeholder="Skills (comma separated)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-full bg-[#0A192F] px-4 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Publish Role
          </button>
        </form>
      </div>

      {/* Candidate Screening Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h3 className="font-heading text-base font-bold text-[#0A0F1A]">
          Candidate Screening Queue ({careersData.applications.length})
        </h3>
        <div className="divide-y divide-slate-100">
          {careersData.applications.map((app) => (
            <div key={app.id} className="py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-[#0A0F1A]">{app.applicantName}</strong>
                  <span className="text-slate-500">({app.applicantEmail})</span>
                  <span className="rounded-full bg-[#0A192F]/10 px-2.5 py-0.5 font-semibold text-[#0A192F]">
                    {app.domainName}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-bold ${
                      app.screeningStatus === "CONVERTED"
                        ? "bg-emerald-100 text-emerald-800"
                        : app.screeningStatus === "APPROVED"
                        ? "bg-sky-100 text-sky-800"
                        : app.screeningStatus === "PENDING" ||
                          app.screeningStatus === "CONTRACT_PENDING"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {app.screeningStatus}
                  </span>
                  {app.portalAccountStatus && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        app.portalAccountStatus === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                      }`}
                    >
                      Portal: {app.portalAccountStatus}
                    </span>
                  )}
                  {app.employmentContract && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        app.employmentContract.status === "SIGNED"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                    >
                      Contract: {app.employmentContract.status}
                    </span>
                  )}
                </div>
                <div className="text-slate-600">
                  {app.yearsExperience} yrs exp · Consent to Anonymize:{" "}
                  <strong>{app.consentToProfile ? "YES" : "NO"}</strong> · Skills:{" "}
                  {JSON.parse(app.skillsJson || "[]").join(", ")}
                </div>
                {(app.linkedinUrl || app.githubUrl || app.portfolioUrl) && (
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    {app.linkedinUrl && (
                      <a
                        href={app.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline"
                      >
                        LinkedIn <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {app.githubUrl && (
                      <a
                        href={app.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline"
                      >
                        GitHub <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {app.portfolioUrl && !app.linkedinUrl && !app.githubUrl && (
                      <a
                        href={app.portfolioUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline"
                      >
                        Portfolio <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {app.cvFileUrl && (
                  <a
                    href={app.cvFileUrl}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 px-3 py-1.5 font-semibold"
                  >
                    <Download className="h-3 w-3" /> CV
                  </a>
                )}
                {app.employmentContract?.status === "SIGNED" && app.employmentContract.pdfUrl && (
                  <a
                    href={app.employmentContract.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Download className="h-3 w-3" /> Employment Contract PDF
                  </a>
                )}
                {app.employmentContract && app.employmentContract.status !== "SIGNED" && (
                  <a
                    href={`/sign/${app.employmentContract.token}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    Pending Sign Link →
                  </a>
                )}
                {(app.screeningStatus === "PENDING" ||
                  app.screeningStatus === "NEW" ||
                  app.screeningStatus === "SCREENING") && (
                  <button
                    type="button"
                    onClick={() => approveEngineerPortal(app)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#1D4ED8] px-3.5 py-1.5 font-bold text-white hover:bg-[#0A192F]"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Approve Request (Unlock Portal)
                  </button>
                )}
                {app.screeningStatus !== "CONVERTED" && (
                  <>
                    <select
                      value={app.screeningStatus}
                      onChange={(e) => updateScreeningStatus(app.id, e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-semibold"
                    >
                      <option value="PENDING">PENDING</option>
                      <option value="NEW">NEW</option>
                      <option value="SCREENING">SCREENING</option>
                      <option value="APPROVED">APPROVED</option>
                      <option value="REJECTED">REJECTED</option>
                    </select>
                    {app.consentToProfile && (
                      <button
                        type="button"
                        disabled={!["APPROVED", "CONTRACT_PENDING"].includes(app.screeningStatus)}
                        title={
                          !["APPROVED", "CONTRACT_PENDING"].includes(app.screeningStatus)
                            ? "Approve engineer request first before converting into a live Talent Bench profile"
                            : "Convert applicant into a live anonymized profile"
                        }
                        onClick={() => {
                          setConvertApp(app);
                          setConvertRoleTitle(`Senior ${app.domainName} Specialist`);
                          setConvertRate(String(app.expectedMonthlyRateUsd || 4800));
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-700 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Sparkles className="h-3.5 w-3.5" />{" "}
                        {app.convertedProfileId
                          ? "Update Bench Profile / Replace Sample"
                          : "Convert to Live Profile"}
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      !window.confirm(
                        `Permanently delete candidate "${app.applicantName}" and any linked portal account or profile?`
                      )
                    ) {
                      return;
                    }
                    const res = await fetch("/api/admin/careers", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ action: "DELETE_APPLICATION", applicationId: app.id }),
                    });
                    if (res.ok) {
                      notify(`Deleted candidate ${app.applicantName}.`);
                      onReload();
                    } else {
                      notify("Failed to delete candidate.");
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-white px-3 py-1.5 font-bold text-red-700 hover:bg-red-600 hover:text-white transition"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal: Convert Consented Applicant into Anonymized Real Profile */}
      {convertApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConvertSubmit}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-heading text-lg font-bold text-[#0A0F1A]">
              Convert Applicant to Live Anonymized Profile
            </h3>
            <p className="text-xs text-slate-600">
              Strips <strong>{convertApp.applicantName}</strong>&apos;s name, email, phone, and CV. Publishes strictly anonymized skills, experience, and domain under a new Profile ID flagged <strong>REAL</strong>.
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Anonymized Role Title</label>
              <input
                required
                value={convertRoleTitle}
                onChange={(e) => setConvertRoleTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Client Monthly Rate (USD)</label>
              <input
                required
                type="number"
                value={convertRate}
                onChange={(e) => setConvertRate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Replace a Sample Profile (optional — improves Real/Sample ratio)
              </label>
              <select
                value={replaceSampleId}
                onChange={(e) => setReplaceSampleId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Keep all sample profiles (add alongside)</option>
                {careersData.sampleProfiles.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    Retire {sp.profileCode} — {sp.roleTitle}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConvertApp(null)}
                className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#0A192F] px-5 py-2 text-xs font-bold text-white"
              >
                Publish Anonymized REAL Profile
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}


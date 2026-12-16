import { NextRequest, NextResponse } from "../../shims/next-server";
import { prisma } from "../../next-lib/prisma";
import { anonymizeTalentProfile } from "../../next-lib/sanitize";
import { getOrSetTtlCache } from "../../next-lib/ttl-cache";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const category = searchParams.get("category");
  const domainSlugs = Array.from(
    new Set(
      searchParams
        .getAll("domain")
        .map((domainSlug) => domainSlug.trim())
        .filter((domainSlug) => domainSlug && domainSlug !== "ALL")
    )
  );
  const skill = searchParams.get("skill")?.toLowerCase().trim();
  const industry = searchParams.get("industry")?.toLowerCase().trim();
  const availability = searchParams.get("availability");
  const minExp = Number(searchParams.get("minExp") || "0");
  const q = searchParams.get("q")?.toLowerCase().trim();
  const pageParam = Number(searchParams.get("page") || "1");
  const limitParam = Number(searchParams.get("limit") || "0");
  const page = Number.isFinite(pageParam) && pageParam >= 1 ? Math.floor(pageParam) : 1;
  const limit =
    Number.isFinite(limitParam) && limitParam > 0
      ? Math.min(100, Math.floor(limitParam))
      : 0;

  const where: Record<string, unknown> = { status: "PUBLISHED" };
  if (category && category !== "ALL") where.category = category;
  if (domainSlugs.length === 1) where.domainSlug = domainSlugs[0];
  if (domainSlugs.length > 1) where.domainSlug = { in: domainSlugs };
  if (availability && availability !== "ALL") where.availability = availability;
  if (minExp > 0) where.yearsExperience = { gte: minExp };

  const canDbPaginate = limit > 0 && !skill && !industry && !q;

  const [raw, dbTotal, activePipelineRows, categoryGroups] = await Promise.all([
    prisma.talentProfile.findMany({
      where,
      orderBy: [{ visibilityFlag: "asc" }, { createdAt: "desc" }, { profileCode: "desc" }],
      ...(canDbPaginate ? { skip: (page - 1) * limit, take: limit } : {}),
    }),
    canDbPaginate ? prisma.talentProfile.count({ where }) : Promise.resolve(0),
    getOrSetTtlCache("public:active_pipeline_talent_ids", 15_000, () =>
      prisma.profileRequest.findMany({
        where: { stage: { in: ["CONTRACT", "PAYMENT", "HIRED"] } },
        select: { talentId: true },
        distinct: ["talentId"],
      })
    ),
    getOrSetTtlCache("public:talent_category_groups", 120_000, () =>
      prisma.talentProfile.groupBy({
        by: ["category"],
        where: { status: "PUBLISHED" },
        _count: { _all: true },
      })
    ),
  ]);
  const busyTalentIds = new Set(activePipelineRows.map((r) => r.talentId));

  const categoryCounts = { ALL: 0, IT: 0, MANAGEMENT: 0 };
  for (const grp of categoryGroups) {
    const cnt = grp._count._all;
    categoryCounts.ALL += cnt;
    if (grp.category === "IT") categoryCounts.IT = cnt;
    if (grp.category === "MANAGEMENT") categoryCounts.MANAGEMENT = cnt;
  }

  if (canDbPaginate) {
    const profiles = raw.map((p) => ({
      ...anonymizeTalentProfile(p),
      inActivePipeline: busyTalentIds.has(p.id),
    }));
    return NextResponse.json({
      profiles,
      total: dbTotal,
      page,
      limit,
      hasMore: page * limit < dbTotal,
      categoryCounts,
    });
  }

  const anonymized = raw
    .map((p) => ({
      ...anonymizeTalentProfile(p),
      inActivePipeline: busyTalentIds.has(p.id),
    }))
    .filter((p) => {
    if (skill && !p.skills.some((s) => s.toLowerCase().includes(skill))) {
      return false;
    }
    if (industry && !p.industries.some((i) => i.toLowerCase().includes(industry))) {
      return false;
    }
    if (q) {
      const hay = `${p.profileCode} ${p.roleTitle} ${p.domainName} ${p.summary} ${p.skills.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const total = anonymized.length;
  const profiles =
    limit > 0 ? anonymized.slice((page - 1) * limit, page * limit) : anonymized;
  const hasMore = limit > 0 ? page * limit < total : false;

  return NextResponse.json({
    profiles,
    total,
    page,
    limit: limit || total,
    hasMore,
    categoryCounts,
  });
}


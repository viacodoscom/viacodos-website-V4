import { NextRequest, NextResponse } from "../../../shims/next-server";
import { getClientSession } from "../../../next-lib/auth";
import { recordAuditLog } from "../../../next-lib/audit";
import { dispatchEmail } from "../../../next-lib/email";
import {
  createProjectTaskUnit,
  listClientProjectTaskUnits,
  payProjectTaskUnit,
} from "../../../next-lib/project-task-store";

export async function GET() {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const units = await listClientProjectTaskUnits(session.clientId, session.email);
  return NextResponse.json({ units });
}

export async function POST(req: NextRequest) {
  const session = await getClientSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || "CREATE_UNIT").toUpperCase();

    if (action === "CREATE_UNIT") {
      const projectName = String(body.projectName || "").trim();
      const title = String(body.title || "").trim();
      const description = body.description ? String(body.description).trim() : null;
      const unitPriceUsd = Number(body.unitPriceUsd || 250);
      const taskUnitsCount = Number(body.taskUnitsCount || 1);

      if (!projectName || projectName.length > 140 || !title || title.length > 200) {
        return NextResponse.json(
          { error: "Project name and task unit deliverable title are required." },
          { status: 400 }
        );
      }

      const unit = await createProjectTaskUnit({
        clientId: session.clientId,
        projectName,
        title,
        description,
        unitPriceUsd,
        taskUnitsCount,
      });

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action: "CREATE_PROJECT_UNIT",
        entityType: "ProjectTaskUnit",
        entityId: unit.id,
        entityLabel: `${projectName}: ${title}`,
        summary: `Created project-only task unit (${unit.taskUnitsCount} x $${unit.unitPriceUsd} = $${unit.totalAmountUsd}).`,
      });

      return NextResponse.json({ unit });
    }

    if (action === "PAY_UNIT") {
      const unitId = String(body.unitId || "").trim();
      if (!unitId) {
        return NextResponse.json({ error: "unitId is required." }, { status: 400 });
      }

      const updated = await payProjectTaskUnit(unitId, session.clientId);
      if (!updated) {
        return NextResponse.json({ error: "Project task unit not found." }, { status: 404 });
      }

      await dispatchEmail({
        toEmail: session.email,
        ccEmail: process.env.ADMIN_NOTIFY_EMAIL || "info@viacodos.com",
        subject: `Task-Unit Payment Confirmed [${updated.paymentRef}] — ${updated.projectName}`,
        bodyText: `Hello ${session.name},\n\nYour project-only task-unit settlement (${updated.paymentRef}) of $${updated.totalAmountUsd} USD for "${updated.title}" under "${updated.projectName}" has been confirmed.\n\nBilling Model: Pay Per Task Unit (No Staff Augmentation retainer)\n\nRegards,\nVia Codos Legal & Operations`,
        relatedEntity: `ProjectTaskUnit:${updated.id}`,
      });

      await recordAuditLog({
        actorEmail: session.email,
        actorRole: "CLIENT",
        action: "PAY_PROJECT_UNIT",
        entityType: "ProjectTaskUnit",
        entityId: updated.id,
        entityLabel: updated.paymentRef || updated.title,
        summary: `Settled $${updated.totalAmountUsd} USD per-task-unit payment for "${updated.title}".`,
      });

      return NextResponse.json({ unit: updated });
    }

    return NextResponse.json({ error: "Unknown project-unit action." }, { status: 400 });
  } catch (err) {
    console.error("Project task unit API error:", err);
    return NextResponse.json({ error: "Failed to process project task unit." }, { status: 500 });
  }
}


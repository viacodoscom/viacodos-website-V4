import { prisma } from "../src/lib/prisma";
import { ensureE2eeStore } from "../src/lib/e2ee-store";
import { ensureEngineerStore } from "../src/lib/engineer-store";
import { ensureInterviewMetaSchema } from "../src/lib/google-drive";
import { ensureManagementSchema } from "../src/lib/management-store";
import { ensureNotificationSchema } from "../src/lib/notifications";
import { ensurePasswordResetSchema } from "../src/lib/password-reset-store";
import { ensurePaymentSchema } from "../src/lib/payment-store";
import { ensureProjectTaskUnitSchema } from "../src/lib/project-task-store";
import { ensureTeamMemberSchema } from "../src/lib/team-store";

async function main() {
  await Promise.all([
    ensureE2eeStore(),
    ensureEngineerStore(),
    ensureInterviewMetaSchema(),
    ensureManagementSchema(),
    ensureNotificationSchema(),
    ensurePasswordResetSchema(),
    ensurePaymentSchema(),
    ensureProjectTaskUnitSchema(),
    ensureTeamMemberSchema(),
  ]);

  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC
  `;
  console.log(`[supabase-bootstrap] Verified ${tables.length} public tables in PostgreSQL/Supabase:`);
  for (const t of tables) {
    console.log(` - ${t.tablename}`);
  }
}

main()
  .catch((err) => {
    console.error("[supabase-bootstrap] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


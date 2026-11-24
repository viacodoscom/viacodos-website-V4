import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Management Portal",
  "Private Via Codos management communication workspace."
);

export const dynamic = "force-dynamic";

export default async function ManagementPortalPage() {
  const [admin, client, engineer] = await Promise.all([
    getAdminSession(),
    getClientSession(),
    getEngineerSession(),
  ]);

  if (admin) {
    const adminRecord = await prisma.adminUser.findUnique({
      where: { id: admin.userId },
      select: { isActive: true },
    });
    if (adminRecord?.isActive) {
      redirect("/admin?tab=MANAGEMENT");
    }
  }

  if (client) {
    redirect("/portal");
  }
  if (engineer) {
    redirect("/engineer");
  }

  redirect("/admin/login");
}

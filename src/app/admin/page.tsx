import React from "react";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AdminDashboardClient } from "@/components/admin/AdminDashboardClient";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Admin Console",
  "Private Via Codos administration workspace."
);

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  const adminRecord = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { id: true, email: true, role: true, isActive: true },
  });
  if (!adminRecord || !adminRecord.isActive) {
    redirect("/admin/login");
  }

  const params = await searchParams;
  return (
    <AdminDashboardClient
      adminEmail={adminRecord.email}
      adminRole={adminRecord.role}
      initialTab={params?.tab}
    />
  );
}

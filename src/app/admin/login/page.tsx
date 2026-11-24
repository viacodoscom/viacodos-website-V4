import React from "react";
import { PublicShell } from "@/components/SiteChrome";
import { AdminLoginForm } from "@/components/auth/AdminLoginForm";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Admin Login",
  "Private Via Codos administrator authentication."
);

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  return (
    <PublicShell>
      <AdminLoginForm />
    </PublicShell>
  );
}

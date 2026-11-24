import React from "react";
import { PublicShell } from "@/components/SiteChrome";
import { ClientLoginForm } from "@/components/auth/ClientLoginForm";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Client Portal Login",
  "Sign in to your Via Codos Client Portal account."
);

export const dynamic = "force-dynamic";

export default async function ClientLoginPage() {
  return (
    <PublicShell>
      <ClientLoginForm />
    </PublicShell>
  );
}

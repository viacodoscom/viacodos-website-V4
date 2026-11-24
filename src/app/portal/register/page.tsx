import React from "react";
import { PublicShell } from "@/components/SiteChrome";
import { ClientRegisterForm } from "@/components/auth/ClientRegisterForm";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Register Client Account",
  "Create a Via Codos Client Portal account to request full anonymized dossiers."
);

export const dynamic = "force-dynamic";

export default async function ClientRegisterPage() {
  return (
    <PublicShell>
      <ClientRegisterForm />
    </PublicShell>
  );
}

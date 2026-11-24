import React from "react";
import { redirect } from "next/navigation";
import { getEngineerSession } from "@/lib/auth";
import { PublicShell } from "@/components/SiteChrome";
import { EngineerLoginForm } from "@/components/auth/EngineerLoginForm";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Engineer Login",
  "Sign in to your Via Codos Engineer Portal workspace."
);

export const dynamic = "force-dynamic";

export default async function EngineerLoginPage() {
  const session = await getEngineerSession();
  if (session) {
    redirect("/engineer");
  }

  return (
    <PublicShell>
      <EngineerLoginForm />
    </PublicShell>
  );
}


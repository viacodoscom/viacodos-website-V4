#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function readDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  for (const rel of [".env", "backend/.env"]) {
    const abs = path.join(process.cwd(), rel);
    if (!fs.existsSync(abs)) continue;
    const match = fs.readFileSync(abs, "utf8").match(/^DATABASE_URL=(.+)$/m);
    if (match?.[1]) {
      const val = match[1].trim().replace(/^["']|["']$/g, "");
      if (val) return val;
    }
  }
  return "";
}

const runtimeUrl = readDatabaseUrl();
if (!/^postgres(ql)?:\/\//i.test(runtimeUrl)) {
  console.error("[supabase-push] DATABASE_URL must start with postgresql:// or postgres://");
  process.exit(1);
}

// Supabase Transaction Pooler (:6543) blocks DDL advisory locks; switch to Session Pooler (:5432) for push.
const ddlUrl = runtimeUrl
  .replace(":6543/", ":5432/")
  .replace(/([?&])pgbouncer=true&?/i, "$1")
  .replace(/[?&]$/, "");

const prismaBin = path.join(process.cwd(), "node_modules", "prisma", "build", "index.js");
const env = { ...process.env, DATABASE_URL: ddlUrl };

console.log("[supabase-push] Pushing Prisma schema (prisma/schema.postgres.prisma)...");
execFileSync(
  process.execPath,
  [prismaBin, "db", "push", "--schema=prisma/schema.postgres.prisma", "--skip-generate"],
  { stdio: "inherit", env }
);

console.log("[supabase-push] Creating dynamic store tables...");
execFileSync(
  process.execPath,
  [prismaBin, "db", "execute", "--schema=prisma/schema.postgres.prisma", "--file=scripts/supabase-dynamic-tables.sql"],
  { stdio: "inherit", env }
);

console.log("[supabase-push] Done! If no dev server is locking .prisma/client, run: npm run db:supabase:generate");

#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  const envPath = path.join(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const match = fs.readFileSync(envPath, "utf8").match(/^DATABASE_URL=(.+)$/m);
    if (match?.[1]) {
      return match[1].trim().replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

const url = resolveDatabaseUrl().toLowerCase();
let schema = "prisma/schema.prisma";

if (url.startsWith("postgresql://") || url.startsWith("postgres://")) {
  schema = "prisma/schema.postgres.prisma";
} else if (url.startsWith("sqlserver://")) {
  const azurePath = path.join(process.cwd(), "prisma", "schema.azure.prisma");
  schema = fs.existsSync(azurePath) ? "prisma/schema.azure.prisma" : "prisma/schema.prisma";
}

const prismaBin = path.join(process.cwd(), "node_modules", "prisma", "build", "index.js");
console.log(`[prisma-auto] Using schema: ${schema}`);
execFileSync(
  process.execPath,
  [prismaBin, "generate", `--schema=${schema}`],
  { stdio: "inherit" }
);


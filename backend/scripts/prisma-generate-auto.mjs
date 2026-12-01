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
let expectedProvider = "sqlserver";

if (url.startsWith("postgresql://") || url.startsWith("postgres://")) {
  schema = "prisma/schema.postgres.prisma";
  expectedProvider = "postgresql";
}

const generatedSchema = path.join(process.cwd(), "node_modules", ".prisma", "client", "schema.prisma");
if (
  !process.env.FORCE_PRISMA_GENERATE &&
  fs.existsSync(generatedSchema) &&
  fs.readFileSync(generatedSchema, "utf8").includes(`provider = "${expectedProvider}"`)
) {
  console.log(`[backend-prisma-auto] Prisma client already configured for ${expectedProvider}.`);
  process.exit(0);
}

const prismaBin = path.join(process.cwd(), "node_modules", "prisma", "build", "index.js");
console.log(`[backend-prisma-auto] Generating Prisma client with ${schema}...`);
execFileSync(process.execPath, [prismaBin, "generate", `--schema=${schema}`], {
  stdio: "inherit",
});


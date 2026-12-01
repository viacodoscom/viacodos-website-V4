#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const url = String(process.env.DATABASE_URL || "").trim().toLowerCase();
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


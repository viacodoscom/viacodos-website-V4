#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const ROOT = process.cwd();
const errors = [];
const warnings = [];

function walkFiles(dir, exts) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

// 1. Check .gitignore rules for sensitive files
const gitignorePath = path.join(ROOT, ".gitignore");
if (!fs.existsSync(gitignorePath)) {
  errors.push("Missing .gitignore file.");
} else {
  const gi = fs.readFileSync(gitignorePath, "utf8");
  for (const requiredPattern of [".env", "*.pem", "*.key", "prisma/*.db"]) {
    if (!gi.includes(requiredPattern)) {
      errors.push(`.gitignore must exclude '${requiredPattern}'.`);
    }
  }
}

// 2. Ensure no secrets, .env, private keys, or SQLite DB files are tracked in Git
try {
  const tracked = execSync("git ls-files", { cwd: ROOT, encoding: "utf8" })
    .split(/\r?\n/)
    .filter(Boolean);
  for (const file of tracked) {
    if (
      /(^|\/)\.env($|\.)/.test(file) &&
      !file.endsWith(".env.example")
    ) {
      errors.push(`Sensitive env file is tracked in Git: ${file}`);
    }
    if (/\.(pem|key|p12|pfx|db|sqlite|sqlite3)$/i.test(file)) {
      errors.push(`Key or database artifact tracked in Git: ${file}`);
    }
  }
} catch {
  warnings.push("git ls-files skipped (not a git repository or git unavailable).");
}

// 3. Static SAST checks across src/, backend/src/, workflows/, and tests/
const sourceFiles = [
  ...walkFiles(path.join(ROOT, "src"), [".ts", ".tsx", ".js", ".mjs"]),
  ...walkFiles(path.join(ROOT, "backend", "src"), [".ts", ".tsx", ".js", ".mjs"]),
];
const configAndTestFiles = [
  ...walkFiles(path.join(ROOT, ".github", "workflows"), [".yml", ".yaml"]),
  ...walkFiles(path.join(ROOT, "tests"), [".ts", ".js", ".mjs"]),
];

const secretPatterns = [
  { name: "Private key header", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Stripe live key", re: /\bsk_live_[0-9a-zA-Z]{16,}\b/ },
  { name: "GitHub PAT", re: /\bghp_[0-9a-zA-Z]{30,}\b/ },
];

for (const fullPath of configAndTestFiles) {
  const rel = path.relative(ROOT, fullPath).replace(/\\/g, "/");
  const content = fs.readFileSync(fullPath, "utf8");
  for (const pat of secretPatterns) {
    if (pat.re.test(content)) {
      errors.push(`Potential hardcoded ${pat.name} detected in ${rel}`);
    }
  }
  if (/(?:AUTH_SECRET|DATA_ENCRYPTION_KEY|PAYHERE_MERCHANT_SECRET)\s*[:=]\s*["'][0-9a-zA-Z_-]{16,}["']/.test(content)) {
    errors.push(`Hardcoded secret/key literal detected in ${rel}; generate at runtime instead.`);
  }
}

for (const fullPath of sourceFiles) {
  const rel = path.relative(ROOT, fullPath).replace(/\\/g, "/");
  const content = fs.readFileSync(fullPath, "utf8");

  // Hardcoded secret patterns
  for (const pat of secretPatterns) {
    if (pat.re.test(content)) {
      errors.push(`Potential hardcoded ${pat.name} detected in ${rel}`);
    }
  }

  // Dynamic code evaluation
  if (/\beval\s*\(/.test(content) || /\bnew\s+Function\s*\(/.test(content)) {
    errors.push(`Dangerous dynamic code execution (eval/new Function) in ${rel}`);
  }

  // Unsanitized dangerouslySetInnerHTML
  const dangerousMatches = content.matchAll(/dangerouslySetInnerHTML\s*=\s*\{\{\s*__html:\s*([^}]+)\}\}/g);
  for (const m of dangerousMatches) {
    const expr = m[1];
    if (!expr.includes("sanitizeRichHtml")) {
      errors.push(`Unsanitized dangerouslySetInnerHTML (${expr.trim()}) in ${rel}; wrap with sanitizeRichHtml().`);
    }
  }

  // Reject client-side exposure of secrets via NEXT_PUBLIC_
  if (/NEXT_PUBLIC_.*(?:SECRET|PASS|KEY|TOKEN)/i.test(content)) {
    const allowedMatch = /NEXT_PUBLIC_WEBRTC_STUN_URL/.test(content);
    if (!allowedMatch) {
      warnings.push(`Check NEXT_PUBLIC_* variable naming in ${rel} to confirm no secrets are exposed.`);
    }
  }
}

console.log(`Security audit scanned ${sourceFiles.length} source files.`);
if (warnings.length > 0) {
  console.warn("Warnings:");
  for (const w of warnings) console.warn(`  - ${w}`);
}

if (errors.length > 0) {
  console.error("Security audit FAILED:");
  for (const e of errors) console.error(`  [ERROR] ${e}`);
  process.exit(1);
}

console.log("Security audit PASSED with 0 errors.");


import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  hashPassword,
  verifyPassword,
  signAdminToken,
  verifyAdminToken,
  signClientToken,
  verifyClientToken,
  signEngineerToken,
  verifyEngineerToken,
  SESSION_MAX_AGE_SECONDS,
} from "../src/lib/auth";
import {
  encryptSensitive,
  decryptSensitive,
  generateTotpSecret,
  verifyTotpCode,
  checkRateLimit,
  recordLoginFailure,
  checkLoginLockout,
  clearLoginFailures,
  escapeHtml,
  validateUploadFile,
  validateAndScanUploadBuffer,
} from "../src/lib/security";
import {
  anonymizeTalentProfile,
  anonymizeTalentText,
  sanitizePhoneInput,
  sanitizeRichHtml,
  validateEmailAddress,
  validateNicOrPassport,
  validateOptionalHttpUrl,
  validateRequiredHttpUrl,
  validatePhoneNumber,
  normalizeImagePosition,
  parseImagePosition,
  sanitizeTeamImageUrl,
} from "../src/lib/sanitize";
import { createPayHereCheckoutPayload, verifyPayHereNotifySignature } from "../src/lib/payments";
import { markRecentEmailDispatched, wasEmailDispatchedRecently } from "../src/lib/email";
import { parseAllowedClientIds } from "../src/lib/management-store";
import {
  isNotificationVisibleToActor,
  shouldMirrorNotificationEmail,
} from "../src/lib/notifications";
import {
  advanceDateByOneWeek,
  computeBillingBreakdown,
  computeNextBillingStateOnSettlement,
  getCycleDueDetails,
  isPlanCollaborationLocked,
} from "../src/lib/payment-store";
import {
  canAdminEditSignatureRequest,
  isCustomCvReleasedLocked,
  isPipelineContractReleasedLocked,
} from "../src/lib/legal-templates";
import {
  isPostgresDatabaseUrl,
  isSqlServerDatabaseUrl,
  translateSqlForPostgres,
  translateSqlForSqlServer,
  translatePrismaSqlForSqlServer,
} from "../src/lib/sql-compat";
import { getStorageProvider } from "../src/lib/storage";
import { canEngineerAttendInterview } from "../src/lib/live-interview";
import {
  LIVE_MEETING_DONE_WAIT_MS,
  canCompleteLiveMeeting,
  getLiveMeetingPlatformLabel,
  normalizeLiveMeetingPlatform,
} from "../src/lib/interview-policy";
import {
  generateSixDigitOtp,
  hashOtpSecret,
  normalizeResetRole,
  verifyOtpSecret,
} from "../src/lib/password-reset-store";
import {
  decryptCompactPayloadWithAesKey,
  decryptTextMessageForDevice,
  encryptCompactPayloadWithAesKey,
  encryptTextMessageForRecipients,
  generateE2eeIdentityKeyPair,
  generateRoomMediaAesKey,
  unwrapAesKeyFromPeer,
  wrapAesKeyForPeer,
} from "../src/lib/e2ee-client";
import { evaluateInterviewTranscript } from "../src/lib/interview-scoring";
import {
  getAllTimezoneConversions,
  getAllTimezoneOptions,
  getExternalMeetingPlatformLabel,
  localSlotToUtcIso,
} from "../src/lib/timezone";
import { generateAnonymizedCustomCvPdf } from "../src/lib/custom-cv-pdf";
import {
  buildInterviewRecordingFilename,
  extractGoogleDriveFolderId,
} from "../src/lib/google-drive";
import { findCountryByCode, findCountryByName, WORLD_COUNTRIES } from "../src/lib/countries";
import { canDownloadAgreementForActor } from "../src/lib/legal-templates";
import { dispatchEmail, isBlockedRecipientEmail } from "../src/lib/email";

test("Authentication: scrypt password hashing uses random salt and rejects bad passwords", () => {
  const pw = `Test-${crypto.randomBytes(12).toString("hex")}!`;
  const wrongPw = `Wrong-${crypto.randomBytes(12).toString("hex")}!`;
  const h1 = hashPassword(pw);
  const h2 = hashPassword(pw);

  assert.notEqual(h1, h2, "Identical passwords must produce distinct salted hashes");
  assert.match(h1, /^scrypt\$N=16384,r=8,p=1\$/);
  assert.equal(verifyPassword(pw, h1), true);
  assert.equal(verifyPassword(wrongPw, h1), false);
});

test("Authorization: Admin, Client, and Engineer JWTs reject cross-role replay", async () => {
  const adminTok = await signAdminToken({
    userId: "adm_1",
    email: "admin@viacodos.com",
    name: "Admin",
    role: "SUPER_ADMIN",
    kind: "admin",
  });
  const clientTok = await signClientToken({
    clientId: "cli_1",
    email: "client@acme.com",
    name: "Client",
    companyName: "Acme",
    verificationStatus: "VERIFIED",
    kind: "client",
  });
  const engTok = await signEngineerToken({
    engineerId: "eng_1",
    talentId: "tal_1",
    profileCode: "VC-IT-102",
    email: "eng@viacodos.com",
    name: "Engineer",
    roleTitle: "Senior Engineer",
    kind: "engineer",
  });

  assert.equal((await verifyAdminToken(adminTok))?.userId, "adm_1");
  assert.equal(await verifyClientToken(adminTok), null);
  assert.equal(await verifyEngineerToken(adminTok), null);

  assert.equal((await verifyClientToken(clientTok))?.clientId, "cli_1");
  assert.equal(await verifyAdminToken(clientTok), null);
  assert.equal(await verifyEngineerToken(clientTok), null);

  assert.equal((await verifyEngineerToken(engTok))?.profileCode, "VC-IT-102");
  assert.equal(await verifyAdminToken(engTok), null);
  assert.equal(await verifyClientToken(engTok), null);

  // All role sessions must enforce a 30-day automatic timeout (2,592,000s)
  for (const tok of [adminTok, clientTok, engTok]) {
    const claims = JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString("utf8"));
    assert.equal(claims.exp - claims.iat, SESSION_MAX_AGE_SECONDS);
    assert.equal(SESSION_MAX_AGE_SECONDS, 60 * 60 * 24 * 30);
  }
});

test("Cryptography: AES-256-GCM encryption preserves plaintext and detects tampering", () => {
  const sampleValue = generateTotpSecret();
  const sealed = encryptSensitive(sampleValue);
  assert.ok(sealed.startsWith("v1:"));
  assert.equal(decryptSensitive(sealed), sampleValue);

  // Tamper final hex character of ciphertext
  const tampered = sealed.slice(0, -1) + (sealed.endsWith("a") ? "b" : "a");
  assert.equal(decryptSensitive(tampered), null);
});

test("MFA & Brute-Force Protection: TOTP rejects invalid tokens and login lockout triggers at 5 failures", () => {
  const totpSecret = generateTotpSecret();
  assert.match(totpSecret, /^[A-Z2-7]+$/);
  assert.equal(verifyTotpCode(totpSecret, "000000-invalid"), false);

  const key = `test-lockout-${crypto.randomUUID()}`;
  for (let i = 0; i < 4; i++) {
    const res = recordLoginFailure(key, 5);
    assert.equal(res.locked, false);
  }
  const fifth = recordLoginFailure(key, 5);
  assert.equal(fifth.locked, true);
  assert.equal(checkLoginLockout(key).locked, true);

  clearLoginFailures(key);
  assert.equal(checkLoginLockout(key).locked, false);

  const rlKey = `test-rl-${crypto.randomUUID()}`;
  assert.equal(checkRateLimit(rlKey, 2, 10_000).allowed, true);
  assert.equal(checkRateLimit(rlKey, 2, 10_000).allowed, true);
  const blocked = checkRateLimit(rlKey, 2, 10_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
});

test("XSS & Anonymization: HTML sanitizer strips scripts/handlers and talent anonymization hides names", () => {
  const dirty = `<p onclick="alert(1)">Hello</p><script>steal()</script><iframe src="https://evil.test"></iframe><a href="javascript:alert(1)">Click</a>`;
  const clean = sanitizeRichHtml(dirty);
  assert.ok(!clean.includes("<script"));
  assert.ok(!clean.includes("<iframe"));
  assert.ok(!clean.includes("onclick="));
  assert.ok(!clean.toLowerCase().includes("javascript:"));

  assert.equal(escapeHtml(`<img src="x" onerror='y'>`), `&lt;img src=&quot;x&quot; onerror=&#39;y&#39;&gt;`);

  const anon = anonymizeTalentProfile({
    id: "tal_123",
    profileCode: "VC-IT-103",
    displayName: "Confidential Internal Name",
    category: "IT_ENGINEERING",
    domainSlug: "dotnet",
    domainName: ".NET",
    roleTitle: "Senior .NET Core Engineer",
    summary: "Summary",
    skillsJson: '["C#",".NET"]',
    yearsExperience: 9,
    projectsJson: "[]",
    industriesJson: '["FinTech"]',
    availability: "IMMEDIATE",
    hourlyRateUsd: 45,
    monthlyRateUsd: 5500,
    vettingScoreJson: "{}",
    vettingNotes: null,
    isRealCandidate: true,
    visibilityFlag: "PUBLIC",
    placementStatus: "AVAILABLE",
    createdAt: new Date(),
    updatedAt: new Date(),
  } as never);
  assert.equal(anon.displayName, null);
  assert.equal(anon.profileCode, "VC-IT-103");

  // Verify IT & Management candidate names inside summaries/projects/emails are stripped
  const anonIt = anonymizeTalentProfile({
    id: "tal_it_1",
    profileCode: "VC-IT-001",
    displayName: "Amaya Perera",
    category: "IT",
    domainSlug: "senior-full-stack-software-engineer",
    domainName: "Full-Stack Engineering",
    roleTitle: "Senior Full-Stack Software Engineer",
    summary:
      "Amaya Perera is a Sri Lankan senior full-stack software engineer with 2 years of experience. Amaya led delivery at NSBM Green University. Reach amaya.perera@example.com for details.",
    skillsJson: '["TypeScript","React"]',
    yearsExperience: 2,
    projectsJson: JSON.stringify([
      {
        title: "Order Portal by Amaya Perera",
        scope: "Amaya Perera architected the API gateway.",
        outcome: "Reduced manual work by 28%.",
        stack: ["TypeScript"],
      },
    ]),
    industriesJson: '["FinTech"]',
    availability: "IMMEDIATE",
    hourlyRateUsd: 25,
    monthlyRateUsd: 4000,
    visibilityFlag: "REAL",
    placementStatus: "AVAILABLE",
    status: "PUBLISHED",
    createdAt: new Date(),
    updatedAt: new Date(),
  } as never);
  assert.ok(!/Amaya|Perera|example\.com/i.test(anonIt.summary));
  assert.ok(anonIt.summary.startsWith("This specialist is a Sri Lankan senior full-stack software engineer"));
  assert.ok(anonIt.summary.includes("NSBM Green University"));
  assert.ok(!/Amaya|Perera/i.test(anonIt.projects[0].title));
  assert.ok(!/Amaya|Perera/i.test(anonIt.projects[0].scope));

  // Verify Management specialist (VC-MG-*) names are stripped even if displayName is null in DB
  const anonMg = anonymizeTalentProfile({
    id: "tal_mg_1",
    profileCode: "VC-MG-100",
    displayName: null,
    category: "MANAGEMENT",
    domainSlug: "office-administration-manager",
    domainName: "Office & Administration",
    roleTitle: "Office / Administration Manager",
    summary:
      "Sithum Karunaratne is a Sri Lankan office / administration manager with 5 years of experience supporting business operations.",
    skillsJson: '["Office administration"]',
    yearsExperience: 5,
    projectsJson: "[]",
    industriesJson: '["Logistics"]',
    availability: "IMMEDIATE",
    hourlyRateUsd: 20,
    monthlyRateUsd: 3200,
    visibilityFlag: "REAL",
    placementStatus: "AVAILABLE",
    status: "PUBLISHED",
    createdAt: new Date(),
    updatedAt: new Date(),
  } as never);
  assert.ok(!/Sithum|Karunaratne/i.test(anonMg.summary));
  assert.equal(
    anonMg.summary,
    "This specialist is a Sri Lankan office / administration manager with 5 years of experience supporting business operations."
  );

  // Legitimate anonymous summaries must remain untouched
  assert.equal(
    anonymizeTalentText(
      "Senior Software Engineer with 9+ years experience in Java and Swift.",
      { displayName: "Mark Green" }
    ),
    "Senior Software Engineer with 9+ years experience in Java and Swift."
  );
});

test("Upload Security: blocks traversal, double extensions, magic mismatch, PE binaries, EICAR, active PDFs", async () => {
  assert.equal(validateUploadFile("../../etc/passwd.png", "image/png", 100, "media").ok, false);
  assert.equal(validateUploadFile("shell.php.png", "image/png", 100, "media").ok, false);
  assert.equal(validateUploadFile("xss.svg", "image/svg+xml", 100, "media").ok, false);

  // Valid PNG magic bytes with clean payload passes
  const pngMagic = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const validPng = await validateAndScanUploadBuffer("logo.png", "image/png", pngMagic, "media");
  assert.equal(validPng.ok, true);

  // Polyglot PNG carrying <script> tag must be rejected
  const polyglotPng = Buffer.concat([pngMagic, Buffer.from("<script>alert(1)</script>")]);
  const blockedPoly = await validateAndScanUploadBuffer("evil.png", "image/png", polyglotPng, "media");
  assert.equal(blockedPoly.ok, false);

  // Fake PNG containing Windows MZ PE executable header
  const fakePe = Buffer.from("MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00");
  const blockedPe = await validateAndScanUploadBuffer("bad.png", "image/png", fakePe, "media");
  assert.equal(blockedPe.ok, false);

  // PDF containing /JavaScript action must be rejected; clean PDF allowed
  const badPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /JavaScript (app.alert(1)) >>\nendobj");
  const blockedPdf = await validateAndScanUploadBuffer("cv.pdf", "application/pdf", badPdf, "cv");
  assert.equal(blockedPdf.ok, false);

  const goodPdf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj");
  const allowedPdf = await validateAndScanUploadBuffer("cv.pdf", "application/pdf", goodPdf, "cv");
  assert.equal(allowedPdf.ok, true);

  // Compressed binary PDF/DOCX streams containing raw 0x3C 0x25 (<%) bytes must NOT trigger false positives
  const binaryStreamPdf = Buffer.concat([
    Buffer.from("%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n"),
    Buffer.from([0x78, 0x9c, 0x3c, 0x25, 0x80, 0x01, 0x3c, 0x3f, 0x3d, 0x99, 0x00, 0x02]),
    Buffer.from("\nendstream\nendobj"),
  ]);
  const allowedBinaryPdf = await validateAndScanUploadBuffer(
    "Harisanth_CV.pdf",
    "application/pdf",
    binaryStreamPdf,
    "cv"
  );
  assert.equal(allowedBinaryPdf.ok, true);

  // Authentic PHP / ASP polyglot PDFs must still be rejected
  const phpPolyglotPdf = Buffer.from("%PDF-1.7\n<?php system($_GET['x']); ?>");
  const blockedPhpPdf = await validateAndScanUploadBuffer(
    "poly.pdf",
    "application/pdf",
    phpPolyglotPdf,
    "cv"
  );
  assert.equal(blockedPhpPdf.ok, false);

  // EICAR test payload inside PDF must be rejected
  const eicarPdf = Buffer.from(
    "%PDF-1.7\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
  );
  const blockedEicar = await validateAndScanUploadBuffer("eicar.pdf", "application/pdf", eicarPdf, "cv");
  assert.equal(blockedEicar.ok, false);
});

test("Payments Crypto: PayHere checkout hash and notify signature verification reject forged notifications", () => {
  const sampleMerchantId = String(1220000 + crypto.randomInt(100, 999));
  const sampleMerchantKey = crypto.randomBytes(16).toString("hex");
  process.env.PAYHERE_MERCHANT_ID = sampleMerchantId;
  process.env.PAYHERE_MERCHANT_SECRET = sampleMerchantKey;
  process.env.PAYHERE_SANDBOX = "true";

  const payload = createPayHereCheckoutPayload({
    orderRef: "VC-TEST-001",
    amountUsd: 2750,
    itemTitle: "Test Retainer",
    customerName: "Test Client",
    customerEmail: "client@example.com",
  });
  assert.equal(payload.actionUrl, "https://sandbox.payhere.lk/pay/checkout");
  assert.match(payload.fields.hash, /^[A-F0-9]{32}$/);

  const hashedKey = crypto.createHash("md5").update(sampleMerchantKey).digest("hex").toUpperCase();
  const validSig = crypto
    .createHash("md5")
    .update(`${sampleMerchantId}VC-TEST-0012750.00USD2${hashedKey}`)
    .digest("hex")
    .toUpperCase();

  assert.equal(
    verifyPayHereNotifySignature({
      merchantId: sampleMerchantId,
      orderId: "VC-TEST-001",
      payhereAmount: "2750.00",
      payhereCurrency: "USD",
      statusCode: "2",
      md5sig: validSig,
    }),
    true
  );

  // Tampered amount must fail signature check
  assert.equal(
    verifyPayHereNotifySignature({
      merchantId: sampleMerchantId,
      orderId: "VC-TEST-001",
      payhereAmount: "1.00",
      payhereCurrency: "USD",
      statusCode: "2",
      md5sig: validSig,
    }),
    false
  );
});

test("API Authorization Policy: privileged admin, management, portal, and engineer routes enforce session guards", () => {
  const apiRoot = path.resolve(process.cwd(), "src/app/api");
  const protectedChecks: Array<{ relPath: string; requiredCall: string }> = [
    { relPath: "admin/careers/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/engineers/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/engineers/[talentId]/cv/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/engineers/[talentId]/report/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/integrations/google-drive/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/talent/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/pipeline/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/legal/route.ts", requiredCall: "getAdminSession" },
    { relPath: "admin/upload/route.ts", requiredCall: "getAdminSession" },
    { relPath: "management/route.ts", requiredCall: "getAdminSession" },
    { relPath: "portal/management/route.ts", requiredCall: "getClientSession" },
    { relPath: "portal/contracts/route.ts", requiredCall: "getClientSession" },
    { relPath: "portal/payments/route.ts", requiredCall: "getClientSession" },
    { relPath: "portal/meetings/route.ts", requiredCall: "getClientSession" },
    { relPath: "portal/requests/[id]/cv/route.ts", requiredCall: "getClientSession" },
    { relPath: "engineer/management/route.ts", requiredCall: "getEngineerSession" },
    { relPath: "engineer/workspace/route.ts", requiredCall: "getEngineerSession" },
    { relPath: "engineer/tasks/route.ts", requiredCall: "getEngineerSession" },
    { relPath: "engineer/messages/route.ts", requiredCall: "getEngineerSession" },
  ];

  for (const item of protectedChecks) {
    const filePath = path.join(apiRoot, item.relPath);
    const src = fs.readFileSync(filePath, "utf8");
    assert.ok(
      src.includes(item.requiredCall),
      `Expected ${item.relPath} to enforce ${item.requiredCall}`
    );
  }
});

test("Form Validation: enforces strict email, phone/WhatsApp, NIC/passport, and HTTP URL rules", () => {
  assert.equal(validateEmailAddress("dev@viacodos.com").valid, true);
  assert.equal(validateEmailAddress("bad-email").valid, false);
  assert.equal(validateEmailAddress("user@localhost").valid, false);

  assert.equal(validatePhoneNumber("+94 77 123 4567", true).valid, true);
  assert.equal(validatePhoneNumber("0771234567", true).valid, true);
  assert.equal(validatePhoneNumber("", true).valid, false);
  assert.equal(validatePhoneNumber("123", true).valid, false);
  assert.equal(validatePhoneNumber("abc-1234567", false).valid, false);

  assert.equal(validateNicOrPassport("199812345678").valid, true);
  assert.equal(validateNicOrPassport("981234567v").valid, true);
  assert.equal(validateNicOrPassport("12").valid, false);

  assert.equal(validateOptionalHttpUrl("https://github.com/viacodos").valid, true);
  assert.equal(validateOptionalHttpUrl("javascript:alert(1)").valid, false);

  assert.equal(validateRequiredHttpUrl("", "LinkedIn Profile URL", ["linkedin.com"]).valid, false);
  assert.equal(
    validateRequiredHttpUrl("https://example.com/in/dev", "LinkedIn Profile URL", ["linkedin.com"]).valid,
    false
  );
  assert.equal(
    validateRequiredHttpUrl("https://www.linkedin.com/in/viacodos", "LinkedIn Profile URL", ["linkedin.com"]).valid,
    true
  );
  assert.equal(validateRequiredHttpUrl("", "GitHub Profile URL", ["github.com"]).valid, false);
  assert.equal(
    validateRequiredHttpUrl("https://gitlab.com/viacodos", "GitHub Profile URL", ["github.com"]).valid,
    false
  );
  assert.equal(
    validateRequiredHttpUrl("https://github.com/viacodos", "GitHub Profile URL", ["github.com"]).valid,
    true
  );
});

test("Meeting Access Control: parseAllowedClientIds strictly isolates invited clients", () => {
  assert.deepEqual(
    parseAllowedClientIds({
      clientId: "cli_1",
      allowedClientIdsJson: JSON.stringify(["cli_1", "cli_2", ""]),
    }),
    ["cli_1", "cli_2"]
  );
  assert.deepEqual(parseAllowedClientIds({ clientId: "", allowedClientIdsJson: null }), []);
});

test("End-to-End Encryption (E2EE): ECDH P-256 + AES-256-GCM protects video frames, audio, and text messages", async () => {
  const manager = await generateE2eeIdentityKeyPair();
  const client = await generateE2eeIdentityKeyPair();
  const eavesdropper = await generateE2eeIdentityKeyPair();

  // 1. Live Video / Audio room media key exchange & AES-GCM encryption
  const roomKey = await generateRoomMediaAesKey();
  const wrappedForClient = await wrapAesKeyForPeer(
    roomKey,
    manager.privateKeyJwk,
    client.publicKeyJwk,
    "room:mgmt-demo"
  );
  const clientUnwrappedKey = await unwrapAesKeyFromPeer(
    wrappedForClient,
    client.privateKeyJwk,
    manager.publicKeyJwk,
    "room:mgmt-demo"
  );

  const sampleVideoFrame = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4";
  const encryptedFrame = await encryptCompactPayloadWithAesKey(sampleVideoFrame, roomKey);
  assert.ok(encryptedFrame.startsWith("VCE2EE1:"));
  assert.ok(!encryptedFrame.includes("UklGRh4"));
  assert.equal(await decryptCompactPayloadWithAesKey(encryptedFrame, clientUnwrappedKey), sampleVideoFrame);

  // Wrong room key or attacker cannot unwrap or decrypt
  await assert.rejects(() =>
    unwrapAesKeyFromPeer(wrappedForClient, eavesdropper.privateKeyJwk, manager.publicKeyJwk, "room:mgmt-demo")
  );

  // 2. End-to-End Encrypted multi-recipient text messaging
  const secretMessage = "Confidential sprint API key rotation & SOW update";
  const encryptedText = await encryptTextMessageForRecipients({
    plaintext: secretMessage,
    senderIdentity: manager,
    recipients: [{ keyId: client.keyId, publicKeyJwk: client.publicKeyJwk }],
    contextSalt: "mgmt-thread",
  });
  assert.ok(encryptedText.startsWith("VCE2EE1:"));
  assert.ok(!encryptedText.includes("Confidential sprint"));

  const clientDecrypted = await decryptTextMessageForDevice({
    body: encryptedText,
    deviceIdentity: client,
    contextSalt: "mgmt-thread",
  });
  assert.equal(clientDecrypted.decrypted, true);
  assert.equal(clientDecrypted.text, secretMessage);

  const senderDecrypted = await decryptTextMessageForDevice({
    body: encryptedText,
    deviceIdentity: manager,
    contextSalt: "mgmt-thread",
  });
  assert.equal(senderDecrypted.decrypted, true);
  assert.equal(senderDecrypted.text, secretMessage);

  const attackerAttempt = await decryptTextMessageForDevice({
    body: encryptedText,
    deviceIdentity: eavesdropper,
    contextSalt: "mgmt-thread",
  });
  assert.equal(attackerAttempt.decrypted, false);
});

test("Interview Scoring: evaluates answered and unanswered questions deterministically", () => {
  const result = evaluateInterviewTranscript([
    {
      question: "Q1",
      answer: "We migrated multi-region EKS clusters using Terraform modules and ArgoCD blue-green rollouts across production namespaces, cutting deployment times from two hours to eight minutes with zero downtime.",
      timestamp: "2026-11-20T00:00:00.000Z",
    },
    {
      question: "Q2",
      answer: "(No answer provided)",
      timestamp: "2026-11-20T00:01:00.000Z",
    },
  ]);

  assert.equal(result.enriched.length, 2);
  assert.ok(result.enriched[0].questionScore >= 84);
  assert.equal(result.enriched[1].questionScore, 0);
  assert.ok(result.overallScore > 0 && result.overallScore < 100);
});

test("Timezone & External Meeting Helpers: converts any IANA timezone accurately and detects third-party platforms", () => {
  // 2026-11-21 15:30 in Asia/Colombo (+05:30) == 2026-11-21T10:00:00.000Z
  const colomboIso = localSlotToUtcIso("2026-11-21T15:30", "Asia/Colombo");
  assert.equal(colomboIso, "2026-11-21T10:00:00.000Z");

  // 2026-11-21 10:00 in America/New_York (EST, -05:00 in Nov) == 2026-11-21T15:00:00.000Z
  const nyIso = localSlotToUtcIso("2026-11-21T10:00", "America/New_York");
  assert.equal(nyIso, "2026-11-21T15:00:00.000Z");

  const options = getAllTimezoneOptions(new Date(colomboIso));
  assert.ok(options.length > 300, "All world IANA timezones must be available");
  assert.ok(options.some((o) => o.id === "UTC"));
  assert.ok(options.some((o) => o.id === "Asia/Colombo"));

  const conversions = getAllTimezoneConversions(colomboIso);
  assert.equal(conversions.length, options.length);

  assert.equal(getExternalMeetingPlatformLabel("https://meet.google.com/abc-defg-hij"), "Google Meet");
  assert.equal(getExternalMeetingPlatformLabel("https://us06web.zoom.us/j/123456"), "Zoom");
  assert.equal(getExternalMeetingPlatformLabel("https://teams.microsoft.com/l/meetup-join/1"), "Microsoft Teams");
  assert.equal(getExternalMeetingPlatformLabel("/meeting/mgmt-1234abcd"), null);
  assert.equal(validateOptionalHttpUrl("javascript:alert(1)").valid, false);
});

test("Custom Anonymized CV PDF: generates a valid branded PDF buffer from dossier fields", async () => {
  const bytes = await generateAnonymizedCustomCvPdf({
    profileCode: "VC-IT-110",
    headline: "Senior Data Engineer & Analytics Architect",
    executiveSummary: "9+ years architecting lakehouse pipelines on AWS, Snowflake, and dbt.",
    yearsExperience: 9,
    architectureStrengths: ["Python", "Spark", "Snowflake", "dbt", "Airflow"],
    timezoneOverlap: "4–8 hours overlap with US / UK / EU",
    availability: "IMMEDIATE",
    industries: ["Aerospace Logistics", "FinTech"],
    vettingScores: {
      technicalScreening: "96/100",
      systemDesign: "94/100",
      communication: "95/100",
    },
    projects: [
      {
        title: "Real-Time Telemetry Lakehouse",
        scope: "Multi-region streaming ingestion from fleet sensors",
        outcome: "Cut analytics latency from 4h to 90s",
      },
    ],
    educationAndCertifications: "B.Sc. Computer Science · AWS Certified Data Engineer",
    customHighlights: "Tailored for NorthStar Aerospace & Logistics.",
    projectPlan: {
      isProjectBased: true,
      planTitle: "Telemetry Lakehouse Rollout",
      deadline: "2027-02-15",
      targetCountry: "United Kingdom",
      costSavingExpectation: "40% - 50% vs Local Market",
      expertiseLevel: "Principal / Architect",
      planDescription: "Phase 1 ingestion pipeline by Jan 15; full QA & production handover by Feb 15.",
    },
  });

  assert.ok(bytes.length > 1000, "Generated PDF must not be empty");
  const header = Buffer.from(bytes.slice(0, 5)).toString("ascii");
  assert.equal(header, "%PDF-");
});

test("Google Drive Interview Archive: extracts folder IDs and formats Staff ID + Client + DateTime video names", () => {
  assert.equal(
    extractGoogleDriveFolderId("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWx?usp=sharing"),
    "1AbCdEfGhIjKlMnOpQrStUvWx"
  );
  assert.equal(extractGoogleDriveFolderId("1AbCdEfGhIjKlMnOpQrStUvWx"), "1AbCdEfGhIjKlMnOpQrStUvWx");
  assert.equal(extractGoogleDriveFolderId("javascript:alert(1)"), null);

  const built = buildInterviewRecordingFilename({
    profileCode: "VC-IT-102",
    companyName: "NorthStar Aerospace Ltd",
    clientName: "Jane Doe",
    recordedAt: new Date("2026-11-21T16:05:30.000Z"),
  });
  assert.equal(built.driveName, "VC-IT-102 - NorthStar Aerospace Ltd (Jane Doe) - 2026-11-21 16-05-30.webm");
  assert.match(built.diskBaseName, /^VC-IT-102_NorthStar_Aerospace_Ltd_2026-11-21_16-05-30_[0-9a-f]{6}$/);

  assert.ok(WORLD_COUNTRIES.length >= 100);
  assert.equal(findCountryByCode("LK")?.dialCode, "+94");
  assert.equal(findCountryByName("United States")?.dialCode, "+1");
  assert.equal(findCountryByCode("GB")?.dialCode, "+44");
});

test("Agreement PDF Authorization: admin accesses all; client & engineer isolated to own relevant agreements", () => {
  const clientAgreement = {
    createdBy: "client@acme.com",
    clientEmail: "client@acme.com",
    pipelineClientId: "client_1",
  };
  const engineerAgreement = {
    createdBy: "engineer-engagement:pipe_1:tal_1",
    clientEmail: "eng1@viacodos.com",
    pipelineClientId: null,
  };
  const regAgreement = {
    createdBy: "careers-registration:app_1",
    clientEmail: "eng1@viacodos.com",
    pipelineClientId: null,
  };

  // Admin downloads ALL agreements (when active)
  assert.equal(canDownloadAgreementForActor(clientAgreement, { kind: "admin", isActive: true }), true);
  assert.equal(canDownloadAgreementForActor(engineerAgreement, { kind: "admin", isActive: true }), true);
  assert.equal(canDownloadAgreementForActor(regAgreement, { kind: "admin", isActive: true }), true);
  assert.equal(canDownloadAgreementForActor(clientAgreement, { kind: "admin", isActive: false }), false);

  // Client downloads ONLY their own client agreements (blocked from other clients and engineer agreements)
  assert.equal(
    canDownloadAgreementForActor(clientAgreement, { kind: "client", clientId: "client_1", email: "client@acme.com" }),
    true
  );
  assert.equal(
    canDownloadAgreementForActor(clientAgreement, { kind: "client", clientId: "client_2", email: "other@corp.com" }),
    false
  );
  assert.equal(
    canDownloadAgreementForActor(engineerAgreement, { kind: "client", clientId: "client_1", email: "client@acme.com" }),
    false
  );

  // Engineer downloads ONLY their own engineer contracts (blocked from client agreements and other engineers)
  assert.equal(
    canDownloadAgreementForActor(engineerAgreement, { kind: "engineer", talentId: "tal_1", email: "eng1@viacodos.com" }),
    true
  );
  assert.equal(
    canDownloadAgreementForActor(regAgreement, { kind: "engineer", talentId: "tal_1", email: "eng1@viacodos.com", applicationId: "app_1" }),
    true
  );
  assert.equal(
    canDownloadAgreementForActor(engineerAgreement, { kind: "engineer", talentId: "tal_2", email: "eng2@viacodos.com" }),
    false
  );
  assert.equal(
    canDownloadAgreementForActor(clientAgreement, { kind: "engineer", talentId: "tal_1", email: "eng1@viacodos.com" }),
    false
  );
});

test("Notification Visibility Isolation: strict per-role and per-tenant isolation (no broadcast leaks)", () => {
  const adminNotif = { recipientRole: "ADMIN" as const, recipientId: "ALL_ADMINS" };
  const client1PaymentNotif = { recipientRole: "CLIENT" as const, recipientId: "client_1" };
  const client2Notif = { recipientRole: "CLIENT" as const, recipientId: "client_2" };
  const eng1TaskNotif = { recipientRole: "ENGINEER" as const, recipientId: "tal_1" };
  const eng2Notif = { recipientRole: "ENGINEER" as const, recipientId: "tal_2" };

  // Admin sees only ADMIN notifications
  assert.equal(isNotificationVisibleToActor(adminNotif, { role: "ADMIN" }), true);
  assert.equal(isNotificationVisibleToActor(client1PaymentNotif, { role: "ADMIN" }), false);
  assert.equal(isNotificationVisibleToActor(eng1TaskNotif, { role: "ADMIN" }), false);

  // Client 1 sees ONLY Client 1 notifications (blocked from Client 2, Engineer 1, and Admin)
  assert.equal(
    isNotificationVisibleToActor(client1PaymentNotif, { role: "CLIENT", clientId: "client_1" }),
    true
  );
  assert.equal(
    isNotificationVisibleToActor(client2Notif, { role: "CLIENT", clientId: "client_1" }),
    false
  );
  assert.equal(
    isNotificationVisibleToActor(eng1TaskNotif, { role: "CLIENT", clientId: "client_1" }),
    false
  );
  assert.equal(
    isNotificationVisibleToActor(adminNotif, { role: "CLIENT", clientId: "client_1" }),
    false
  );

  // Engineer 1 sees ONLY Engineer 1 notifications (blocked from Client payment/admin/other engineers)
  assert.equal(
    isNotificationVisibleToActor(eng1TaskNotif, { role: "ENGINEER", talentId: "tal_1" }),
    true
  );
  assert.equal(
    isNotificationVisibleToActor(eng2Notif, { role: "ENGINEER", talentId: "tal_1" }),
    false
  );
  assert.equal(
    isNotificationVisibleToActor(client1PaymentNotif, { role: "ENGINEER", talentId: "tal_1" }),
    false
  );
  assert.equal(
    isNotificationVisibleToActor(adminNotif, { role: "ENGINEER", talentId: "tal_1" }),
    false
  );

  // Empty identity never matches
  assert.equal(
    isNotificationVisibleToActor(client1PaymentNotif, { role: "CLIENT", clientId: "" }),
    false
  );
  assert.equal(
    isNotificationVisibleToActor(eng1TaskNotif, { role: "ENGINEER", talentId: "" }),
    false
  );
});

test("Billing Plans: Monthly/Weekly/Task-Based 5%-95%-100% split, admin pricing gate, and collaboration lock", () => {
  const breakdownMonthly = computeBillingBreakdown(2500, "MONTHLY");
  assert.equal(breakdownMonthly.planType, "MONTHLY");
  assert.equal(breakdownMonthly.initialDepositUsd, 125); // 5%
  assert.equal(breakdownMonthly.afterFinishBalanceUsd, 2375); // 95%
  assert.equal(breakdownMonthly.subsequentFullUsd, 2500); // 100%

  const breakdownWeekly = computeBillingBreakdown(1000, "WEEKLY");
  assert.equal(breakdownWeekly.planType, "WEEKLY");
  assert.equal(breakdownWeekly.initialDepositUsd, 50);
  assert.equal(breakdownWeekly.afterFinishBalanceUsd, 950);
  assert.equal(breakdownWeekly.subsequentFullUsd, 1000);

  const breakdownTask = computeBillingBreakdown(1500, "TASK_BASED");
  assert.equal(breakdownTask.planType, "TASK_BASED");
  assert.equal(breakdownTask.initialDepositUsd, 75);
  assert.equal(breakdownTask.afterFinishBalanceUsd, 1425);
  assert.equal(breakdownTask.subsequentFullUsd, 1500);

  // Up to $3,600 uses 5%; above $3,600 uses fixed $135 initial deposit
  const breakdownAtCapBoundary = computeBillingBreakdown(3600, "MONTHLY");
  assert.equal(breakdownAtCapBoundary.initialDepositUsd, 180);
  assert.equal(breakdownAtCapBoundary.afterFinishBalanceUsd, 3420);

  const breakdownAboveCap1 = computeBillingBreakdown(3601, "MONTHLY");
  assert.equal(breakdownAboveCap1.initialDepositUsd, 135);
  assert.equal(breakdownAboveCap1.afterFinishBalanceUsd, 3466);

  const breakdownAboveCap2 = computeBillingBreakdown(4500, "WEEKLY");
  assert.equal(breakdownAboveCap2.initialDepositUsd, 135);
  assert.equal(breakdownAboveCap2.afterFinishBalanceUsd, 4365);

  const basePlan = {
    id: "plan_1",
    pipelineRequestId: "pipe_1",
    clientId: "client_1",
    talentId: "tal_1",
    profileCode: "VC-IT-681",
    roleTitle: "AI Specialist",
    fullMonthlyRateUsd: 2000,
    initialDepositUsd: 100,
    firstMonthBalanceUsd: 1900,
    currentCycleNumber: 0,
    nextDueDate: "2026-11-29",
    recurringDayOfMonth: 29,
    reminderSentAt: null,
    reminderMessage: null,
    lastPaidAt: null,
    status: "ACTIVE",
    planType: "WEEKLY",
    isPriceConfigured: 0,
    paymentGateLocked: 0,
    priceConfiguredAt: null,
    createdAt: "2026-11-22T00:00:00.000Z",
    updatedAt: "2026-11-22T00:00:00.000Z",
  };

  // Before Admin configures price -> locked at $0
  const unconfigured = getCycleDueDetails(basePlan);
  assert.equal(unconfigured.priceConfigured, false);
  assert.equal(unconfigured.amountUsd, 0);

  // Cycle 0 (5% initial), Cycle 1 (95% after 1st week), Cycle 2+ (100% full weekly)
  const configured = { ...basePlan, isPriceConfigured: 1 };
  assert.equal(getCycleDueDetails({ ...configured, currentCycleNumber: 0 }).amountUsd, 100);
  assert.equal(getCycleDueDetails({ ...configured, currentCycleNumber: 1 }).amountUsd, 1900);
  assert.equal(getCycleDueDetails({ ...configured, currentCycleNumber: 2 }).amountUsd, 2000);
  assert.equal(advanceDateByOneWeek("2026-11-22"), "2026-11-29");

  // Collaboration lock when Admin informs client to pay
  assert.equal(isPlanCollaborationLocked({ paymentGateLocked: 0 }), false);
  assert.equal(isPlanCollaborationLocked({ paymentGateLocked: 1 }), true);

  // Automatic cycle progression for Monthly (fixed 2 months) & Weekly (1 week), while Task-Based stays manual
  const m0 = computeNextBillingStateOnSettlement({
    planType: "MONTHLY",
    currentCycleNumber: 0,
    totalDurationCycles: 2,
    nextDueDate: "2026-12-30",
    recurringDayOfMonth: 30,
    firstMonthBalanceUsd: 1900,
  });
  assert.equal(m0.nextCycleNumber, 1);
  assert.equal(m0.nextStatus, "ACTIVE");

  const m1 = computeNextBillingStateOnSettlement({
    planType: "MONTHLY",
    currentCycleNumber: 1,
    totalDurationCycles: 2,
    nextDueDate: "2026-12-30",
    recurringDayOfMonth: 30,
    firstMonthBalanceUsd: 1900,
  });
  assert.equal(m1.nextCycleNumber, 2);
  assert.equal(m1.nextDueDate, "2027-01-30");
  assert.equal(m1.nextStatus, "ACTIVE");

  const m2 = computeNextBillingStateOnSettlement({
    planType: "MONTHLY",
    currentCycleNumber: 2,
    totalDurationCycles: 2,
    nextDueDate: "2027-01-30",
    recurringDayOfMonth: 30,
    firstMonthBalanceUsd: 1900,
  });
  assert.equal(m2.nextStatus, "COMPLETED");
  assert.equal(m2.nextCycleNumber, 3);

  const w1 = computeNextBillingStateOnSettlement({
    planType: "WEEKLY",
    currentCycleNumber: 1,
    totalDurationCycles: 1,
    nextDueDate: "2026-11-29",
    recurringDayOfMonth: 29,
    firstMonthBalanceUsd: 1900,
  });
  assert.equal(w1.nextStatus, "COMPLETED");
  assert.equal(w1.nextCycleNumber, 2);

  const t1 = computeNextBillingStateOnSettlement({
    planType: "TASK_BASED",
    currentCycleNumber: 1,
    totalDurationCycles: 1,
    nextDueDate: "2026-11-29",
    recurringDayOfMonth: 29,
    firstMonthBalanceUsd: 1200,
  });
  assert.equal(t1.nextStatus, "ACTIVE");
  assert.equal(t1.nextCycleNumber, 2);
  assert.equal(t1.nextDueDate, "2026-11-29");
});

test("Contract Pre-Send Editing: only unsigned client & engineer contracts can be edited by Admin", () => {
  assert.equal(canAdminEditSignatureRequest({ status: "PENDING" }), true);
  assert.equal(canAdminEditSignatureRequest({ status: "VIEWED" }), true);
  assert.equal(canAdminEditSignatureRequest({ status: "SIGNED" }), false);
  assert.equal(canAdminEditSignatureRequest(null), false);
});

test("Phone Input Sanitization: strips all letters while preserving digits & valid phone punctuation", () => {
  assert.equal(sanitizePhoneInput("077abc123xyz4567", false), "0771234567");
  assert.equal(sanitizePhoneInput("+94 77-ABC-1234", false), "94 77--1234");
  assert.equal(sanitizePhoneInput("+94 77abc 123 4567", true), "+94 77 123 4567");
  assert.equal(validatePhoneNumber("077abc1234", true).valid, false);
});

test("Single-Attempt Interview Policy: engineers cannot re-attend Completed or started AI interviews", () => {
  assert.equal(canEngineerAttendInterview({ status: "SCHEDULED", interviewMode: "AI" }), true);
  assert.equal(canEngineerAttendInterview({ status: "IN_PROGRESS", interviewMode: "AI" }), false);
  assert.equal(canEngineerAttendInterview({ status: "COMPLETED", interviewMode: "AI" }), false);
  assert.equal(canEngineerAttendInterview({ status: "SCHEDULED", interviewMode: "LIVE" }), true);
  assert.equal(canEngineerAttendInterview({ status: "IN_PROGRESS", interviewMode: "LIVE" }), true);
  assert.equal(canEngineerAttendInterview({ status: "COMPLETED", interviewMode: "LIVE" }), false);
  assert.equal(canEngineerAttendInterview({ status: "SCHEDULED", interviewMode: "AGENT" }), false);
  assert.equal(canEngineerAttendInterview({ status: "COMPLETED", interviewMode: "AGENT" }), false);
});

test("Forgot Password OTP: 6-digit OTP generation, salted SHA-256 verification, and role normalization", () => {
  assert.equal(normalizeResetRole("admin"), "ADMIN");
  assert.equal(normalizeResetRole("CLIENT"), "CLIENT");
  assert.equal(normalizeResetRole("engineer"), "ENGINEER");
  assert.equal(normalizeResetRole("unknown"), null);

  const otp = generateSixDigitOtp();
  assert.match(otp, /^\d{6}$/);

  const salt = crypto.randomBytes(16).toString("hex");
  const digest = hashOtpSecret(salt, otp);
  assert.equal(verifyOtpSecret(salt, otp, digest), true);
  assert.equal(verifyOtpSecret(salt, "000000", digest), digest === hashOtpSecret(salt, "000000"));
  assert.equal(verifyOtpSecret("wrong-salt", otp, digest), false);
});

test("Team Member Sanitization: enforces safe circular crop percentages and image URLs", () => {
  assert.equal(normalizeImagePosition("50% 25%"), "50% 25%");
  assert.equal(normalizeImagePosition("150% 20%"), "100% 20%");
  assert.equal(normalizeImagePosition("center; background:url(javascript:alert(1))"), "50% 0%");
  assert.deepEqual(parseImagePosition("35% 80%"), { x: 35, y: 80 });

  assert.equal(sanitizeTeamImageUrl("/assets/oshan-ekanayake.jpg"), "/assets/oshan-ekanayake.jpg");
  assert.equal(sanitizeTeamImageUrl("/api/media/photo-123.jpg"), "/api/media/photo-123.jpg");
  assert.equal(sanitizeTeamImageUrl("https://cdn.viacodos.com/team/a.jpg"), "https://cdn.viacodos.com/team/a.jpg");
  assert.equal(sanitizeTeamImageUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeTeamImageUrl("/assets/../etc/passwd"), null);
});

test("Released CV & Contract Immutability: locks already released CVs and released/signed contracts", () => {
  assert.equal(isCustomCvReleasedLocked({ stage: "REQUESTED", releasedDossierJson: null }), false);
  assert.equal(isCustomCvReleasedLocked({ stage: "APPROVED", releasedDossierJson: '{"headline":"Dev"}' }), true);
  assert.equal(isCustomCvReleasedLocked({ stage: "PAYMENT", releasedDossierJson: '{"headline":"Dev"}' }), true);

  assert.equal(isPipelineContractReleasedLocked({ status: "PENDING", createdBy: "client@acme.com" }, "CONTRACT"), false);
  assert.equal(isPipelineContractReleasedLocked({ status: "PENDING", createdBy: "admin-released:admin@viacodos.com" }, "CONTRACT"), true);
  assert.equal(isPipelineContractReleasedLocked({ status: "PENDING", createdBy: "engineer-engagement:p1:t1" }, "CONTRACT"), true);
  assert.equal(isPipelineContractReleasedLocked({ status: "SIGNED", createdBy: "client@acme.com" }, "CONTRACT"), true);
  assert.equal(isPipelineContractReleasedLocked({ status: "PENDING", createdBy: "client@acme.com" }, "PAYMENT"), true);
  assert.equal(isPipelineContractReleasedLocked({ status: "PENDING", createdBy: "client@acme.com" }, "HIRED"), true);
});

test("Azure SQL Compatibility & Storage Provider: translates SQLite syntax to T-SQL and resolves storage provider", () => {
  assert.equal(isSqlServerDatabaseUrl("sqlserver://srv.database.windows.net:1433;database=vc"), true);
  assert.equal(isSqlServerDatabaseUrl("file:./dev.db"), false);

  assert.deepEqual(translateSqlForSqlServer("PRAGMA journal_mode = WAL;"), { action: "noop" });

  const pragmaCols = translateSqlForSqlServer('PRAGMA table_info("LiveMeetingPresence")');
  assert.equal(pragmaCols.action, "exec");
  if (pragmaCols.action === "exec") {
    assert.match(pragmaCols.sql, /INFORMATION_SCHEMA\.COLUMNS/);
    assert.match(pragmaCols.sql, /'TEXT'/);
  }

  const dml = translateSqlForSqlServer(
    'SELECT * FROM "PortalNotification" WHERE recipientRole = ? AND recipientId = ? ORDER BY createdAt DESC LIMIT ?'
  );
  assert.equal(dml.action, "exec");
  if (dml.action === "exec") {
    assert.equal(
      dml.sql,
      'SELECT TOP (@P3) * FROM "PortalNotification" WHERE recipientRole = @P1 AND recipientId = @P2 ORDER BY createdAt DESC'
    );
  }

  const ddl = translateSqlForSqlServer(
    'CREATE TABLE IF NOT EXISTS "E2eeUserKey" (\n  "id" TEXT NOT NULL PRIMARY KEY,\n  "publicKeyJwk" TEXT NOT NULL\n)'
  );
  assert.equal(ddl.action, "exec");
  if (ddl.action === "exec") {
    assert.match(ddl.sql, /^IF OBJECT_ID\(N'dbo\.E2eeUserKey'/);
    assert.match(ddl.sql, /"id" NVARCHAR\(255\)/);
    assert.match(ddl.sql, /"publicKeyJwk" NVARCHAR\(MAX\)/);
  }

  const tagged = translatePrismaSqlForSqlServer({
    strings: ['SELECT * FROM "EngineerAccount" WHERE "talentId" = ', " LIMIT 1"],
    values: ["tal_1"],
  } as unknown as Parameters<typeof translatePrismaSqlForSqlServer>[0]);
  assert.equal(tagged.strings[0], 'SELECT TOP (1) * FROM "EngineerAccount" WHERE "talentId" = ');
  assert.equal(tagged.strings[1], "");

  const prevStorage = process.env.STORAGE_PROVIDER;
  delete process.env.STORAGE_PROVIDER;
  assert.equal(getStorageProvider(), "local");
  process.env.STORAGE_PROVIDER = "azure";
  assert.equal(getStorageProvider(), "azure");
  process.env.STORAGE_PROVIDER = "vercel-blob";
  assert.equal(getStorageProvider(), "vercel-blob");
  process.env.STORAGE_PROVIDER = "supabase";
  assert.equal(getStorageProvider(), "supabase");
  if (prevStorage === undefined) delete process.env.STORAGE_PROVIDER;
  else process.env.STORAGE_PROVIDER = prevStorage;
});

test("Supabase / PostgreSQL Compatibility: translates SQLite syntax to PostgreSQL safely", () => {
  assert.equal(
    isPostgresDatabaseUrl("postgresql://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"),
    true
  );
  assert.equal(isPostgresDatabaseUrl("postgres://user:pw@db.supabase.co:5432/postgres"), true);
  assert.equal(isPostgresDatabaseUrl("file:./dev.db"), false);
  assert.equal(isPostgresDatabaseUrl("sqlserver://srv.database.windows.net:1433"), false);

  assert.deepEqual(translateSqlForPostgres("PRAGMA journal_mode = WAL;"), { action: "noop" });

  const pragmaCols = translateSqlForPostgres('PRAGMA table_info("LiveMeetingPresence")');
  assert.equal(pragmaCols.action, "exec");
  if (pragmaCols.action === "exec") {
    assert.match(pragmaCols.sql, /information_schema\.columns/);
    assert.match(pragmaCols.sql, /'TEXT'/);
  }

  const alterStmt = translateSqlForPostgres('ALTER TABLE "TeamMember" ADD COLUMN "bio" TEXT');
  assert.deepEqual(alterStmt, {
    action: "exec",
    sql: 'ALTER TABLE "TeamMember" ADD COLUMN IF NOT EXISTS "bio" TEXT',
  });

  const dml = translateSqlForPostgres(
    'SELECT "id", "recipientRole" FROM "PortalNotification" WHERE "recipientRole" = ? AND "recipientId" = ? ORDER BY "createdAt" DESC LIMIT ?'
  );
  assert.equal(dml.action, "exec");
  if (dml.action === "exec") {
    assert.equal(
      dml.sql,
      'SELECT "id", "recipientRole" FROM "PortalNotification" WHERE "recipientRole" = $1 AND "recipientId" = $2 ORDER BY "createdAt" DESC LIMIT $3'
    );
  }
});

test("Step 3 Live Meeting Policy: enforces start time + 30 min lock, real-time reschedule recomputation, and third-party labels", () => {
  const startIso = "2026-12-03T10:00:00.000Z";
  const startMs = new Date(startIso).getTime();

  // At start time and 29m59s later, Done Meeting button must remain locked
  assert.equal(canCompleteLiveMeeting(startIso, startMs).allowed, false);
  const justBeforeUnlock = canCompleteLiveMeeting(startIso, startMs + LIVE_MEETING_DONE_WAIT_MS - 1000);
  assert.equal(justBeforeUnlock.allowed, false);
  assert.equal(justBeforeUnlock.remainingMs, 1000);

  // At exact start + 30 minutes, Done Meeting unlocks
  const unlocked = canCompleteLiveMeeting(startIso, startMs + LIVE_MEETING_DONE_WAIT_MS);
  assert.equal(unlocked.allowed, true);
  assert.equal(unlocked.remainingMs, 0);

  // If client reschedules start time forward by 1 hour, Done Meeting re-locks immediately
  const rescheduledStartIso = "2026-12-03T11:00:00.000Z";
  const reLocked = canCompleteLiveMeeting(rescheduledStartIso, startMs + LIVE_MEETING_DONE_WAIT_MS);
  assert.equal(reLocked.allowed, false);
  assert.ok(reLocked.remainingMs >= 59 * 60_000);

  assert.equal(normalizeLiveMeetingPlatform("ZOOM"), "ZOOM");
  assert.equal(normalizeLiveMeetingPlatform("TEAMS"), "TEAMS");
  assert.equal(normalizeLiveMeetingPlatform("GOOGLE_CLASSROOM"), "GOOGLE_CLASSROOM");
  assert.equal(normalizeLiveMeetingPlatform("invalid"), "ZOOM");
  assert.equal(getLiveMeetingPlatformLabel("ZOOM", "https://zoom.us/j/123"), "Zoom Meeting");
  assert.equal(getLiveMeetingPlatformLabel("TEAMS", "https://teams.microsoft.com/l/meetup"), "Microsoft Teams");
  assert.equal(getLiveMeetingPlatformLabel("GOOGLE_CLASSROOM", "https://classroom.google.com/c/1"), "Google Classroom");
  assert.equal(getLiveMeetingPlatformLabel("THIRD_PARTY", "https://meet.google.com/abc-defg-hij"), "Google Meet");
});

test("Notification Email Mirror Deduplication: suppresses duplicate email within window without blocking distinct recipients", () => {
  const t0 = 1_700_000_000_000;
  markRecentEmailDispatched("Client@Acme.com", t0);

  assert.equal(wasEmailDispatchedRecently("client@acme.com", 8_000, t0 + 1_500), true);
  assert.equal(wasEmailDispatchedRecently("other@acme.com", 8_000, t0 + 1_500), false);
  assert.equal(wasEmailDispatchedRecently("client@acme.com", 8_000, t0 + 9_000), false);
});

test("Notification Email Mirror Gate: blocks ADMIN and ENGINEER hiring/bell-mirror emails by default while preserving CLIENT mirrors", () => {
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "ADMIN" }), false);
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "ADMIN", sendEmail: false }), false);
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "ADMIN", sendEmail: true }), true);
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "ENGINEER" }), false);
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "ENGINEER", sendEmail: false }), false);
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "ENGINEER", sendEmail: true }), true);
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "CLIENT" }), true);
  assert.equal(shouldMirrorNotificationEmail({ recipientRole: "CLIENT" }, { sendEmail: false }), false);
});

test("Blocked Recipient Suppression: never dispatches outbound emails to client@enterprise-demo.com", async () => {
  assert.equal(isBlockedRecipientEmail("client@enterprise-demo.com"), true);
  assert.equal(isBlockedRecipientEmail(" CLIENT@ENTERPRISE-DEMO.COM "), true);
  assert.equal(isBlockedRecipientEmail("realclient@company.com"), false);

  const res = await dispatchEmail({
    toEmail: "client@enterprise-demo.com",
    subject: "Should be skipped",
    bodyText: "Suppressed",
  });
  assert.equal(res, null);
});



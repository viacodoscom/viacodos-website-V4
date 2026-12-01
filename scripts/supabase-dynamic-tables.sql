-- Dynamic runtime tables created on demand by Via Codos feature stores
CREATE TABLE IF NOT EXISTS "E2eeUserKey" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountKey" TEXT NOT NULL UNIQUE,
  "role" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "displayLabel" TEXT NOT NULL,
  "keyId" TEXT NOT NULL,
  "publicKeyJson" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "EngineerAccount" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "talentId" TEXT NOT NULL UNIQUE,
  "profileCode" TEXT NOT NULL UNIQUE,
  "email" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "applicationId" TEXT,
  "cvFileUrl" TEXT,
  "cvOriginalName" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "EngineerTask" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "talentId" TEXT NOT NULL,
  "pipelineRequestId" TEXT,
  "clientId" TEXT,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
  "status" TEXT NOT NULL DEFAULT 'TODO',
  "dueDate" TEXT,
  "progressNotes" TEXT,
  "assignedBy" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "ClientEngineerMessage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "pipelineRequestId" TEXT NOT NULL,
  "talentId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "senderRole" TEXT NOT NULL,
  "senderName" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "InterviewMetadata" (
  "interviewId" TEXT NOT NULL PRIMARY KEY,
  "token" TEXT NOT NULL UNIQUE,
  "interviewMode" TEXT NOT NULL DEFAULT 'AI',
  "meetingCode" TEXT,
  "targetDriveFolderId" TEXT,
  "driveFileId" TEXT,
  "driveFileUrl" TEXT,
  "driveFileName" TEXT,
  "driveUploadStatus" TEXT NOT NULL DEFAULT 'NOT_STARTED',
  "driveUploadError" TEXT,
  "recordedAt" TEXT,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "GoogleDriveConfig" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "folderId" TEXT,
  "folderUrl" TEXT,
  "authMode" TEXT NOT NULL DEFAULT 'ENV_ONLY',
  "credentialsEncrypted" TEXT,
  "updatedBy" TEXT,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "ManagementThreadMessage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "channelType" TEXT NOT NULL DEFAULT 'CLIENT_MANAGER',
  "roomCode" TEXT,
  "clientId" TEXT NOT NULL,
  "talentId" TEXT,
  "senderRole" TEXT NOT NULL,
  "senderName" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "ManagementPortalRoom" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomCode" TEXT NOT NULL UNIQUE,
  "title" TEXT NOT NULL,
  "targetRole" TEXT NOT NULL DEFAULT 'CLIENT',
  "clientId" TEXT NOT NULL,
  "allowedClientIdsJson" TEXT,
  "talentId" TEXT,
  "pipelineRequestId" TEXT,
  "profileCode" TEXT,
  "scheduledSlot" TEXT NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "externalMeetingUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
  "createdBy" TEXT NOT NULL,
  "createdAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "LiveMeetingPresence" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomCode" TEXT NOT NULL,
  "sessionKey" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isVideoActive" INTEGER NOT NULL DEFAULT 0,
  "isScreenSharing" INTEGER NOT NULL DEFAULT 0,
  "frameDataUrl" TEXT,
  "screenDataUrl" TEXT,
  "e2eePublicKeyJson" TEXT,
  "e2eeKeyId" TEXT,
  "lastSeen" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "PortalNotification" (
  "id" TEXT PRIMARY KEY,
  "recipientRole" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "linkUrl" TEXT,
  "isRead" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_PortalNotification_recipient"
ON "PortalNotification" ("recipientRole", "recipientId", "createdAt");

CREATE TABLE IF NOT EXISTS "PasswordResetOtp" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "role" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "otpSalt" TEXT NOT NULL,
  "otpHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TEXT NOT NULL,
  "resetTokenHash" TEXT,
  "verifiedAt" TEXT,
  "usedAt" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "PaymentTransaction" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "orderRef" TEXT NOT NULL UNIQUE,
  "clientId" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "itemLabel" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "amountUsd" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "externalRef" TEXT,
  "payslipPath" TEXT,
  "bankSlipPath" TEXT,
  "bankSlipName" TEXT,
  "bankSlipUploadedAt" TEXT,
  "bankSlipExpiresAt" TEXT,
  "createdAt" TEXT NOT NULL,
  "paidAt" TEXT,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "MonthlyBillingPlan" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "pipelineRequestId" TEXT NOT NULL UNIQUE,
  "clientId" TEXT NOT NULL,
  "talentId" TEXT NOT NULL,
  "profileCode" TEXT NOT NULL,
  "roleTitle" TEXT NOT NULL,
  "fullMonthlyRateUsd" INTEGER NOT NULL,
  "initialDepositUsd" INTEGER NOT NULL,
  "firstMonthBalanceUsd" INTEGER NOT NULL,
  "currentCycleNumber" INTEGER NOT NULL DEFAULT 0,
  "nextDueDate" TEXT NOT NULL,
  "recurringDayOfMonth" INTEGER NOT NULL DEFAULT 28,
  "reminderSentAt" TEXT,
  "reminderMessage" TEXT,
  "lastPaidAt" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "planType" TEXT NOT NULL DEFAULT 'MONTHLY',
  "totalDurationCycles" INTEGER NOT NULL DEFAULT 1,
  "isPriceConfigured" INTEGER NOT NULL DEFAULT 0,
  "paymentGateLocked" INTEGER NOT NULL DEFAULT 0,
  "priceConfiguredAt" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "BillingInvoice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "invoiceNo" TEXT NOT NULL UNIQUE,
  "planId" TEXT NOT NULL,
  "pipelineRequestId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "profileCode" TEXT NOT NULL,
  "cycleNumber" INTEGER NOT NULL,
  "cycleLabel" TEXT NOT NULL,
  "sowReference" TEXT NOT NULL,
  "invoiceDate" TEXT NOT NULL,
  "dueDate" TEXT NOT NULL,
  "periodLabel" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "engineerLabel" TEXT NOT NULL,
  "amountUsd" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "paidOrderRef" TEXT,
  "pdfPath" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "ProjectTaskUnit" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "clientId" TEXT NOT NULL,
  "projectName" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "unitPriceUsd" INTEGER NOT NULL DEFAULT 250,
  "taskUnitsCount" INTEGER NOT NULL DEFAULT 1,
  "totalAmountUsd" INTEGER NOT NULL DEFAULT 250,
  "status" TEXT NOT NULL DEFAULT 'SCOPED',
  "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
  "paymentRef" TEXT,
  "paidAt" TEXT,
  "createdAt" TEXT NOT NULL,
  "updatedAt" TEXT NOT NULL
);


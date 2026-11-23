import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import express from "express";
import cors from "cors";
import { securityMiddleware } from "./middleware/security";
import { registerSyncedApiRoutes } from "./generated-routes";
import { getSafeImageContentType, resolveUploadStorageDir } from "./next-lib/security";
import { readFileBytes } from "./next-lib/storage";

const app = express();
const PORT = Number(process.env.PORT || "4000");

app.set("trust proxy", 1);
app.use(securityMiddleware);

const allowedOrigins = (
  process.env.CORS_ORIGIN ||
  process.env.PUBLIC_APP_URL ||
  "http://localhost:3000"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS origin blocked: ${origin}`));
      }
    },
    credentials: true,
  })
);

// Preserve raw request bytes for Next Web Request bridge (JSON, multipart/form-data, PayHere form webhooks)
app.use(
  "/api",
  express.raw({
    type: () => true,
    limit: "100mb",
  })
);

// Legacy static upload alias alongside /api/media/:filename
app.get("/uploads/:filename", async (req, res) => {
  const safeName = path.basename(String(req.params.filename || ""));
  const contentType = getSafeImageContentType(safeName);
  if (!contentType || safeName !== req.params.filename) {
    res.status(400).json({ error: "Invalid media file." });
    return;
  }
  try {
    let buf: Buffer;
    try {
      buf = await readFileBytes("uploads", safeName);
    } catch {
      const absPath = path.join(resolveUploadStorageDir("uploads"), safeName);
      buf = await fs.readFile(absPath);
    }
    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.send(buf);
  } catch {
    res.status(404).json({ error: "Media file not found." });
  }
});

// Mount all 57 synced platform API routes under /api/*
const apiRouter = express.Router();
registerSyncedApiRoutes(apiRouter);
app.use(apiRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Unhandled backend error:", err);
  if (!res.headersSent) {
    res.status(500).json({ error: "Internal server error." });
  }
});

app.listen(PORT, () => {
  console.log(`Via Codos Backend API (Azure SQL) listening on http://localhost:${PORT}`);
});

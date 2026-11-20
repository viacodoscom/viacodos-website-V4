#!/usr/bin/env node
import assert from "node:assert/strict";

const BASE_URL = (process.env.CI_BASE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");

async function request(path) {
  const res = await fetch(`${BASE_URL}${path}`, { redirect: "manual" });
  return res;
}

async function run() {
  // 1. Verify /api/health returns 200 and connected database
  const healthRes = await request("/api/health");
  assert.equal(healthRes.status, 200, `Expected /api/health 200, got ${healthRes.status}`);
  const healthBody = await healthRes.json();
  assert.equal(healthBody.status, "ok");

  // 2. Verify essential HTTP security headers on homepage
  const homeRes = await request("/");
  assert.equal(homeRes.status, 200, `Expected / 200, got ${homeRes.status}`);
  assert.equal(homeRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(homeRes.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.ok(homeRes.headers.get("referrer-policy"), "Missing Referrer-Policy header");
  assert.ok(homeRes.headers.get("permissions-policy"), "Missing Permissions-Policy header");

  // 3. Verify unauthenticated callers are blocked (401/307) on privileged APIs & portals
  const protectedEndpoints = [
    "/api/admin/talent",
    "/api/admin/pipeline",
    "/api/admin/legal",
    "/api/management",
    "/api/portal/requests",
    "/api/portal/management",
    "/api/portal/payments",
    "/api/engineer/workspace",
    "/api/engineer/management",
  ];

  for (const endpoint of protectedEndpoints) {
    const res = await request(endpoint);
    assert.ok(
      res.status === 401 || res.status === 403,
      `Security breach: ${endpoint} returned ${res.status} without auth`
    );
  }

  // 4. Verify path-traversal attempts on media/cv endpoints never leak files
  const traversalRes = await request("/api/media/..%2F..%2Fpackage.json");
  assert.ok(
    traversalRes.status === 400 || traversalRes.status === 403 || traversalRes.status === 404,
    `Unexpected status on media traversal check: ${traversalRes.status}`
  );

  console.log("Live CI Security Smoke Checks PASSED.");
}

run().catch((err) => {
  console.error("Live CI Security Smoke Checks FAILED:", err);
  process.exit(1);
});


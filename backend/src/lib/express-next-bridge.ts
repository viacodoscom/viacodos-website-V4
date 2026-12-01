import type { Request as ExpressRequest, Response as ExpressResponse } from "express";
import { NextRequest } from "../shims/next-server";
import { runWithNextRequestContext } from "../shims/next-headers";

export type NextRouteHandler = (
  req: NextRequest,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: { params: Promise<any> }
) => Promise<Response> | Response;

export function expressToNextHandler(handler: NextRouteHandler) {
  return async (req: ExpressRequest, res: ExpressResponse): Promise<void> => {
    try {
      const protoHeader = (req.headers["x-forwarded-proto"] as string) || req.protocol || "https";
      const proto = protoHeader.split(",")[0].trim() || "https";
      const rawHost =
        (req.headers["x-forwarded-host"] as string) || req.get("host") || "localhost:4000";
      const host = rawHost.split(",")[0].trim() || "localhost:4000";
      const fullUrl = `${proto}://${host}${req.originalUrl}`;

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v === undefined) continue;
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else {
          headers.set(k, v);
        }
      }

      const method = req.method.toUpperCase();
      let body: Uint8Array | undefined;
      if (method !== "GET" && method !== "HEAD" && req.body !== undefined) {
        if (Buffer.isBuffer(req.body)) {
          body = new Uint8Array(req.body);
        } else if (typeof req.body === "string") {
          body = new TextEncoder().encode(req.body);
        } else {
          body = new TextEncoder().encode(JSON.stringify(req.body));
        }
      }

      const nextReq = new NextRequest(fullUrl, {
        method,
        headers,
        body: body && body.byteLength > 0 ? body : undefined,
      } as RequestInit);

      const paramsObj: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.params || {})) {
        paramsObj[k] = Array.isArray(v) ? String(v[0] ?? "") : String(v ?? "");
      }

      const webRes = await runWithNextRequestContext(
        {
          cookieHeader: req.headers.cookie || "",
          headers,
        },
        () => Promise.resolve(handler(nextReq, { params: Promise.resolve(paramsObj) }))
      );

      res.status(webRes.status);

      const getSetCookie = (webRes.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
      const setCookies = typeof getSetCookie === "function" ? getSetCookie.call(webRes.headers) : [];
      if (setCookies.length > 0) {
        res.setHeader("Set-Cookie", setCookies);
      }

      webRes.headers.forEach((value, key) => {
        if (key.toLowerCase() === "set-cookie") return;
        res.setHeader(key, value);
      });

      const arrBuf = await webRes.arrayBuffer();
      res.send(Buffer.from(arrBuf));
    } catch (err) {
      console.error("Express Next-bridge error:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Internal server error." });
      }
    }
  };
}

export interface CookieSerializeOptions {
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none" | boolean;
  path?: string;
  maxAge?: number;
  expires?: Date;
  domain?: string;
}

function parseCookieMap(cookieHeader: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!cookieHeader) return map;
  for (const seg of cookieHeader.split(";")) {
    const idx = seg.indexOf("=");
    if (idx <= 0) continue;
    const k = seg.slice(0, idx).trim();
    const v = seg.slice(idx + 1).trim();
    try {
      map.set(k, decodeURIComponent(v));
    } catch {
      map.set(k, v);
    }
  }
  return map;
}

function serializeSetCookie(name: string, value: string, opts: CookieSerializeOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  parts.push(`Path=${opts.path || "/"}`);
  if (typeof opts.maxAge === "number") parts.push(`Max-Age=${Math.floor(opts.maxAge)}`);
  if (opts.expires instanceof Date) parts.push(`Expires=${opts.expires.toUTCString()}`);
  if (opts.domain) parts.push(`Domain=${opts.domain}`);
  if (opts.httpOnly) parts.push("HttpOnly");
  if (opts.secure) parts.push("Secure");
  if (opts.sameSite === true) {
    parts.push("SameSite=Strict");
  } else if (typeof opts.sameSite === "string") {
    const cap = opts.sameSite.charAt(0).toUpperCase() + opts.sameSite.slice(1).toLowerCase();
    parts.push(`SameSite=${cap}`);
  }
  return parts.join("; ");
}

export class NextRequest extends Request {
  public readonly nextUrl: URL;
  public readonly cookies: {
    get: (name: string) => { name: string; value: string } | undefined;
    getAll: () => Array<{ name: string; value: string }>;
    has: (name: string) => boolean;
  };

  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, init);
    this.nextUrl = new URL(this.url);
    const cookieMap = parseCookieMap(this.headers.get("cookie") || "");
    this.cookies = {
      get: (name: string) => {
        const val = cookieMap.get(name);
        return val !== undefined ? { name, value: val } : undefined;
      },
      getAll: () => Array.from(cookieMap.entries()).map(([name, value]) => ({ name, value })),
      has: (name: string) => cookieMap.has(name),
    };
  }
}

export class NextResponse extends Response {
  public readonly cookies: {
    set: (name: string, value: string, options?: CookieSerializeOptions) => void;
    delete: (name: string) => void;
  };

  constructor(body?: BodyInit | Buffer | null, init?: ResponseInit) {
    const normalizedBody: BodyInit | null | undefined =
      Buffer.isBuffer(body) ? new Uint8Array(body) : (body as BodyInit | null | undefined);
    super(normalizedBody, init);
    this.cookies = {
      set: (name: string, value: string, options?: CookieSerializeOptions) => {
        this.headers.append("Set-Cookie", serializeSetCookie(name, value, options));
      },
      delete: (name: string) => {
        this.headers.append(
          "Set-Cookie",
          serializeSetCookie(name, "", { path: "/", maxAge: 0, expires: new Date(0) })
        );
      },
    };
  }

  static json(data: unknown, init?: ResponseInit): NextResponse {
    const headers = new Headers(init?.headers);
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json; charset=utf-8");
    }
    return new NextResponse(JSON.stringify(data), {
      ...init,
      headers,
    });
  }

  static redirect(url: string | URL, status = 307): NextResponse {
    return new NextResponse(null, {
      status,
      headers: {
        Location: String(url),
      },
    });
  }
}


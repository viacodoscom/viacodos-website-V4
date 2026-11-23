import { AsyncLocalStorage } from "node:async_hooks";

interface NextHeaderContext {
  cookieHeader: string;
  headers: Headers;
}

const headerStorage = new AsyncLocalStorage<NextHeaderContext>();

function parseCookieHeader(header: string): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      map.set(key, decodeURIComponent(rawVal));
    } catch {
      map.set(key, rawVal);
    }
  }
  return map;
}

export function runWithNextRequestContext<T>(ctx: NextHeaderContext, fn: () => Promise<T>): Promise<T> {
  return headerStorage.run(ctx, fn);
}

export async function cookies() {
  const ctx = headerStorage.getStore();
  const parsed = parseCookieHeader(ctx?.cookieHeader || "");
  return {
    get(name: string) {
      const val = parsed.get(name);
      return val !== undefined ? { name, value: val } : undefined;
    },
    getAll() {
      return Array.from(parsed.entries()).map(([name, value]) => ({ name, value }));
    },
    has(name: string) {
      return parsed.has(name);
    },
  };
}

export async function headers(): Promise<Headers> {
  const ctx = headerStorage.getStore();
  return ctx?.headers || new Headers();
}


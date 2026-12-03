/**
 * Lightweight process-local TTL cache for read-heavy public CMS & catalog queries.
 * Reduces repeated cross-region DB round-trips while letting admin mutations bust keys immediately.
 */

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const globalForTtlCache = globalThis as unknown as {
  __vcTtlCache?: Map<string, CacheEntry<unknown>>;
  __vcTtlInflight?: Map<string, Promise<unknown>>;
};

function getCacheStore() {
  if (!globalForTtlCache.__vcTtlCache) {
    globalForTtlCache.__vcTtlCache = new Map();
  }
  return globalForTtlCache.__vcTtlCache;
}

function getInflightStore() {
  if (!globalForTtlCache.__vcTtlInflight) {
    globalForTtlCache.__vcTtlInflight = new Map();
  }
  return globalForTtlCache.__vcTtlInflight;
}

export async function getOrSetTtlCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const store = getCacheStore();
  const now = Date.now();
  const cached = store.get(key) as CacheEntry<T> | undefined;
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const inflight = getInflightStore();
  const pending = inflight.get(key) as Promise<T> | undefined;
  if (pending) {
    return pending;
  }

  const work = loader()
    .then((value) => {
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    })
    .catch((err) => {
      if (cached) {
        console.warn(`Serving stale TTL cache for "${key}" after transient load error:`, err);
        return cached.value;
      }
      throw err;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, work);
  return work;
}

export function invalidateTtlCacheByPrefix(prefix?: string): void {
  const store = getCacheStore();
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

import { Prisma, PrismaClient } from "@prisma/client";
import {
  isPostgresDatabaseUrl,
  isSqlServerDatabaseUrl,
  translatePrismaSqlForSqlServer,
  translateSqlForPostgres,
  translateSqlForSqlServer,
} from "@/lib/sql-compat";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  __vcSqliteWalReady?: boolean;
};

const READ_MODEL_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

function isTransientConnectionError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { code?: unknown; message?: unknown };
  const code = String(anyErr.code || "");
  if (["P1001", "P1002", "P1008", "P1017", "P2024"].includes(code)) return true;
  const msg = String(anyErr.message || "");
  return /Connection closed|Server has closed the connection|ECONNRESET|socket hang up|Terminating connection|Connection terminated/i.test(
    msg
  );
}

async function runWithReadRetry<T>(
  baseClient: PrismaClient,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isTransientConnectionError(err)) throw err;
    try {
      await baseClient.$disconnect();
    } catch {
      // Ignore disconnect errors on dropped sockets
    }
    await baseClient.$connect().catch(() => {});
    return await fn();
  }
}

function createConfiguredPrismaClient(): PrismaClient {
  const baseClient = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

  if (isSqlServerDatabaseUrl()) {
    return baseClient.$extends({
      query: {
        $allModels: {
          $allOperations({ operation, args, query }) {
            if (!READ_MODEL_OPS.has(operation)) return query(args);
            return runWithReadRetry(baseClient, () => query(args));
          },
        },
        $queryRaw({ args, query }) {
          return runWithReadRetry(baseClient, () =>
            query(translatePrismaSqlForSqlServer(args as unknown as Prisma.Sql) as unknown as typeof args)
          );
        },
        $executeRaw({ args, query }) {
          return query(translatePrismaSqlForSqlServer(args as unknown as Prisma.Sql) as unknown as typeof args);
        },
        $queryRawUnsafe({ args, query }) {
          const [rawSql, ...params] = args as unknown as [string, ...unknown[]];
          const translated = translateSqlForSqlServer(String(rawSql || ""));
          if (translated.action === "noop") {
            return Promise.resolve([]);
          }
          return runWithReadRetry(baseClient, () =>
            query([translated.sql, ...params] as unknown as typeof args)
          );
        },
        $executeRawUnsafe({ args, query }) {
          const [rawSql, ...params] = args as unknown as [string, ...unknown[]];
          const translated = translateSqlForSqlServer(String(rawSql || ""));
          if (translated.action === "noop") {
            return Promise.resolve(0);
          }
          return query([translated.sql, ...params] as unknown as typeof args);
        },
      },
    }) as unknown as PrismaClient;
  }

  if (isPostgresDatabaseUrl()) {
    return baseClient.$extends({
      query: {
        $allModels: {
          $allOperations({ operation, args, query }) {
            if (!READ_MODEL_OPS.has(operation)) return query(args);
            return runWithReadRetry(baseClient, () => query(args));
          },
        },
        $queryRaw({ args, query }) {
          return runWithReadRetry(baseClient, () => query(args));
        },
        $queryRawUnsafe({ args, query }) {
          const [rawSql, ...params] = args as unknown as [string, ...unknown[]];
          const translated = translateSqlForPostgres(String(rawSql || ""));
          if (translated.action === "noop") {
            return Promise.resolve([]);
          }
          return runWithReadRetry(baseClient, () =>
            query([translated.sql, ...params] as unknown as typeof args)
          );
        },
        $executeRawUnsafe({ args, query }) {
          const [rawSql, ...params] = args as unknown as [string, ...unknown[]];
          const translated = translateSqlForPostgres(String(rawSql || ""));
          if (translated.action === "noop") {
            return Promise.resolve(0);
          }
          return query([translated.sql, ...params] as unknown as typeof args);
        },
      },
    }) as unknown as PrismaClient;
  }

  return baseClient;
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createConfiguredPrismaClient();

if (!isSqlServerDatabaseUrl() && !isPostgresDatabaseUrl() && !globalForPrisma.__vcSqliteWalReady) {
  globalForPrisma.__vcSqliteWalReady = true;
  void prisma
    .$queryRawUnsafe(`PRAGMA journal_mode = WAL;`)
    .then(() => prisma.$queryRawUnsafe(`PRAGMA synchronous = NORMAL;`))
    .then(() => prisma.$queryRawUnsafe(`PRAGMA busy_timeout = 5000;`))
    .catch(() => {
      // Ignore if database doesn't support SQLite WAL pragmas
    });
}

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

import { Prisma, PrismaClient } from "@prisma/client";
import {
  isSqlServerDatabaseUrl,
  translatePrismaSqlForSqlServer,
  translateSqlForSqlServer,
} from "@/lib/sql-compat";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  __vcSqliteWalReady?: boolean;
};

function createConfiguredPrismaClient(): PrismaClient {
  const baseClient = new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

  if (!isSqlServerDatabaseUrl()) {
    return baseClient;
  }

  return baseClient.$extends({
    query: {
      $queryRaw({ args, query }) {
        return query(translatePrismaSqlForSqlServer(args as unknown as Prisma.Sql) as unknown as typeof args);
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
        return query([translated.sql, ...params] as unknown as typeof args);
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

export const prisma: PrismaClient = globalForPrisma.prisma ?? createConfiguredPrismaClient();

if (!isSqlServerDatabaseUrl() && !globalForPrisma.__vcSqliteWalReady) {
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

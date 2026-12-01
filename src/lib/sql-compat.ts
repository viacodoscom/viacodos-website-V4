import { Prisma } from "@prisma/client";

export function isSqlServerDatabaseUrl(url = process.env.DATABASE_URL): boolean {
  return String(url || "")
    .trim()
    .toLowerCase()
    .startsWith("sqlserver://");
}

export function isPostgresDatabaseUrl(url = process.env.DATABASE_URL): boolean {
  const lower = String(url || "").trim().toLowerCase();
  return lower.startsWith("postgresql://") || lower.startsWith("postgres://");
}

function replaceQuestionPlaceholders(
  sql: string,
  formatPlaceholder: (paramIndex: number) => string = (idx) => `@P${idx}`
): string {
  let out = "";
  let inSingle = false;
  let inDouble = false;
  let paramIndex = 1;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inDouble && ch === "'") {
      out += ch;
      if (inSingle && next === "'") {
        out += next;
        i += 1;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }

    if (!inSingle && ch === '"') {
      inDouble = !inDouble;
      out += ch;
      continue;
    }

    if (!inSingle && !inDouble && ch === "?") {
      out += formatPlaceholder(paramIndex);
      paramIndex += 1;
      continue;
    }

    out += ch;
  }

  return out;
}

function mapColumnTypeForSqlServer(colName: string, rawRest: string): string {
  const isBoundedCol =
    /^(id|name|role|status|channel|lastSeen|createdAt|updatedAt|expiresAt)$/i.test(colName) ||
    /(Id|Code|Key|Email|Token|Ref|No|Role|Status|At)$/i.test(colName);

  let mapped = rawRest
    .replace(/\bTEXT\b/g, isBoundedCol ? "NVARCHAR(255)" : "NVARCHAR(MAX)")
    .replace(/\bDATETIME\b/g, "NVARCHAR(64)")
    .replace(/\bINTEGER\b/g, "INT")
    .replace(/\bREAL\b/g, "FLOAT")
    .replace(/\bBOOLEAN\b/g, "BIT")
    .replace(/\bDEFAULT\s+true\b/gi, "DEFAULT 1")
    .replace(/\bDEFAULT\s+false\b/gi, "DEFAULT 0")
    .replace(/\bDEFAULT\s+CURRENT_TIMESTAMP\b/gi, "DEFAULT CONVERT(NVARCHAR(64), SYSUTCDATETIME(), 127)");

  if (/\bUNIQUE\b/i.test(mapped) && /\bNVARCHAR\(MAX\)/i.test(mapped)) {
    mapped = mapped.replace(/\bNVARCHAR\(MAX\)/gi, "NVARCHAR(255)");
  }
  return mapped;
}

function injectTopIntoSelect(sql: string, limitExpr: string): string {
  return sql.replace(/^(\s*SELECT\s+(?:DISTINCT\s+)?)/i, `$1TOP (${limitExpr}) `);
}

function rewriteLimitClause(sql: string): string {
  const match = sql.match(/\s+LIMIT\s+(\d+|@P\d+)\s*;?\s*$/i);
  if (!match) return sql;
  const limitExpr = match[1];
  const withoutLimit = sql.slice(0, match.index);
  return injectTopIntoSelect(withoutLimit, limitExpr);
}

export function translateSqlForSqlServer(
  rawSql: string
): { action: "noop" } | { action: "exec"; sql: string } {
  const trimmed = rawSql.trim();

  // PRAGMA table_info("TableName") -> INFORMATION_SCHEMA query matching { name, type: "TEXT"|... }
  const pragmaTableMatch = trimmed.match(
    /^PRAGMA\s+table_info\(\s*["']?([A-Za-z0-9_]+)["']?\s*\)\s*;?$/i
  );
  if (pragmaTableMatch) {
    const tableName = pragmaTableMatch[1];
    return {
      action: "exec",
      sql: `SELECT COLUMN_NAME AS [name], CASE WHEN DATA_TYPE IN ('nvarchar','varchar','ntext','text') THEN 'TEXT' ELSE UPPER(DATA_TYPE) END AS [type] FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = N'${tableName}'`,
    };
  }

  // Other PRAGMA statements (e.g. WAL / busy_timeout) are SQLite-only no-ops
  if (/^PRAGMA\b/i.test(trimmed)) {
    return { action: "noop" };
  }

  // DROP TABLE IF EXISTS "Table"
  const dropMatch = trimmed.match(/^DROP\s+TABLE\s+IF\s+EXISTS\s+"([^"]+)"\s*;?$/i);
  if (dropMatch) {
    const t = dropMatch[1];
    return { action: "exec", sql: `IF OBJECT_ID(N'dbo.${t}', N'U') IS NOT NULL DROP TABLE "${t}"` };
  }

  // CREATE [UNIQUE] INDEX IF NOT EXISTS "Idx" ON "Table" (...)
  const indexMatch = trimmed.match(
    /^CREATE\s+(UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\s+"([^"]+)"\s+ON\s+"([^"]+)"\s*(\([^)]+\))\s*;?$/i
  );
  if (indexMatch) {
    const uniqueKw = indexMatch[1] ? "UNIQUE " : "";
    const idxName = indexMatch[2];
    const tableName = indexMatch[3];
    const cols = indexMatch[4];
    return {
      action: "exec",
      sql: `IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'${idxName}' AND object_id = OBJECT_ID(N'dbo.${tableName}')) CREATE ${uniqueKw}INDEX "${idxName}" ON "${tableName}" ${cols}`,
    };
  }

  // ALTER TABLE "Table" ADD COLUMN "Col" TYPE ...
  const alterMatch = trimmed.match(
    /^ALTER\s+TABLE\s+"([^"]+)"\s+ADD\s+COLUMN\s+"([^"]+)"\s+(.+?)\s*;?$/i
  );
  if (alterMatch) {
    const tableName = alterMatch[1];
    const colName = alterMatch[2];
    const mappedRest = mapColumnTypeForSqlServer(colName, alterMatch[3]);
    return {
      action: "exec",
      sql: `IF COL_LENGTH(N'dbo.${tableName}', N'${colName}') IS NULL ALTER TABLE "${tableName}" ADD "${colName}" ${mappedRest}`,
    };
  }

  // CREATE TABLE IF NOT EXISTS "Table" ( ... )
  const createTableMatch = trimmed.match(
    /^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"([^"]+)"\s*\(([\s\S]*)\)\s*;?$/i
  );
  if (createTableMatch) {
    const tableName = createTableMatch[1];
    const bodyLines = createTableMatch[2]
      .split(/\r?\n/)
      .map((line) => {
        const colMatch = line.match(/^(\s*)"([^"]+)"\s+(.+)$/);
        if (!colMatch) return line;
        return `${colMatch[1]}"${colMatch[2]}" ${mapColumnTypeForSqlServer(colMatch[2], colMatch[3])}`;
      })
      .join("\n");
    return {
      action: "exec",
      sql: `IF OBJECT_ID(N'dbo.${tableName}', N'U') IS NULL CREATE TABLE "${tableName}" (${bodyLines})`,
    };
  }

  // General DML queries: convert ? placeholders -> @Pn and trailing LIMIT -> SELECT TOP (...)
  const withAtParams = replaceQuestionPlaceholders(trimmed);
  const withTop = rewriteLimitClause(withAtParams);
  return { action: "exec", sql: withTop };
}

export function translatePrismaSqlForSqlServer(sqlObj: Prisma.Sql): Prisma.Sql {
  if (!sqlObj || !Array.isArray(sqlObj.strings) || sqlObj.strings.length === 0) {
    return sqlObj;
  }
  const strings = [...sqlObj.strings];
  const lastIdx = strings.length - 1;
  const match = strings[lastIdx].match(/\s+LIMIT\s+(\d+)\s*;?\s*$/i);
  if (!match) {
    return sqlObj;
  }
  const limitNum = match[1];
  strings[lastIdx] = strings[lastIdx].slice(0, match.index);
  strings[0] = injectTopIntoSelect(strings[0], limitNum);
  return Prisma.sql(strings, ...sqlObj.values);
}

/**
 * Translates SQLite-flavored runtime DDL/DML (`PRAGMA`, `?` placeholders, `DATETIME`)
 * into PostgreSQL / Supabase compatible SQL.
 */
export function translateSqlForPostgres(
  rawSql: string
): { action: "noop" } | { action: "exec"; sql: string } {
  const trimmed = rawSql.trim();

  const pragmaTableMatch = trimmed.match(
    /^PRAGMA\s+table_info\(\s*["']?([A-Za-z0-9_]+)["']?\s*\)\s*;?$/i
  );
  if (pragmaTableMatch) {
    const tableName = pragmaTableMatch[1];
    return {
      action: "exec",
      sql: `SELECT column_name AS "name", CASE WHEN data_type IN ('text','character varying','character') THEN 'TEXT' ELSE UPPER(data_type) END AS "type" FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '${tableName}'`,
    };
  }

  if (/^PRAGMA\b/i.test(trimmed)) {
    return { action: "noop" };
  }

  // Ensure repeated ADD COLUMN migrations on Postgres use IF NOT EXISTS safely
  const alterMatch = trimmed.match(
    /^ALTER\s+TABLE\s+"([^"]+)"\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"([^"]+)"\s+(.+?)\s*;?$/i
  );
  if (alterMatch) {
    const mappedRest = alterMatch[3].replace(/\bDATETIME\b/gi, "TEXT");
    return {
      action: "exec",
      sql: `ALTER TABLE "${alterMatch[1]}" ADD COLUMN IF NOT EXISTS "${alterMatch[2]}" ${mappedRest}`,
    };
  }

  // Normalize SQLite DATETIME columns inside CREATE TABLE IF NOT EXISTS to TEXT
  if (/^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b/i.test(trimmed)) {
    return {
      action: "exec",
      sql: trimmed.replace(/\bDATETIME\b/gi, "TEXT"),
    };
  }

  // General DML queries: convert ? placeholders -> $1, $2, ...
  return {
    action: "exec",
    sql: replaceQuestionPlaceholders(trimmed, (idx) => `$${idx}`),
  };
}


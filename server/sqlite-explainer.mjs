/**
 * Read-only SQLite EXPLAIN QUERY PLAN analyzer and index DDL advisor using built-in node:sqlite.
 */
import fs from "node:fs";

function stripLeadingSqlComments(sql) {
  let s = String(sql || "").trim();
  while (true) {
    if (s.startsWith("--")) {
      const nl = s.indexOf("\n");
      s = nl === -1 ? "" : s.slice(nl + 1).trim();
    } else if (s.startsWith("/*")) {
      const end = s.indexOf("*/");
      s = end === -1 ? "" : s.slice(end + 2).trim();
    } else {
      break;
    }
  }
  return s;
}

export function validateReadOnlySelectSql(sql) {
  const cleaned = stripLeadingSqlComments(sql).replace(/;+\s*$/, "").trim();
  if (!cleaned) {
    return { ok: false, error: "empty_sql", message: "SQL query must not be empty." };
  }
  if (cleaned.includes(";")) {
    return { ok: false, error: "multi_statement_rejected", message: "Only a single read-only SELECT or WITH statement is permitted." };
  }
  if (!/^(?:SELECT|WITH)\b/i.test(cleaned)) {
    return { ok: false, error: "read_only_violation", message: "Only read-only SELECT or WITH queries are allowed in EXPLAIN mode." };
  }
  if (/\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|ATTACH|DETACH|PRAGMA|VACUUM|REPLACE)\b/i.test(cleaned)) {
    return { ok: false, error: "mutating_keyword_rejected", message: "Query contains forbidden mutating or pragma keywords." };
  }
  return { ok: true, sql: cleaned };
}

function suggestIndexForTableScan(tableName, sql, tableColumns = []) {
  const colSet = new Set(tableColumns.map((c) => c.toLowerCase()));
  const candidates = [];

  // Look for WHERE / JOIN ON / ORDER BY column comparisons
  const patterns = [
    new RegExp(`\\bWHERE\\b[\\s\\S]*?\\b(?:${tableName}\\.)?([a-zA-Z_][a-zA-Z0-9_]*)\\s*(?:=|>=|<=|>|<|\\bIN\\b|\\bBETWEEN\\b)`, "gi"),
    new RegExp(`\\bON\\b[\\s\\S]*?\\b${tableName}\\.([a-zA-Z_][a-zA-Z0-9_]*)\\s*=`, "gi"),
    new RegExp(`\\bORDER\\s+BY\\b[\\s\\S]*?\\b(?:${tableName}\\.)?([a-zA-Z_][a-zA-Z0-9_]*)`, "gi"),
  ];

  for (const rx of patterns) {
    let m;
    while ((m = rx.exec(sql)) !== null) {
      const col = m[1];
      if (!col) continue;
      if (colSet.size === 0 || colSet.has(col.toLowerCase())) {
        if (!candidates.includes(col)) candidates.push(col);
      }
    }
  }

  if (candidates.length === 0) return null;
  const colsStr = candidates.slice(0, 2).join(", ");
  const idxName = `idx_${tableName}_${candidates.slice(0, 2).join("_")}`.toLowerCase();
  return `CREATE INDEX IF NOT EXISTS ${idxName} ON ${tableName}(${colsStr});`;
}

export async function explainSqliteQuery({ dbPath, sql }) {
  if (!dbPath || !fs.existsSync(dbPath)) {
    return { ok: false, error: "db_not_found", message: `SQLite database file not found: ${dbPath}` };
  }

  const check = validateReadOnlySelectSql(sql);
  if (!check.ok) return check;

  let sqliteMod;
  try {
    sqliteMod = await import("node:sqlite");
  } catch (error) {
    return {
      ok: false,
      error: "sqlite_unavailable",
      message: `Built-in node:sqlite requires Node.js >=22.5 (current error: ${String(error?.message || error)}).`,
    };
  }

  const { DatabaseSync } = sqliteMod;
  const db = new DatabaseSync(dbPath, { readOnly: true });

  try {
    const planRows = db.prepare(`EXPLAIN QUERY PLAN ${check.sql}`).all();
    const schemaRows = db
      .prepare(`SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%'`)
      .all();

    const fullTableScans = [];
    const indexUses = [];
    let usesTempBTree = false;
    const indexSuggestions = [];

    for (const row of planRows) {
      const detail = String(row.detail || "");
      const scanMatch = /^SCAN\s+(?:TABLE\s+)?([A-Za-z0-9_"]+)/i.exec(detail);
      if (scanMatch && !/USING\s+(?:COVERING\s+)?INDEX/i.test(detail)) {
        const tbl = scanMatch[1].replace(/"/g, "");
        fullTableScans.push({ table: tbl, detail });
        let cols = [];
        try {
          cols = db.prepare(`PRAGMA table_info("${tbl.replace(/"/g, "")}")`).all().map((c) => c.name);
        } catch {
          /* ignore */
        }
        const ddl = suggestIndexForTableScan(tbl, check.sql, cols);
        if (ddl && !indexSuggestions.includes(ddl)) indexSuggestions.push(ddl);
      } else if (/SEARCH\b/i.test(detail)) {
        indexUses.push(detail);
      }
      if (/USE\s+TEMP\s+B-TREE/i.test(detail)) {
        usesTempBTree = true;
      }
    }

    return {
      ok: true,
      dbPath,
      sql: check.sql,
      plan: planRows.map((r) => ({ id: r.id, parent: r.parent, detail: r.detail })),
      fullTableScans,
      indexUses,
      usesTempBTree,
      indexSuggestions,
      schemaSummary: {
        tables: schemaRows.filter((r) => r.type === "table").map((r) => r.name),
        indexes: schemaRows.filter((r) => r.type === "index").map((r) => ({ name: r.name, table: r.tbl_name })),
      },
    };
  } finally {
    db.close();
  }
}

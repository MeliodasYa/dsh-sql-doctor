/**
 * Stateful SQL Doctor service for dsh-sql-doctor.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readJsonBody, sendJson } from "./auth.mjs";
import { explainSqliteQuery } from "./sqlite-explainer.mjs";
import { analyzeSqlFile, isEligibleSqlSource } from "./static-analyzer.mjs";

export function getDefaultStorageDir() {
  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
  const dir = path.join(dshHome, "dsh-sql-doctor");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function discoverWorkspaceFiles(rootDir, maxFiles = 250) {
  const codeFiles = [];
  const sqliteFiles = [];
  const walk = (dir, depth = 0) => {
    if (depth > 5 || (codeFiles.length >= maxFiles && sqliteFiles.length >= 25)) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "node_modules" || e.name === "dist" || e.name === "build" || e.name === "coverage") {
        continue;
      }
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        walk(full, depth + 1);
      } else {
        if (/\.(?:sqlite|sqlite3|db)$/i.test(e.name) && sqliteFiles.length < 25) {
          sqliteFiles.push(full);
        } else if (isEligibleSqlSource(full) && codeFiles.length < maxFiles) {
          codeFiles.push(full);
        }
      }
    }
  };
  walk(rootDir, 0);
  return { codeFiles, sqliteFiles };
}

export function createSqlDoctorService({ storageDir = getDefaultStorageDir(), defaultCwd = process.cwd() } = {}) {
  const reportPath = path.join(storageDir, "last-scan.json");

  function loadLastScan() {
    try {
      if (fs.existsSync(reportPath)) {
        return JSON.parse(fs.readFileSync(reportPath, "utf8"));
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  function scanWorkspace({ cwd = defaultCwd, files = [] } = {}) {
    const targetRoot = path.resolve(defaultCwd, cwd);
    const discovered = discoverWorkspaceFiles(targetRoot);
    const targetFiles = Array.isArray(files) && files.length > 0
      ? files.map((f) => path.resolve(targetRoot, f)).filter((f) => fs.existsSync(f) && isEligibleSqlSource(f))
      : discovered.codeFiles;

    const findings = [];
    for (const f of targetFiles) {
      try {
        const content = fs.readFileSync(f, "utf8");
        const rel = path.relative(targetRoot, f).replace(/\\/g, "/") || path.basename(f);
        for (const item of analyzeSqlFile(f, content)) {
          findings.push({ ...item, relativePath: rel });
        }
      } catch {
        /* ignore unreadable */
      }
    }

    const sevRank = { critical: 4, high: 3, medium: 2, low: 1 };
    findings.sort((a, b) => (sevRank[b.severity] || 0) - (sevRank[a.severity] || 0));

    const report = {
      ok: true,
      scannedAt: new Date().toISOString(),
      cwd: targetRoot,
      filesScanned: targetFiles.length,
      sqliteDatabases: discovered.sqliteFiles.map((f) => path.relative(targetRoot, f).replace(/\\/g, "/") || path.basename(f)),
      summary: {
        totalFindings: findings.length,
        criticalCount: findings.filter((f) => f.severity === "critical").length,
        nPlusOneCount: findings.filter((f) => f.rule === "loop_n_plus_1").length,
        injectionCount: findings.filter((f) => f.rule === "sql_injection_interpolation").length,
      },
      findings: findings.slice(0, 120),
    };
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
    return report;
  }

  async function runExplain({ dbPath, sql, cwd = defaultCwd } = {}) {
    const targetRoot = path.resolve(defaultCwd, cwd);
    const resolvedDb = dbPath ? path.resolve(targetRoot, dbPath) : "";
    return explainSqliteQuery({ dbPath: resolvedDb, sql });
  }

  function getState() {
    const discovered = discoverWorkspaceFiles(defaultCwd);
    return {
      ok: true,
      cwd: defaultCwd,
      sqliteDatabases: discovered.sqliteFiles.map((f) => path.relative(defaultCwd, f).replace(/\\/g, "/") || path.basename(f)),
      lastScan: loadLastScan(),
    };
  }

  async function handleHttp(req, res, { route, method }) {
    if (route === "/state" && method === "GET") {
      sendJson(res, 200, getState());
      return;
    }
    if (route === "/scan" && method === "POST") {
      const body = await readJsonBody(req);
      sendJson(res, 200, scanWorkspace(body || {}));
      return;
    }
    if (route === "/explain" && method === "POST") {
      const body = await readJsonBody(req);
      const out = await runExplain(body || {});
      sendJson(res, out.ok ? 200 : 400, out);
      return;
    }
    sendJson(res, 404, { ok: false, error: "not_found" });
  }

  return {
    scanWorkspace,
    runExplain,
    getState,
    handleHttp,
  };
}

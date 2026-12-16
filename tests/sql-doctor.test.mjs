import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ownerAdmission } from "../server/auth.mjs";
import { explainSqliteQuery } from "../server/sqlite-explainer.mjs";
import { analyzeSqlFile } from "../server/static-analyzer.mjs";

test("analyzeSqlFile detects template SQL injection, unbounded DELETE, loop N+1, and leading-wildcard LIKE", () => {
  const sampleJs = `
    async function badHandler(db, userIds, nameFilter) {
      const q1 = \`SELECT * FROM users WHERE name = '\${nameFilter}'\`;
      await db.execute("DELETE FROM audit_logs");
      await db.query("SELECT id FROM items WHERE title LIKE '%widget'");
      for (const uid of userIds) {
        await db.query("SELECT * FROM orders WHERE user_id = ? LIMIT 10", [uid]);
      }
      return q1;
    }
  `;
  const findings = analyzeSqlFile("src/repo.mjs", sampleJs);
  const rules = findings.map((f) => f.rule);

  assert.ok(rules.includes("sql_injection_interpolation"));
  assert.ok(rules.includes("unbounded_mutation"));
  assert.ok(rules.includes("non_sargable_predicate"));
  assert.ok(rules.includes("loop_n_plus_1"));
});

test("explainSqliteQuery detects full table SCAN, recommends CREATE INDEX, verifies SEARCH USING INDEX, and rejects non-SELECT", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dsh-sql-test-"));
  const dbPath = path.join(tmpDir, "app.sqlite");

  const { DatabaseSync } = await import("node:sqlite");
  const setupDb = new DatabaseSync(dbPath);
  setupDb.exec(`
    CREATE TABLE orders (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, status TEXT NOT NULL, amount REAL);
    INSERT INTO orders (user_id, status, amount) VALUES (1, 'paid', 49.5), (2, 'paid', 99.0), (1, 'refunded', 12.0);
  `);
  setupDb.close();

  // 1. Before index -> SCAN orders + CREATE INDEX suggestion
  const before = await explainSqliteQuery({
    dbPath,
    sql: "SELECT id, amount FROM orders WHERE user_id = 1",
  });
  assert.equal(before.ok, true);
  assert.equal(before.fullTableScans.length, 1);
  assert.equal(before.fullTableScans[0].table, "orders");
  assert.ok(before.indexSuggestions.some((s) => /CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders\(user_id\)/i.test(s)));

  // 2. Apply suggested index -> SEARCH orders USING INDEX
  const idxDb = new DatabaseSync(dbPath);
  idxDb.exec(before.indexSuggestions[0]);
  idxDb.close();

  const after = await explainSqliteQuery({
    dbPath,
    sql: "SELECT id, amount FROM orders WHERE user_id = 1",
  });
  assert.equal(after.ok, true);
  assert.equal(after.fullTableScans.length, 0);
  assert.ok(after.indexUses.some((d) => /USING\s+(?:COVERING\s+)?INDEX/i.test(d)));

  // 3. Reject non-SELECT / mutating queries
  const blocked = await explainSqliteQuery({
    dbPath,
    sql: "DELETE FROM orders WHERE id = 1",
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "read_only_violation");

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("ownerAdmission enforces DSH owner principal", () => {
  assert.equal(ownerAdmission(null, {}, { principal: { kind: "guest" } }).ok, false);
  assert.equal(ownerAdmission(null, {}, { principal: { kind: "owner" } }).ok, true);
});

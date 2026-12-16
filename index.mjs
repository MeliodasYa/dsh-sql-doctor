/**
 * dsh-sql-doctor — Host Entry (Cordis plugin).
 * Zero-token SQL anti-pattern, N+1 loop & injection scanner + read-only node:sqlite EXPLAIN QUERY PLAN advisor.
 */
import { ownerAdmission, sendJson } from "./server/auth.mjs";
import { createSqlDoctorService } from "./server/service.mjs";

export const name = "dsh-sql-doctor";

const API_PREFIX = "/dsh-sql-doctor/api";

export function apply(ctx) {
  const service = createSqlDoctorService({ ctx });

  ctx.inject?.(["tools"], (toolCtx) => {
    const tools = toolCtx?.tools;
    if (!tools?.register) return;

    tools.register({
      name: "sql_doctor_scan",
      description: "Scan JS/TS, Python, and SQL files for SQL string-interpolation injection, unbounded DELETE/UPDATE without WHERE, loop N+1 queries, non-SARGable predicates, and deep OFFSET pagination.",
      parameters: {
        type: "object",
        properties: {
          files: {
            type: "array",
            items: { type: "string" },
            description: "Optional explicit list of file paths to inspect.",
          },
        },
      },
      output: {
        schema: { type: "string" },
        render: (_args, value) => [{ type: "text", text: String(value) }],
      },
      async execute(args = {}) {
        return JSON.stringify(service.scanWorkspace(args), null, 2);
      },
    });

    tools.register({
      name: "sql_doctor_explain",
      description: "Execute read-only EXPLAIN QUERY PLAN on a local SQLite database using built-in node:sqlite to detect full table SCANs and synthesize CREATE INDEX DDL suggestions.",
      parameters: {
        type: "object",
        properties: {
          dbPath: {
            type: "string",
            description: "Relative or absolute path to a local .sqlite / .db file.",
          },
          sql: {
            type: "string",
            description: "Single read-only SELECT or WITH SQL statement to profile.",
          },
        },
        required: ["dbPath", "sql"],
      },
      output: {
        schema: { type: "string" },
        render: (_args, value) => [{ type: "text", text: String(value) }],
      },
      async execute(args = {}) {
        return JSON.stringify(await service.runExplain(args), null, 2);
      },
    });
  });

  ctx.inject?.(["connection", "webServer"], (webCtx) => {
    const registerFn = () =>
      webCtx.webServer.register({
        kind: "prefix",
        path: API_PREFIX,
        auth: "required",
        handler: async (req, res, peer) => {
          const admission = ownerAdmission(webCtx.connection, req, peer);
          if (!admission.ok) {
            sendJson(res, admission.status, { ok: false, error: "unauthorized" });
            return;
          }
          let url;
          try {
            url = new URL(req.url || "/", "http://localhost");
          } catch {
            sendJson(res, 400, { ok: false, error: "invalid-url" });
            return;
          }
          const route = url.pathname.slice(API_PREFIX.length) || "/";
          try {
            await service.handleHttp(req, res, { route, url, method: req.method || "GET" });
          } catch (error) {
            ctx.logger?.warn?.(`[dsh-sql-doctor] API error: ${String(error?.message || error)}`);
            sendJson(res, 500, { ok: false, error: "internal", message: String(error?.message || error) });
          }
        },
      });
    if (typeof webCtx.effect === "function") {
      webCtx.effect(registerFn, "dsh-sql-doctor: API routes");
    } else {
      registerFn();
    }
  });
}

export default { name, apply };

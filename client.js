/**
 * dsh-sql-doctor — Browser UI (Apple HIG SQL Anti-Pattern & EXPLAIN Advisor, zero external deps).
 */
window.__ModuleLoader__.load({
  id: "dsh-sql-doctor",
  factory: (require) => {
    const React = require("react");
    const { useState, useEffect, useCallback } = React;
    const h = React.createElement;

    const PANEL_ID = "dsh-sql-doctor-panel";
    const SIDE_ID = "dsh-sql-doctor-side";
    const API_BASE = "/dsh-sql-doctor/api";
    const STYLE_ID = "dsh-sql-doctor-style";

    const I18N = {
      en: {
        title: "SQL Doctor",
        subtitle: "Zero-Token SQL Anti-Pattern, Loop N+1 & Read-Only EXPLAIN Index Advisor",
        audit: "Static Audit",
        explain: "Live EXPLAIN Plan",
        advisor: "Index Advisor",
        findings: "SQL Findings",
        critical: "Critical (Inj / No-WHERE)",
        nPlusOne: "Loop N+1 Queries",
        dbs: "SQLite DBs Found",
        scanBtn: "Scan Workspace SQL",
        scanning: "Scanning...",
        explainBtn: "Run EXPLAIN QUERY PLAN",
        dbPlaceholder: "Path to .sqlite / .db file",
        sqlPlaceholder: "SELECT * FROM orders WHERE user_id = 42 ORDER BY created_at DESC",
        noScan: "Click Scan Workspace SQL to check for SQL injection interpolation, missing WHERE clauses, N+1 loops, and non-SARGable predicates.",
        allClean: "Zero SQL anti-patterns detected across scanned workspace files.",
        noSuggest: "Run EXPLAIN QUERY PLAN on a SQLite query above to inspect table SCANs and generated CREATE INDEX DDL.",
      },
      zh: {
        title: "SQL Doctor 数据库体检",
        subtitle: "零 Token SQL 注入与 N+1 循环扫描 · 基于内置 node:sqlite 的只读执行计划诊断",
        audit: "反模式体检",
        explain: "执行计划透视",
        advisor: "索引建议",
        findings: "SQL 隐患数",
        critical: "高危注入 / 无 WHERE",
        nPlusOne: "循环 N+1 查询",
        dbs: "发现 SQLite 库",
        scanBtn: "扫描工作区 SQL",
        scanning: "正在扫描...",
        explainBtn: "运行 EXPLAIN QUERY PLAN",
        dbPlaceholder: "输入 .sqlite / .db 数据库路径",
        sqlPlaceholder: "SELECT * FROM orders WHERE user_id = 42 ORDER BY created_at DESC",
        noScan: "点击「扫描工作区 SQL」，自动检出字符串拼接注入、无 WHERE 删改、循环 N+1 查询与索引失效写法。",
        allClean: "工作区代码未检出高危 SQL 反模式。",
        noSuggest: "在「执行计划透视」输入本地 SQLite 查询后，若命中全表 SCAN 将在此自动生成 CREATE INDEX 语句。",
      },
    };

    const CSS = `
.sd-root {
  --sd-bg: #f5f5f7; --sd-surface: #ffffff; --sd-glass: rgba(255,255,255,0.78);
  --sd-fill: rgba(118,118,128,0.12); --sd-border: rgba(60,60,67,0.12);
  --sd-text: #1d1d1f; --sd-text-2: rgba(29,29,31,0.68); --sd-text-3: rgba(29,29,31,0.45);
  --sd-blue: #0071e3; --sd-blue-tint: rgba(0,113,227,0.12);
  --sd-green: #248a3d; --sd-green-tint: rgba(52,199,89,0.14);
  --sd-orange: #c96a00; --sd-orange-tint: rgba(255,149,0,0.15);
  --sd-red: #d70015; --sd-red-tint: rgba(255,59,48,0.14);
  --sd-font: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "PingFang SC", sans-serif;
  --sd-mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
  font-family: var(--sd-font); color: var(--sd-text); background: var(--sd-bg);
  height: 100%; display: flex; flex-direction: column; overflow: hidden;
  -webkit-font-smoothing: antialiased;
}
html.dark .sd-root, [data-theme="dark"] .sd-root, [data-color-mode="dark"] .sd-root {
  --sd-bg: #000000; --sd-surface: #1c1c1e; --sd-glass: rgba(28,28,30,0.78);
  --sd-fill: rgba(118,118,128,0.24); --sd-border: rgba(255,255,255,0.12);
  --sd-text: #f5f5f7; --sd-text-2: rgba(245,245,247,0.70); --sd-text-3: rgba(245,245,247,0.45);
  --sd-blue: #0a84ff; --sd-blue-tint: rgba(10,132,255,0.18);
  --sd-green: #30d158; --sd-green-tint: rgba(48,209,88,0.18);
  --sd-orange: #ff9f0a; --sd-orange-tint: rgba(255,159,10,0.18);
  --sd-red: #ff453a; --sd-red-tint: rgba(255,69,58,0.18);
}
@media (prefers-color-scheme: dark) {
  .sd-root {
    --sd-bg: #000000; --sd-surface: #1c1c1e; --sd-glass: rgba(28,28,30,0.78);
    --sd-fill: rgba(118,118,128,0.24); --sd-border: rgba(255,255,255,0.12);
    --sd-text: #f5f5f7; --sd-text-2: rgba(245,245,247,0.70); --sd-text-3: rgba(245,245,247,0.45);
    --sd-blue: #0a84ff; --sd-blue-tint: rgba(10,132,255,0.18);
    --sd-green: #30d158; --sd-green-tint: rgba(48,209,88,0.18);
    --sd-orange: #ff9f0a; --sd-orange-tint: rgba(255,159,10,0.18);
    --sd-red: #ff453a; --sd-red-tint: rgba(255,69,58,0.18);
  }
}
.sd-num { font-variant-numeric: tabular-nums; }
.sd-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px;
  background: var(--sd-glass); backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-bottom: 1px solid var(--sd-border); flex-wrap: wrap;
}
.sd-seg { display: inline-flex; padding: 2px; gap: 2px; background: var(--sd-fill); border-radius: 10px; }
.sd-seg button { border: 0; background: transparent; color: var(--sd-text-2); font-size: 12px; font-weight: 500; padding: 4px 10px; border-radius: 8px; cursor: pointer; }
.sd-seg button[aria-selected="true"] { background: var(--sd-surface); color: var(--sd-text); box-shadow: 0 1px 3px rgba(0,0,0,0.12); }
.sd-btn { border: 0; border-radius: 9999px; font-size: 12px; font-weight: 500; padding: 6px 13px; cursor: pointer; background: var(--sd-fill); color: var(--sd-text); }
.sd-btn-primary { background: var(--sd-blue); color: #fff; }
.sd-body { flex: 1; overflow-y: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
.sd-bento { display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr)); gap: 10px; }
.sd-card { background: var(--sd-surface); border: 1px solid var(--sd-border); border-radius: 14px; padding: 13px 15px; }
.sd-kpi-label { font-size: 11px; color: var(--sd-text-2); font-weight: 500; }
.sd-kpi-val { font-size: 21px; font-weight: 600; letter-spacing: -0.025em; margin-top: 3px; }
.sd-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 9999px; font-size: 11px; font-weight: 600; border: 1px solid var(--sd-border); background: var(--sd-fill); cursor: pointer; }
.sd-badge { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 9999px; font-size: 11px; font-weight: 600; }
.sd-input { background: var(--sd-fill); border: 1px solid transparent; border-radius: 10px; padding: 7px 11px; font-size: 13px; color: var(--sd-text); outline: none; width: 100%; box-sizing: border-box; }
`;

    function ensureStyle() {
      if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
      const el = document.createElement("style");
      el.id = STYLE_ID;
      el.textContent = CSS;
      document.head.appendChild(el);
    }

    function DbIcon({ size = 18 }) {
      return h("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" },
        h("ellipse", { cx: 12, cy: 6, rx: 7, ry: 3 }),
        h("path", { d: "M5 6v12c0 1.66 3.13 3 7 3s7-1.34 7-3V6" }),
        h("path", { d: "M5 12c0 1.66 3.13 3 7 3s7-1.34 7-3" })
      );
    }

    function sevStyle(sev) {
      if (sev === "critical") return { background: "var(--sd-red-tint)", color: "var(--sd-red)" };
      if (sev === "high" || sev === "medium") return { background: "var(--sd-orange-tint)", color: "var(--sd-orange)" };
      return { background: "var(--sd-blue-tint)", color: "var(--sd-blue)" };
    }

    async function apiFetch(route, opts = {}) {
      const res = await fetch(`${API_BASE}${route}`, {
        headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
        ...opts,
      });
      return res.json();
    }

    class ErrorBoundary extends React.Component {
      constructor(props) { super(props); this.state = { error: null }; }
      static getDerivedStateFromError(error) { return { error }; }
      render() {
        if (this.state.error) return h("div", { className: "sd-root", style: { padding: 16 } }, String(this.state.error.message || this.state.error));
        return this.props.children;
      }
    }

    function SqlDoctorPanel({ defaultLang = "zh", compact = false }) {
      const [lang, setLang] = useState(defaultLang);
      const t = I18N[lang] || I18N.en;
      const [tab, setTab] = useState("audit");
      const [state, setState] = useState(null);
      const [scan, setScan] = useState(null);
      const [dbPath, setDbPath] = useState("");
      const [sqlText, setSqlText] = useState("");
      const [explainRes, setExplainRes] = useState(null);
      const [busy, setBusy] = useState(false);

      useEffect(() => { ensureStyle(); }, []);

      const refresh = useCallback(async () => {
        try {
          const res = await apiFetch("/state");
          if (res?.ok) {
            setState(res);
            if (res.lastScan) setScan(res.lastScan);
            if (!dbPath && res.sqliteDatabases?.length) setDbPath(res.sqliteDatabases[0]);
          }
        } catch { /* ignore */ }
      }, [dbPath]);

      useEffect(() => { refresh(); }, [refresh]);

      const runScan = async () => {
        setBusy(true);
        try {
          const res = await apiFetch("/scan", { method: "POST", body: JSON.stringify({}) });
          if (res?.ok) setScan(res);
        } finally {
          setBusy(false);
        }
      };

      const runExplain = async () => {
        if (!dbPath.trim() || !sqlText.trim()) return;
        setBusy(true);
        try {
          const res = await apiFetch("/explain", { method: "POST", body: JSON.stringify({ dbPath: dbPath.trim(), sql: sqlText.trim() }) });
          setExplainRes(res);
        } finally {
          setBusy(false);
        }
      };

      const sum = scan?.summary || null;
      const dbs = scan?.sqliteDatabases || state?.sqliteDatabases || [];

      return h("div", { className: "sd-root" },
        h("div", { className: "sd-bar" },
          h("div", { style: { display: "flex", alignItems: "center", gap: 10 } },
            h("div", { style: { width: 32, height: 32, borderRadius: 9, background: "var(--sd-green-tint)", color: "var(--sd-green)", display: "inline-flex", alignItems: "center", justifyContent: "center" } }, h(DbIcon, { size: 17 })),
            h("div", null,
              h("div", { style: { fontSize: 15, fontWeight: 600, letterSpacing: "-0.02em" } }, t.title),
              !compact && h("div", { style: { fontSize: 11, color: "var(--sd-text-2)" } }, t.subtitle)
            )
          ),
          h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
            h("div", { className: "sd-seg", role: "tablist" },
              ["audit", "explain", "advisor"].map((k) =>
                h("button", { key: k, "aria-selected": String(tab === k), onClick: () => setTab(k) }, t[k])
              )
            ),
            h("button", { className: "sd-btn", onClick: () => setLang(lang === "zh" ? "en" : "zh") }, lang === "zh" ? "EN" : "中文")
          )
        ),
        h("div", { className: "sd-body" },
          h("div", { className: "sd-bento" },
            h("div", { className: "sd-card" },
              h("div", { className: "sd-kpi-label" }, t.findings),
              h("div", { className: "sd-kpi-val sd-num", style: { color: sum?.totalFindings ? "var(--sd-orange)" : "var(--sd-green)" } }, sum ? String(sum.totalFindings) : "—")
            ),
            h("div", { className: "sd-card" },
              h("div", { className: "sd-kpi-label" }, t.critical),
              h("div", { className: "sd-kpi-val sd-num", style: { color: sum?.criticalCount ? "var(--sd-red)" : "var(--sd-text)" } }, sum ? String(sum.criticalCount) : "—")
            ),
            h("div", { className: "sd-card" },
              h("div", { className: "sd-kpi-label" }, t.nPlusOne),
              h("div", { className: "sd-kpi-val sd-num" }, sum ? String(sum.nPlusOneCount) : "—")
            ),
            h("div", { className: "sd-card" },
              h("div", { className: "sd-kpi-label" }, t.dbs),
              h("div", { className: "sd-kpi-val sd-num", style: { color: "var(--sd-blue)" } }, String(dbs.length))
            )
          ),

          tab === "audit" && h(React.Fragment, null,
            h("div", null,
              h("button", { className: "sd-btn sd-btn-primary", disabled: busy, onClick: runScan }, busy ? t.scanning : t.scanBtn)
            ),
            !scan
              ? h("div", { className: "sd-card", style: { fontSize: 12.5, color: "var(--sd-text-2)" } }, t.noScan)
              : scan.findings.length === 0
                ? h("div", { className: "sd-card", style: { fontSize: 12.5, color: "var(--sd-green)" } }, t.allClean)
                : scan.findings.map((f, idx) =>
                    h("div", { key: idx, className: "sd-card" },
                      h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 } },
                        h("span", { style: { fontFamily: "var(--sd-mono)", fontSize: 12, fontWeight: 600 } }, `${f.relativePath}:${f.line}`),
                        h("span", { className: "sd-badge", style: sevStyle(f.severity) }, `${f.severity.toUpperCase()} · ${f.rule}`)
                      ),
                      h("div", { style: { fontFamily: "var(--sd-mono)", fontSize: 11.5, background: "var(--sd-fill)", padding: "7px 10px", borderRadius: 9, marginTop: 7, overflowX: "auto" } }, f.excerpt),
                      h("div", { style: { fontSize: 12, color: "var(--sd-text-2)", marginTop: 6 } }, f.suggestion)
                    )
                  )
          ),

          tab === "explain" && h("div", { className: "sd-card", style: { display: "flex", flexDirection: "column", gap: 10 } },
            h("input", { className: "sd-input", style: { fontFamily: "var(--sd-mono)" }, value: dbPath, onChange: (e) => setDbPath(e.target.value), placeholder: t.dbPlaceholder }),
            h("textarea", { className: "sd-input", rows: 3, style: { fontFamily: "var(--sd-mono)" }, value: sqlText, onChange: (e) => setSqlText(e.target.value), placeholder: t.sqlPlaceholder }),
            h("div", null,
              h("button", { className: "sd-btn sd-btn-primary", disabled: busy, onClick: runExplain }, t.explainBtn)
            ),
            explainRes && !explainRes.ok && h("div", { style: { color: "var(--sd-red)", fontSize: 12.5 } }, explainRes.message || explainRes.error),
            explainRes?.ok && h("div", { style: { borderTop: "1px solid var(--sd-border)", paddingTop: 8 } },
              (explainRes.plan || []).map((p, idx) =>
                h("div", { key: idx, style: { fontFamily: "var(--sd-mono)", fontSize: 12, padding: "4px 0", color: /^SCAN\b/i.test(p.detail) ? "var(--sd-red)" : "var(--sd-green)" } }, p.detail)
              )
            )
          ),

          tab === "advisor" && (
            !(explainRes?.indexSuggestions?.length)
              ? h("div", { className: "sd-card", style: { fontSize: 12.5, color: "var(--sd-text-2)" } }, t.noSuggest)
              : h("div", { className: "sd-card" },
                  explainRes.indexSuggestions.map((ddl, i) =>
                    h("pre", { key: i, style: { fontFamily: "var(--sd-mono)", fontSize: 12, background: "var(--sd-fill)", padding: "8px 10px", borderRadius: 9, margin: "6px 0" } }, ddl)
                  )
                )
          )
        )
      );
    }

    function HeaderPill({ onClick }) {
      const [sum, setSum] = useState(null);
      useEffect(() => {
        ensureStyle();
        let active = true;
        const load = async () => {
          try {
            const res = await apiFetch("/state");
            if (active && res?.ok) setSum(res.lastScan?.summary || null);
          } catch { /* ignore */ }
        };
        load();
        const timer = setInterval(load, 15000);
        return () => { active = false; clearInterval(timer); };
      }, []);
      const total = sum?.totalFindings ?? 0;
      const dot = !sum ? "#8e8e93" : sum.criticalCount > 0 ? "#ff3b30" : total > 0 ? "#ff9500" : "#34c759";
      return h("button", { className: "sd-pill sd-num", onClick, title: "Open SQL Doctor" },
        h("span", { style: { width: 7, height: 7, borderRadius: "50%", background: dot, display: "inline-block" } }),
        h("span", null, sum ? `SQL · ${total} issues` : "SQL · Ready")
      );
    }

    function apply(ctx) {
      const lang = String(ctx?.locale?.current || (typeof navigator !== "undefined" ? navigator.language : "zh")).toLowerCase().startsWith("zh") ? "zh" : "en";
      const wrap = (compact) => () => h(ErrorBoundary, null, h(SqlDoctorPanel, { defaultLang: lang, compact }));

      try {
        ctx.slots?.inject?.("main", function* () {
          yield ctx.slots.register({ name: "main", key: PANEL_ID }, wrap(false));
        });
        ctx.slots?.inject?.("sidebar.panellist", () =>
          ctx.slots.register({ name: "sidebar.panellist", id: PANEL_ID, order: 51, label: () => "SQL Doctor" }, () => h(DbIcon, { size: 18 }))
        );
      } catch { /* ignore */ }

      try {
        ctx.effect?.(() =>
          ctx.sidebarRightTabs?.register?.({
            id: SIDE_ID,
            kind: SIDE_ID,
            priority: "extension",
            title: () => "SQL Doctor",
            guide: [{ id: "sqldoctor", order: 41, title: () => "SQL Doctor", description: () => "SQL Anti-Pattern & EXPLAIN Index Advisor" }],
          }), "dsh-sql-doctor: side tab"
        );
        ctx.slots?.inject?.("sidebar.right.pane.tab", () =>
          ctx.slots.register({ name: "sidebar.right.pane.tab", key: SIDE_ID }, wrap(true))
        );
        ctx.slots?.inject?.("conversation.session.header.utilities", () =>
          ctx.slots.register({ name: "conversation.session.header.utilities", id: "dsh-sql-doctor-hdr", order: 23 }, () =>
            h(HeaderPill, { onClick: () => ctx.sidebarRight?.open?.({ kind: SIDE_ID }) || ctx.layout?.openPanel?.(PANEL_ID) })
          )
        );
      } catch { /* ignore */ }
    }

    return { apply, inject: ["slots", "locale", "sidebarRightTabs", "sidebarRight", "layout"] };
  },
});

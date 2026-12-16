# dsh-sql-doctor

<p align="center">
  <img src="./assets/icon-180.png" width="96" height="96" alt="dsh-sql-doctor icon" />
</p>

<h3 align="center">Zero-Token SQL Anti-Pattern, Loop N+1 &amp; Injection Scanner with Read-Only <code>node:sqlite</code> EXPLAIN Index Advisor for DeepSeek Harness</h3>

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/DSH-Plugin-34C759.svg" alt="DSH Plugin" />
  <img src="https://img.shields.io/badge/dependencies-0-34C759.svg" alt="Zero Dependencies" />
  <img src="https://img.shields.io/badge/sqlite-Read_Only_EXPLAIN-0071E3.svg" alt="Read-Only EXPLAIN" />
</p>

<p align="center">
  <img src="./assets/preview.svg" alt="dsh-sql-doctor preview" width="100%" />
</p>

---

## English

AI coding agents often introduce subtle database pitfalls: template-interpolated SQL strings, `DELETE`/`UPDATE` missing a `WHERE` clause, `await db.query(...)` inside a `for` loop (`N+1`), non-SARGable `WHERE LOWER(col)` predicates, and unindexed full table scans.

**`dsh-sql-doctor`** diagnoses SQL quality locally with **zero LLM tokens**:

- **6 Deterministic SQL Anti-Pattern Detectors**: Scans `.sql`, JS/TS, and Python files for `sql_injection_interpolation`, `unbounded_mutation`, `loop_n_plus_1`, `non_sargable_predicate`, `select_star_unbounded`, and `deep_offset_pagination`.
- **Read-Only `node:sqlite` `EXPLAIN QUERY PLAN` Advisor**: Opens local `.sqlite`/`.db` files with `{ readOnly: true }` (strictly rejecting mutating/multi-statement SQL), detects `SCAN <table>` bottlenecks, and synthesizes ready-to-run `CREATE INDEX IF NOT EXISTS ...` DDL statements.
- **2 Agent Tools + Apple HIG Workbench**: Registers `sql_doctor_scan` and `sql_doctor_explain`, plus a Light/Dark bilingual dashboard protected by DSH `ownerAdmission`.

### Installation

```bash
dsh plugin --profile web add github:MeliodasYa/dsh-sql-doctor
```

---

## 简体中文

AI 编写数据库代码时，很容易埋下模板字符串拼接 SQL 注入、忘记写 `WHERE` 的全表删改、`for` 循环内 `await db.query`（`N+1` 查询）、索引失效函数条件以及缺少索引导致的全表扫描隐患。

**`dsh-sql-doctor`** 在本地以**零 LLM Token** 完成 SQL 静态体检与执行计划诊断：

- **6 类确定性 SQL 反模式扫描**：覆盖 `.sql`、JS/TS 与 Python 源码，精准检出字符串拼接注入、无 `WHERE` 删改、循环 `N+1` 查询、索引失效函数/`LIKE '%...'`、无 `LIMIT` 的 `SELECT *` 以及深分页 `OFFSET >= 1000`。
- **基于内置 `node:sqlite` 的只读执行计划诊断**：以 `{ readOnly: true }` 打开本地 `.sqlite` / `.db`（严格拒绝非 `SELECT`/`WITH` 与多语句），运行 `EXPLAIN QUERY PLAN` 识别全表 `SCAN` 并自动生成 `CREATE INDEX` 建索引建议。
- **双 Agent 工具 + Apple HIG 工作台**：注册 `sql_doctor_scan` 与 `sql_doctor_explain`，配备受 `ownerAdmission` 保护的体检看板与索引建议视图。

### 安装方式

```bash
dsh plugin --profile web add github:MeliodasYa/dsh-sql-doctor
```

### 本地验证

```bash
npm run check
```

## License

MIT © 2026 MeliodasYa

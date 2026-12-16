/**
 * Zero-token deterministic SQL anti-pattern, loop N+1, and injection analyzer.
 */
import path from "node:path";

const SQL_EXTS = new Set([".sql", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py"]);
const TEST_FILE_RE = /(?:^|[\\/])(?:__tests__|tests?|spec)(?:[\\/]|$)|\.(?:test|spec)\.[a-z0-9]+$|(?:^|[\\/])test_[^\\/]+\.py$|_test\.py$/i;

export function isEligibleSqlSource(filePath) {
  if (!filePath || typeof filePath !== "string") return false;
  const norm = filePath.replace(/\\/g, "/");
  if (norm.includes("/node_modules/") || norm.includes("/.git/") || norm.includes("/dist/") || norm.includes("/build/")) {
    return false;
  }
  if (TEST_FILE_RE.test(norm)) return false;
  return SQL_EXTS.has(path.extname(norm).toLowerCase());
}

function lineOfIndex(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === "\n") line += 1;
  }
  return line;
}

export function analyzeSqlFile(filePath, content) {
  const src = String(content || "");
  const ext = path.extname(filePath || "").toLowerCase();
  const isPy = ext === ".py";
  const findings = [];

  const pushFinding = (rule, severity, line, excerpt, suggestion) => {
    findings.push({
      rule,
      severity,
      filePath,
      line,
      excerpt: String(excerpt || "").replace(/\s+/g, " ").trim().slice(0, 160),
      suggestion,
    });
  };

  let m;

  // 1. SQL injection via template literal / Python f-string / string concatenation
  const jsTplSqlRx = /`[^`]*\b(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[^`]*\$\{[^}]+\}[^`]*`/gi;
  while ((m = jsTplSqlRx.exec(src)) !== null) {
    pushFinding(
      "sql_injection_interpolation",
      "critical",
      lineOfIndex(src, m.index),
      m[0],
      "Use parameterized placeholders (?, $1, :param) instead of interpolating variables directly inside SQL template literals."
    );
  }

  const pyFstrSqlRx = /f(['"])[^'"]*\b(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b[^'"]*\{[^}]+\}[^'"]*\1/gi;
  while ((m = pyFstrSqlRx.exec(src)) !== null) {
    pushFinding(
      "sql_injection_interpolation",
      "critical",
      lineOfIndex(src, m.index),
      m[0],
      "Pass bound parameters as a tuple/dict to cursor.execute(sql, params) instead of f-string interpolation."
    );
  }

  const concatSqlRx = /(['"])[^'"]*\b(?:SELECT\b[^'"]*\bFROM|DELETE\s+FROM|UPDATE\b[^'"]*\bSET|INSERT\s+INTO)\b[^'"]*\1\s*\+\s*[A-Za-z_][A-Za-z0-9_.]*/gi;
  while ((m = concatSqlRx.exec(src)) !== null) {
    pushFinding(
      "sql_injection_interpolation",
      "critical",
      lineOfIndex(src, m.index),
      m[0],
      "Replace string concatenation with bound SQL parameters."
    );
  }

  // 2. Unbounded DELETE or UPDATE missing WHERE clause
  const sqlStringOrFile = ext === ".sql" ? [src] : [...src.matchAll(/(['"`])([\s\S]{8,500}?)\1/g)].map((x) => ({ text: x[2], index: x.index }));
  const checkRawQuery = (qText, baseIndex) => {
    const clean = qText.replace(/\s+/g, " ").trim();

    if (/^(?:DELETE\s+FROM|UPDATE\s+\w+\s+SET)\b/i.test(clean) && !/\bWHERE\b/i.test(clean)) {
      pushFinding(
        "unbounded_mutation",
        "critical",
        lineOfIndex(src, baseIndex),
        clean,
        "Add a scoped WHERE clause before executing DELETE/UPDATE so the entire table is not wiped or overwritten."
      );
    }

    if (/\bWHERE\b[\s\S]*\b(?:LOWER|UPPER|DATE|YEAR|MONTH|SUBSTR|COALESCE|TRIM)\s*\(\s*[a-zA-Z0-9_.]+\s*\)\s*(?:=|!=|<>|<|>|LIKE)/i.test(clean)) {
      pushFinding(
        "non_sargable_predicate",
        "medium",
        lineOfIndex(src, baseIndex),
        clean,
        "Avoid wrapping indexed columns in functions inside WHERE; normalize values before comparison or use a generated/expression index."
      );
    }

    if (/\bLIKE\s+['"]%[^'"]+['"]/i.test(clean)) {
      pushFinding(
        "non_sargable_predicate",
        "medium",
        lineOfIndex(src, baseIndex),
        clean,
        "Leading wildcard LIKE '%...' forces a full table scan; consider prefix matching or FTS5 full-text indexing."
      );
    }

    if (/\bSELECT\s+\*\s+FROM\b/i.test(clean) && !/\bLIMIT\b/i.test(clean)) {
      pushFinding(
        "select_star_unbounded",
        "low",
        lineOfIndex(src, baseIndex),
        clean,
        "Specify explicit columns and add a LIMIT clause to prevent unbounded row memory spikes."
      );
    }

    const offMatch = /\bOFFSET\s+(\d+)\b/i.exec(clean);
    if (offMatch && Number(offMatch[1]) >= 1000) {
      pushFinding(
        "deep_offset_pagination",
        "medium",
        lineOfIndex(src, baseIndex),
        clean,
        "Large OFFSET forces scanning and discarding thousands of rows; switch to keyset cursor pagination (WHERE id > ? LIMIT N)."
      );
    }
  };

  if (ext === ".sql") {
    const stmts = src.split(";");
    let cursor = 0;
    for (const stmt of stmts) {
      if (stmt.trim()) checkRawQuery(stmt, cursor);
      cursor += stmt.length + 1;
    }
  } else {
    for (const item of sqlStringOrFile) {
      if (/\b(?:SELECT|DELETE|UPDATE|INSERT)\b/i.test(item.text)) {
        checkRawQuery(item.text, item.index);
      }
    }
  }

  // 3. Loop N+1 query detection (JS/TS and Python)
  const lines = src.split(/\r?\n/);
  if (!isPy) {
    let braceLoopDepth = 0;
    let inLoop = false;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/\b(?:for|while)\s*\(/.test(line) || /\.forEach\s*\(/.test(line) || /\.map\s*\(\s*async\b/.test(line)) {
        inLoop = true;
        braceLoopDepth = 0;
      }
      if (inLoop) {
        for (const ch of line) {
          if (ch === "{") braceLoopDepth += 1;
          else if (ch === "}") braceLoopDepth -= 1;
        }
        if (/\bawait\b[\s\S]*\.(?:query|execute|get|all|run|findUnique|findFirst|findOne|findMany)\s*\(/.test(line)) {
          pushFinding(
            "loop_n_plus_1",
            "high",
            i + 1,
            line,
            "Hoist database query outside loop using a single IN (...) batch query or JOIN to eliminate N+1 roundtrips."
          );
        }
        if (braceLoopDepth <= 0 && line.includes("}")) {
          inLoop = false;
        }
      }
    }
  } else {
    let loopIndent = null;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = line.length - line.trimStart().length;
      if (loopIndent !== null && indent <= loopIndent) loopIndent = null;
      if (/^(?:async\s+)?(?:for|while)\b.*:\s*$/.test(trimmed)) {
        loopIndent = indent;
        continue;
      }
      if (loopIndent !== null && /\.(?:execute|executemany|query|scalar|scalars|first|one)\s*\(/.test(trimmed)) {
        pushFinding(
          "loop_n_plus_1",
          "high",
          i + 1,
          trimmed,
          "Batch queries outside the Python loop using WHERE id IN (...) or executemany()."
        );
      }
    }
  }

  return findings;
}

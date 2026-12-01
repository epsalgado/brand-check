/**
 * Run stand-in Brand Agent locally, then TRUNCATE + INSERT brand_monitor.findings.
 *
 *   set DATABRICKS_* in env (or .env loaded by shell)
 *   npm run seed:findings
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

loadDotEnv();

const { runScan } = await import("../src/Backend/Services/ScanService.js");
const { runSql, schemaFqn, sqlString } = await import(
  "../src/Backend/Persistence/DatabricksSqlStore.js"
);

const BATCH = 10;

function loadDotEnv() {
  try {
    const raw = readFileSync(resolve(process.cwd(), ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      if (!line || line.trim().startsWith("#")) continue;
      const i = line.indexOf("=");
      if (i < 0) continue;
      const key = line.slice(0, i).trim();
      const val = line.slice(i + 1).trim();
      if (key && process.env[key] === undefined) process.env[key] = val;
    }
  } catch {
    // .env optional if env already set
  }
}

function lit(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return sqlString(value);
}

async function main() {
  // Always judge from local JSON for seeding gold rows
  process.env.BRAND_CHECK_DATA_SOURCE = "json";

  console.log("Running stand-in scan…");
  const { reports } = await runScan();
  const fqn = `${schemaFqn()}.findings`;
  const detectedAt = new Date().toISOString().slice(0, 10);

  console.log(`TRUNCATE ${fqn}`);
  await runSql(`TRUNCATE TABLE ${fqn}`);

  for (let i = 0; i < reports.length; i += BATCH) {
    const chunk = reports.slice(i, i + BATCH);
    const values = chunk.map((report) => {
      const page = report.page || {};
      const flags = report.flags || [];
      const first = flags[0]?.detail || "";
      return `(${[
        lit(page.id),
        lit(page.title || ""),
        lit(report.verdict || "on-brand"),
        lit(flags.length),
        lit(first),
        lit(page.url || ""),
        lit(page.speaker || ""),
        lit(page.country || ""),
        lit(detectedAt),
        "NULL",
        lit("new"),
        lit(JSON.stringify(page)),
        lit(JSON.stringify(report.checks || [])),
        lit(JSON.stringify(flags)),
        lit(JSON.stringify(report.products || [])),
        lit(JSON.stringify(report.judgment || {}))
      ].join(", ")})`;
    });

    const sql = `INSERT INTO ${fqn} (
      page_id, title, verdict, flag_count, first_reason, page_url, speaker, country,
      detected_at, opened_at, status, page_json, checks_json, flags_json, products_json, judgment_json
    ) VALUES\n${values.join(",\n")}`;

    console.log(`INSERT findings ${i + 1}-${i + chunk.length} of ${reports.length}`);
    await runSql(sql);
  }

  const count = await runSql(`SELECT COUNT(*) AS n FROM ${fqn}`);
  console.log("findings count:", count.rows);
  console.log(JSON.stringify({ ok: true, findings: reports.length }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

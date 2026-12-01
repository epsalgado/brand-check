/**
 * Smoke-check Reddit rows in Databricks pages + findings.
 * Usage: node --import ./scripts/register-alias.mjs ./scripts/verify-reddit-findings.mjs
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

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
  // optional
}

const { runSql, schemaFqn } = await import(
  "../src/Backend/Persistence/DatabricksSqlStore.js"
);

const fqn = schemaFqn();
const pages = await runSql(
  `SELECT COUNT(*) AS n FROM ${fqn}.pages WHERE id LIKE 'reddit-%'`
);
const findings = await runSql(
  `SELECT COUNT(*) AS n FROM ${fqn}.findings WHERE page_id LIKE 'reddit-%'`
);
const sample = await runSql(
  `SELECT page_id, verdict, flag_count FROM ${fqn}.findings WHERE speaker = 'social' ORDER BY page_id LIMIT 5`
);
const nonSocial = await runSql(
  `SELECT COUNT(*) AS n FROM ${fqn}.pages WHERE id NOT LIKE 'reddit-%'`
);

console.log(
  JSON.stringify(
    {
      ok: true,
      dataSource: process.env.BRAND_CHECK_DATA_SOURCE || "json",
      reddit_pages: pages.rows?.[0]?.[0],
      reddit_findings: findings.rows?.[0]?.[0],
      seeded_pages: nonSocial.rows?.[0]?.[0],
      sample_social: sample.rows
    },
    null,
    2
  )
);

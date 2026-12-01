import { runSql, schemaFqn, sqlString } from "@/Backend/Persistence/DatabricksSqlStore";

/**
 * Gold findings table. Maps rows into Brand Agent report shape for the dashboard.
 */

export async function getAllFindingsAsReports() {
  const fqn = `${schemaFqn()}.findings`;
  const { columns, rows } = await runSql(
    `SELECT page_id, title, verdict, flag_count, first_reason, page_url, speaker, country,
            detected_at, opened_at, status, page_json, checks_json, flags_json, products_json, judgment_json
     FROM ${fqn}
     ORDER BY detected_at DESC, page_id`
  );
  return rows.map((row) => rowToReport(zipRow(columns, row)));
}

export async function markFindingOpened(pageId) {
  if (!pageId) throw new Error("pageId is required");
  const fqn = `${schemaFqn()}.findings`;
  const now = new Date().toISOString();
  await runSql(
    `UPDATE ${fqn}
     SET opened_at = ${sqlString(now)}, status = 'opened'
     WHERE page_id = ${sqlString(pageId)}
       AND (opened_at IS NULL OR opened_at = '')`
  );
  return { pageId, opened_at: now, status: "opened" };
}

function zipRow(columns, values) {
  const out = {};
  columns.forEach((name, i) => {
    out[name] = values[i];
  });
  return out;
}

function parseJson(raw, fallback) {
  if (raw === null || raw === undefined || raw === "") return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function rowToReport(row) {
  const page = parseJson(row.page_json, {
    id: row.page_id,
    title: row.title,
    url: row.page_url,
    speaker: row.speaker,
    country: row.country
  });
  const checks = parseJson(row.checks_json, []);
  const flags = parseJson(row.flags_json, []);
  const products = parseJson(row.products_json, []);
  const judgment = parseJson(row.judgment_json, {
    status: "stand-in",
    label: "Brand Agent",
    note: "Loaded from Databricks findings.",
    verdict: row.verdict,
    reasons: flags.map((f) => f.detail).filter(Boolean)
  });

  return {
    page,
    products,
    checks,
    flags,
    verdict: row.verdict || "on-brand",
    judgment,
    finding: {
      page_id: row.page_id,
      opened_at: row.opened_at || null,
      status: row.status || "new",
      detected_at: row.detected_at || null,
      flag_count: Number(row.flag_count) || flags.length,
      first_reason: row.first_reason || ""
    }
  };
}

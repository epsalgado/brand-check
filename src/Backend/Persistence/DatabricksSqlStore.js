/**
 * Databricks SQL Statements API helper (Unity Catalog warehouse).
 * Auth via DATABRICKS_HOST + DATABRICKS_TOKEN (+ WORKSPACE_ID for unified hosts).
 */

const DEFAULT_CATALOG = "team_alfa_laval_kim";
const DEFAULT_SCHEMA = "brand_monitor";

function config() {
  const host = (process.env.DATABRICKS_HOST || "").replace(/\/$/, "");
  const token = process.env.DATABRICKS_TOKEN || "";
  const warehouseId = process.env.DATABRICKS_WAREHOUSE_ID || "";
  const workspaceId = process.env.DATABRICKS_WORKSPACE_ID || "";
  const catalog = process.env.DATABRICKS_CATALOG || DEFAULT_CATALOG;
  const schema = process.env.DATABRICKS_SCHEMA || DEFAULT_SCHEMA;
  // Databricks Apps usually inject DATABRICKS_HOST; warehouse + token (or app secret) still required for SQL.
  if (!host || !warehouseId) {
    throw new Error(
      "Databricks env incomplete: set DATABRICKS_HOST and DATABRICKS_WAREHOUSE_ID (Apps or .env)"
    );
  }
  if (!token) {
    throw new Error(
      "DATABRICKS_TOKEN missing. On Databricks Apps, add it as an app secret/env, or bind credentials the SQL API can use."
    );
  }
  return { host, token, warehouseId, workspaceId, catalog, schema };
}

function headers(cfg) {
  const h = {
    Authorization: `Bearer ${cfg.token}`,
    "Content-Type": "application/json"
  };
  if (cfg.workspaceId) h["X-Databricks-Org-Id"] = cfg.workspaceId;
  return h;
}

/**
 * Run one SQL statement; wait until SUCCEEDED.
 * @param {string} statement
 * @returns {Promise<{ columns: string[], rows: any[][] }>}
 */
export async function runSql(statement) {
  const cfg = config();
  const create = await fetch(`${cfg.host}/api/2.0/sql/statements`, {
    method: "POST",
    headers: headers(cfg),
    body: JSON.stringify({
      warehouse_id: cfg.warehouseId,
      catalog: cfg.catalog,
      schema: cfg.schema,
      wait_timeout: "50s",
      statement
    })
  });
  let body = await create.json();
  if (!create.ok) {
    throw new Error(body.message || body.error || JSON.stringify(body));
  }

  const deadline = Date.now() + 180_000;
  while (body.status?.state === "PENDING" || body.status?.state === "RUNNING") {
    if (Date.now() > deadline) throw new Error(`SQL timed out: ${statement.slice(0, 80)}`);
    await sleep(1500);
    const poll = await fetch(`${cfg.host}/api/2.0/sql/statements/${body.statement_id}`, {
      headers: headers(cfg)
    });
    body = await poll.json();
    if (!poll.ok) throw new Error(body.message || JSON.stringify(body));
  }

  if (body.status?.state !== "SUCCEEDED") {
    const err = body.status?.error?.message || JSON.stringify(body.status);
    throw new Error(`SQL failed: ${err}`);
  }

  const columns = (body.manifest?.schema?.columns || []).map((c) => c.name);
  const rows = body.result?.data_array || [];
  return { columns, rows, catalog: cfg.catalog, schema: cfg.schema };
}

export function schemaFqn() {
  const cfg = config();
  return `${cfg.catalog}.${cfg.schema}`;
}

export function sqlString(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

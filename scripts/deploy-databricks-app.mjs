/**
 * Upload brand-check into the Diggibyte Hackathon team folder and
 * create/deploy the Databricks App from that path (not /Users/<person>).
 *
 * Stages a slim copy first so .terraform providers, .env, and caches are
 * never imported (Apps rejects files over 50MB).
 *
 * Requires: Databricks CLI on PATH, DATABRICKS_HOST (+ auth login or TOKEN).
 */
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const APP_NAME = process.env.DATABRICKS_APP_NAME || "brand-check";
const TEAM_PATH =
  process.env.DATABRICKS_APP_WORKSPACE_PATH ||
  "/Hackathon/Teams/team-alfa-laval-kim/brand-check";
/** Apps API expects the Workspace root prefix. */
const APP_SOURCE_PATH =
  process.env.DATABRICKS_APP_SOURCE_PATH ||
  `/Workspace${TEAM_PATH.startsWith("/Workspace") ? TEAM_PATH.slice("/Workspace".length) : TEAM_PATH}`;

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SKIP_DIR_NAMES = new Set([
  "node_modules",
  ".next",
  ".git",
  ".terraform",
  "agent-tools",
  ".cursor",
  "terminals",
  "agent-transcripts"
]);

const SKIP_FILE_NAMES = new Set([
  ".env",
  ".env.local",
  ".terraform.lock.hcl"
]);

const SKIP_FILE_SUFFIXES = [".tfstate", ".tfstate.backup"];

function run(args, { allowFail = false, cwd = repoRoot } = {}) {
  console.log(`> databricks ${args.join(" ")}`);
  const result = spawnSync("databricks", args, {
    cwd,
    stdio: "inherit",
    shell: true,
    env: process.env
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0 && !allowFail) {
    process.exit(result.status ?? 1);
  }
  return result.status ?? 1;
}

function shouldSkip(name, isDirectory) {
  if (isDirectory) return SKIP_DIR_NAMES.has(name);
  if (SKIP_FILE_NAMES.has(name)) return true;
  return SKIP_FILE_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function copyTree(src, dest) {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (shouldSkip(entry.name, entry.isDirectory())) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTree(from, to);
      continue;
    }
    if (!entry.isFile()) continue;
    const size = statSync(from).size;
    if (size > 50 * 1024 * 1024) {
      console.log(`skip oversized ${path.relative(repoRoot, from)} (${size} bytes)`);
      continue;
    }
    cpSync(from, to);
  }
}

function writeAppYaml(stageRoot) {
  const host = (process.env.DATABRICKS_HOST || "").replace(/\/$/, "");
  const token = process.env.DATABRICKS_TOKEN || "";
  const warehouse = process.env.DATABRICKS_WAREHOUSE_ID || "";
  const workspace = process.env.DATABRICKS_WORKSPACE_ID || "";
  const genie = process.env.DATABRICKS_GENIE_SPACE_ID || "";
  if (!host || !token || !warehouse || !workspace) {
    console.error("Need DATABRICKS_HOST, TOKEN, WAREHOUSE_ID, WORKSPACE_ID for app.yaml.");
    process.exit(1);
  }
  const text = `command:
  - npm
  - run
  - start
env:
  - name: BRAND_CHECK_DATA_SOURCE
    value: databricks
  - name: DATABRICKS_CATALOG
    value: team_alfa_laval_kim
  - name: DATABRICKS_SCHEMA
    value: brand_monitor
  - name: DATABRICKS_WAREHOUSE_ID
    value: "${warehouse}"
  - name: DATABRICKS_WORKSPACE_ID
    value: "${workspace}"
  - name: DATABRICKS_GENIE_SPACE_ID
    value: "${genie}"
  - name: DATABRICKS_HOST
    value: "${host}"
  - name: DATABRICKS_TOKEN
    value: "${token}"
health_check:
  path: /
  timeout_seconds: 300
`;
  writeFileSync(path.join(stageRoot, "app.yaml"), text, "utf8");
}

if (!process.env.DATABRICKS_HOST) {
  console.error("Set DATABRICKS_HOST before deploying (Diggibyte workspace URL).");
  process.exit(1);
}

const stageRoot = mkdtempSync(path.join(tmpdir(), "brand-check-app-"));
console.log(`Staging slim app at ${stageRoot}`);
try {
  copyTree(repoRoot, stageRoot);
  writeAppYaml(stageRoot);

  // Drop leftover heavy / secret paths from a previous fat import.
  run(["workspace", "delete", `${TEAM_PATH}/infra/terraform/.terraform`, "--recursive"], {
    allowFail: true
  });
  run(["workspace", "delete", `${TEAM_PATH}/.env`], { allowFail: true });
  run(["workspace", "delete", `${TEAM_PATH}/.next`], { allowFail: true });
  run(["workspace", "delete", `${TEAM_PATH}/node_modules`], { allowFail: true });

  console.log(`Importing staged repo → ${TEAM_PATH}`);
  run(["workspace", "import-dir", stageRoot, TEAM_PATH, "--overwrite"], { cwd: stageRoot });

  console.log(`Ensuring app "${APP_NAME}" from ${APP_SOURCE_PATH}`);
  const createStatus = run(
    ["apps", "create", APP_NAME, "--source-code-path", APP_SOURCE_PATH],
    { allowFail: true }
  );
  if (createStatus !== 0) {
    console.log(
      `Create returned ${createStatus} (app may already exist). Continuing with deploy…`
    );
  }

  const deployStatus = run(
    ["apps", "deploy", APP_NAME, "--source-code-path", APP_SOURCE_PATH],
    { allowFail: true }
  );
  if (deployStatus !== 0) {
    run(["apps", "deploy", APP_NAME]);
  }

  const workspaceId = process.env.DATABRICKS_WORKSPACE_ID || "7474658283989058";
  console.log(`
Deployed from team path ${TEAM_PATH}.
App URL: https://${APP_NAME}-${workspaceId}.aws.databricksapps.com
Share the app with the team: Compute → Apps → ${APP_NAME} → Share → CAN USE
(teammates without Share get 403).
`);
} finally {
  if (existsSync(stageRoot)) {
    rmSync(stageRoot, { recursive: true, force: true });
  }
}

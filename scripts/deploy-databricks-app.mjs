/**
 * Upload brand-check into the Diggibyte Hackathon team folder and
 * create/deploy the Databricks App from that path (not /Users/<person>).
 *
 * Requires: Databricks CLI on PATH, DATABRICKS_HOST (+ auth login or TOKEN).
 */
import { spawnSync } from "node:child_process";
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

function run(args, { allowFail = false } = {}) {
  console.log(`> databricks ${args.join(" ")}`);
  const result = spawnSync("databricks", args, {
    cwd: repoRoot,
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

if (!process.env.DATABRICKS_HOST) {
  console.error("Set DATABRICKS_HOST before deploying (Diggibyte workspace URL).");
  process.exit(1);
}

console.log(`Importing repo → ${TEAM_PATH}`);
run(["workspace", "import-dir", ".", TEAM_PATH, "--overwrite"]);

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

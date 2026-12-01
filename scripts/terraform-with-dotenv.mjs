/**
 * Load repo-root .env then run terraform in infra/terraform.
 * Usage: node scripts/terraform-with-dotenv.mjs apply -auto-approve
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim();
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

const tfDir = path.join(root, "infra", "terraform");
const args = process.argv.slice(2);
if (!args.length) {
  console.error("Usage: node scripts/terraform-with-dotenv.mjs <terraform-args...>");
  process.exit(1);
}

const warehouse = process.env.DATABRICKS_WAREHOUSE_ID;
const extra = [];
if (warehouse && !args.some((a) => a.startsWith("-var=") && a.includes("warehouse_id"))) {
  extra.push(`-var=warehouse_id=${warehouse}`);
}

const result = spawnSync("terraform", [...args, ...extra], {
  cwd: tfDir,
  env: process.env,
  stdio: "inherit",
  shell: true
});
process.exit(result.status ?? 1);

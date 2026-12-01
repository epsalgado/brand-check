/**
 * Databricks Apps binds DATABRICKS_APP_PORT; local default is 3000.
 * Invoke the local Next binary (no npx) so Apps Linux runtime is reliable.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const port = process.env.DATABRICKS_APP_PORT || process.env.PORT || "3000";
const nextCli = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");

console.log(`Starting Next.js on 0.0.0.0:${port}`);
const child = spawn(process.execPath, [nextCli, "start", "-H", "0.0.0.0", "-p", String(port)], {
  stdio: "inherit",
  env: process.env
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});

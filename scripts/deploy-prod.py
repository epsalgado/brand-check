"""
Upload local brand-check source to Diggibyte team folder and redeploy the App.

Uses .env for DATABRICKS_HOST / TOKEN / WORKSPACE_ID. Does not upload .env,
node_modules, .next, .git, or Terraform state.
"""
from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.workspace import ImportFormat

ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT / ".env"
APP_NAME = "brand-check"
TEAM_PATH = "/Hackathon/Teams/team-alfa-laval-kim/brand-check"
SOURCE_PATH = f"/Workspace{TEAM_PATH}"

SKIP_DIRS = {
    ".git",
    ".next",
    "node_modules",
    ".terraform",
    "__pycache__",
    ".venv",
    "venv",
    "agent-transcripts",
    "terminals",
    "rules",
    "tests",
    "agent-tools",
}
SKIP_FILES = {
    ".env",
    ".env.local",
    ".DS_Store",
    "Thumbs.db",
}
SKIP_SUFFIXES = {".tfstate", ".tfstate.backup", ".pyc", ".log"}


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip()
    return env


def should_skip(path: Path) -> bool:
    rel = path.relative_to(ROOT)
    parts = set(rel.parts)
    if parts & SKIP_DIRS:
        return True
    if path.name in SKIP_FILES:
        return True
    if path.name.startswith(".env."):
        return True
    if path.suffix in SKIP_SUFFIXES:
        return True
    return False


def app_yaml(env: dict[str, str]) -> str:
    host = env["DATABRICKS_HOST"].rstrip("/")
    token = env["DATABRICKS_TOKEN"]
    warehouse = env["DATABRICKS_WAREHOUSE_ID"]
    workspace = env["DATABRICKS_WORKSPACE_ID"]
    genie = env.get("DATABRICKS_GENIE_SPACE_ID", "")
    return f"""command:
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
    value: "{warehouse}"
  - name: DATABRICKS_WORKSPACE_ID
    value: "{workspace}"
  - name: DATABRICKS_GENIE_SPACE_ID
    value: "{genie}"
  - name: DATABRICKS_HOST
    value: "{host}"
  - name: DATABRICKS_TOKEN
    value: "{token}"
health_check:
  path: /
  timeout_seconds: 300
"""


def call(env: dict[str, str], method: str, path: str, body: dict | None = None):
    host = env["DATABRICKS_HOST"].rstrip("/")
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(host + path, data=data, method=method)
    req.add_header("Authorization", f"Bearer {env['DATABRICKS_TOKEN']}")
    req.add_header("Content-Type", "application/json")
    req.add_header("X-Databricks-Org-Id", env["DATABRICKS_WORKSPACE_ID"])
    try:
        with urllib.request.urlopen(req, timeout=180) as response:
            raw = response.read().decode()
            return response.status, (json.loads(raw) if raw else {})
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode()
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            payload = raw
        return exc.code, payload


def upload_tree(w: WorkspaceClient, env: dict[str, str]) -> int:
    uploaded = 0
    ensured: set[str] = set()
    for path in ROOT.rglob("*"):
        if not path.is_file() or should_skip(path):
            continue
        remote = f"{TEAM_PATH}/{path.relative_to(ROOT).as_posix()}"
        parent = remote.rsplit("/", 1)[0]
        if parent and parent not in ensured:
            w.workspace.mkdirs(parent)
            ensured.add(parent)
        content = path.read_bytes()
        try:
            w.workspace.upload(
                remote,
                content,
                format=ImportFormat.AUTO,
                overwrite=True,
            )
        except Exception as exc:  # noqa: BLE001 - fall back for odd content types
            status, result = call(
                env,
                "POST",
                "/api/2.0/workspace/import",
                {
                    "path": remote,
                    "format": "AUTO",
                    "content": base64.b64encode(content).decode(),
                    "overwrite": True,
                },
            )
            if status >= 400:
                raise RuntimeError(f"Failed {remote}: {exc} / {status} {result}") from exc
        uploaded += 1
        if uploaded % 50 == 0:
            print(f"uploaded {uploaded} files…")
    return uploaded


def main() -> None:
    env = load_env()
    for key in ("DATABRICKS_HOST", "DATABRICKS_TOKEN", "DATABRICKS_WORKSPACE_ID", "DATABRICKS_WAREHOUSE_ID"):
        if not env.get(key):
            raise SystemExit(f"Missing {key} in .env")

    print(f"Uploading {ROOT} → {TEAM_PATH}")
    w = WorkspaceClient(host=env["DATABRICKS_HOST"], token=env["DATABRICKS_TOKEN"])
    count = upload_tree(w, env)
    print(f"Uploaded {count} files")

    # Runtime app.yaml with secrets (workspace only; not committed).
    yaml_text = app_yaml(env)
    status, result = call(
        env,
        "POST",
        "/api/2.0/workspace/import",
        {
            "path": f"{TEAM_PATH}/app.yaml",
            "format": "AUTO",
            "content": base64.b64encode(yaml_text.encode()).decode(),
            "overwrite": True,
        },
    )
    print("upload app.yaml", status, result if status >= 400 else "ok")
    if status >= 400:
        raise SystemExit(result)

    space = env.get("DATABRICKS_GENIE_SPACE_ID", "")
    resources = [
        {
            "name": "sql-warehouse",
            "sql_warehouse": {"id": env["DATABRICKS_WAREHOUSE_ID"], "permission": "CAN_USE"},
        }
    ]
    if space:
        resources.append(
            {
                "name": "genie-space",
                "genie_space": {
                    "name": "Creative Brand Identity Guide",
                    "space_id": space,
                    "permission": "CAN_RUN",
                },
            }
        )
    status, result = call(env, "PATCH", f"/api/2.0/apps/{APP_NAME}", {"resources": resources})
    print("patch app resources", status)
    if status >= 400:
        print(result)

    status, result = call(
        env,
        "POST",
        f"/api/2.0/apps/{APP_NAME}/deployments",
        {"source_code_path": SOURCE_PATH, "mode": "SNAPSHOT"},
    )
    print("deploy start", status)
    if status >= 400 or not isinstance(result, dict):
        raise SystemExit(result)

    deployment_id = result.get("deployment_id")
    print("deployment_id", deployment_id)
    final_state = None
    for _ in range(90):
        status, current = call(env, "GET", f"/api/2.0/apps/{APP_NAME}/deployments/{deployment_id}")
        state = (current.get("status") or {}).get("state") if isinstance(current, dict) else None
        message = (current.get("status") or {}).get("message") if isinstance(current, dict) else current
        print("deploy status", status, state, message)
        final_state = state
        if state in {"SUCCEEDED", "FAILED", "CANCELLED"}:
            break
        time.sleep(5)

    status, app = call(env, "GET", f"/api/2.0/apps/{APP_NAME}")
    url = app.get("url") if isinstance(app, dict) else app
    print("final_state", final_state)
    print("app url", url)
    if final_state != "SUCCEEDED":
        raise SystemExit(1)


if __name__ == "__main__":
    main()

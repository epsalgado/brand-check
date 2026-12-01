"""Wire manual Genie space into brand-check Databricks App and redeploy."""
from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT / ".env"
APP_NAME = "brand-check"
TEAM_PATH = "/Hackathon/Teams/team-alfa-laval-kim/brand-check"
SOURCE_PATH = f"/Workspace{TEAM_PATH}"


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip()
    return env


def main() -> None:
    env = load_env()
    host = env["DATABRICKS_HOST"].rstrip("/")
    token = env["DATABRICKS_TOKEN"]
    wid = env["DATABRICKS_WORKSPACE_ID"]
    space = env["DATABRICKS_GENIE_SPACE_ID"]
    warehouse = env["DATABRICKS_WAREHOUSE_ID"]
    if not space:
        raise SystemExit("DATABRICKS_GENIE_SPACE_ID missing in .env")

    def call(method: str, path: str, body: dict | None = None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(host + path, data=data, method=method)
        req.add_header("Authorization", f"Bearer {token}")
        req.add_header("Content-Type", "application/json")
        req.add_header("X-Databricks-Org-Id", wid)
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

    yaml_text = f"""command:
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
    value: "{wid}"
  - name: DATABRICKS_GENIE_SPACE_ID
    value: "{space}"
  - name: DATABRICKS_HOST
    value: "{host}"
  - name: DATABRICKS_TOKEN
    value: "{token}"
health_check:
  path: /
  timeout_seconds: 300
"""
    status, result = call(
        "POST",
        "/api/2.0/workspace/import",
        {
            "path": f"{TEAM_PATH}/app.yaml",
            "format": "AUTO",
            "content": base64.b64encode(yaml_text.encode()).decode(),
            "overwrite": True,
        },
    )
    print("upload app.yaml", status, result)

    status, result = call(
        "PATCH",
        f"/api/2.0/apps/{APP_NAME}",
        {
            "resources": [
                {
                    "name": "sql-warehouse",
                    "sql_warehouse": {"id": warehouse, "permission": "CAN_USE"},
                },
                {
                    "name": "genie-space",
                    "genie_space": {
                        "name": "Creative Brand Identity Guide",
                        "space_id": space,
                        "permission": "CAN_RUN",
                    },
                },
            ]
        },
    )
    print("patch app resources", status)
    if isinstance(result, dict):
        print("resources:", result.get("resources"))
    else:
        print(result)

    status, result = call(
        "POST",
        f"/api/2.0/apps/{APP_NAME}/deployments",
        {"source_code_path": SOURCE_PATH, "mode": "SNAPSHOT"},
    )
    print("deploy start", status)
    if not isinstance(result, dict):
        raise SystemExit(result)

    deployment_id = result.get("deployment_id")
    print("deployment_id", deployment_id)

    for _ in range(60):
        status, current = call(
            "GET", f"/api/2.0/apps/{APP_NAME}/deployments/{deployment_id}"
        )
        state = (
            (current.get("status") or {}).get("state")
            if isinstance(current, dict)
            else None
        )
        message = (
            (current.get("status") or {}).get("message")
            if isinstance(current, dict)
            else current
        )
        print("deploy status", status, state, message)
        if state in {"SUCCEEDED", "FAILED", "CANCELLED"}:
            break
        time.sleep(5)

    status, app = call("GET", f"/api/2.0/apps/{APP_NAME}")
    print("app url", app.get("url") if isinstance(app, dict) else app)
    print("app resources", app.get("resources") if isinstance(app, dict) else None)


if __name__ == "__main__":
    main()

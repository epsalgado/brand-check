"""Verify Genie space id is in deployed app.yaml and Conversation API works."""
from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in (ROOT / ".env").read_text(encoding="utf-8").splitlines():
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

    status, exported = call(
        "GET",
        "/api/2.0/workspace/export?path=/Hackathon/Teams/team-alfa-laval-kim/brand-check/app.yaml&format=SOURCE",
    )
    print("export app.yaml", status)
    text = base64.b64decode(exported["content"]).decode()
    for line in text.splitlines():
        if "TOKEN" in line:
            print('  ... DATABRICKS_TOKEN value: "***"')
        else:
            print(line)

    print("--- start conversation ---")
    status, started = call(
        "POST",
        f"/api/2.0/genie/spaces/{space}/start-conversation",
        {"content": "How many pages are on brand overall?"},
    )
    print("start", status)
    print(json.dumps(started, indent=2)[:2500])
    if status != 200:
        raise SystemExit(status)

    conversation_id = started.get("conversation_id") or (
        started.get("conversation") or {}
    ).get("id")
    message = started.get("message") or {}
    message_id = message.get("id") or message.get("message_id")
    if not conversation_id or not message_id:
        raise SystemExit("missing conversation/message id")

    for _ in range(40):
        status, message = call(
            "GET",
            f"/api/2.0/genie/spaces/{space}/conversations/{conversation_id}/messages/{message_id}",
        )
        state = message.get("status") if isinstance(message, dict) else None
        print("poll", status, state)
        if state in {"COMPLETED", "FAILED", "CANCELLED", "QUERY_RESULT_EXPIRED"}:
            print(json.dumps(message, indent=2)[:3000])
            break
        time.sleep(3)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Windows-friendly seed load (same intent as the Ansible playbook).

Loads hub_products / pages / guidelines via SQL INSERTs (needs `sql` + UC write).
Optionally uploads logos to the UC volume (needs PAT scope `files`).

Env: DATABRICKS_HOST, DATABRICKS_TOKEN, DATABRICKS_WAREHOUSE_ID,
     DATABRICKS_WORKSPACE_ID (unified hosts).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path

from databricks.sdk import WorkspaceClient
from databricks.sdk.errors import PermissionDenied
from databricks.sdk.service.sql import StatementState

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parents[2]
STAGING = SCRIPT_DIR.parent / ".seed-staging"

DEFAULT_CATALOG = "team_alfa_laval_kim"
DEFAULT_SCHEMA = "brand_monitor"
DEFAULT_VOLUME = "assets"
BATCH = 25


def require_env(*keys: str) -> None:
    missing = [k for k in keys if not os.environ.get(k)]
    if missing:
        raise SystemExit(f"Missing env vars: {', '.join(missing)}")


def prepare_jsonl() -> None:
    cmd = [
        sys.executable,
        str(SCRIPT_DIR / "prepare_seed.py"),
        "--repo-root",
        str(REPO_ROOT),
        "--out-dir",
        str(STAGING),
    ]
    if os.environ.get("INCLUDE_REDDIT", "").lower() in {"1", "true", "yes"}:
        cmd.append("--include-reddit")
    subprocess.check_call(cmd)


def sql_literal(value) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return str(value)
    if isinstance(value, list):
        inner = ", ".join(sql_literal(v) for v in value)
        return f"ARRAY({inner})"
    text = str(value).replace("\\", "\\\\").replace("'", "''")
    return f"'{text}'"


def run_sql(w: WorkspaceClient, warehouse_id: str, statement: str, catalog: str, schema: str) -> list:
    resp = w.statement_execution.execute_statement(
        warehouse_id=warehouse_id,
        catalog=catalog,
        schema=schema,
        statement=statement,
        wait_timeout="50s",
    )
    deadline = time.time() + 180
    while resp.status and resp.status.state in {
        StatementState.PENDING,
        StatementState.RUNNING,
    }:
        if time.time() > deadline:
            raise RuntimeError(f"SQL timed out: {statement[:100]}")
        time.sleep(2)
        resp = w.statement_execution.get_statement(resp.statement_id)

    state = resp.status.state if resp.status else None
    if state != StatementState.SUCCEEDED:
        err = None
        if resp.status and resp.status.error:
            err = resp.status.error.message
        raise RuntimeError(f"SQL failed ({state}): {err or resp}")

    if resp.result and resp.result.data_array:
        return resp.result.data_array
    return []


def read_jsonl(path: Path) -> list[dict]:
    rows = []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def insert_batches(
    w: WorkspaceClient,
    warehouse_id: str,
    catalog: str,
    schema: str,
    table: str,
    columns: list[str],
    rows: list[dict],
) -> None:
    fqn = f"{catalog}.{schema}.{table}"
    print(f"TRUNCATE {fqn}")
    run_sql(w, warehouse_id, f"TRUNCATE TABLE {fqn}", catalog, schema)
    if not rows:
        print(f"{fqn}: 0 rows")
        return

    for i in range(0, len(rows), BATCH):
        chunk = rows[i : i + BATCH]
        values_sql = []
        for row in chunk:
            vals = ", ".join(sql_literal(row.get(col)) for col in columns)
            values_sql.append(f"({vals})")
        col_list = ", ".join(f"`{c}`" if c == "group" else c for c in columns)
        stmt = f"INSERT INTO {fqn} ({col_list}) VALUES\n" + ",\n".join(values_sql)
        print(f"INSERT {fqn} rows {i + 1}-{i + len(chunk)} of {len(rows)}")
        run_sql(w, warehouse_id, stmt, catalog, schema)


def try_upload_assets(w: WorkspaceClient, catalog: str, schema: str, volume: str) -> None:
    volume_path = f"/Volumes/{catalog}/{schema}/{volume}"
    found_path = f"{volume_path}/found"
    try:
        try:
            w.files.create_directory(found_path)
        except Exception:
            pass
        logo = REPO_ROOT / "public" / "assets" / "alfa-laval-logo.svg"
        print(f"upload {logo.name} -> {volume_path}/{logo.name}")
        w.files.upload_from(f"{volume_path}/{logo.name}", str(logo), overwrite=True)
        found_dir = REPO_ROOT / "public" / "assets" / "found"
        for path in found_dir.iterdir():
            if path.is_file():
                remote = f"{found_path}/{path.name}"
                print(f"upload {path.name} -> {remote}")
                w.files.upload_from(remote, str(path), overwrite=True)
        print("Asset upload complete.")
    except PermissionDenied as exc:
        print(
            "Skipping volume asset upload: PAT missing scope `files`.\n"
            f"  Detail: {exc}\n"
            "  Regenerate the token with scopes: unity-catalog, sql, files "
            "(or all-apis), then re-run this script."
        )


def main() -> None:
    require_env("DATABRICKS_HOST", "DATABRICKS_TOKEN", "DATABRICKS_WAREHOUSE_ID")
    catalog = os.environ.get("DATABRICKS_CATALOG", DEFAULT_CATALOG)
    schema = os.environ.get("DATABRICKS_SCHEMA", DEFAULT_SCHEMA)
    volume = os.environ.get("DATABRICKS_VOLUME", DEFAULT_VOLUME)
    warehouse_id = os.environ["DATABRICKS_WAREHOUSE_ID"]

    prepare_jsonl()
    w = WorkspaceClient()

    try_upload_assets(w, catalog, schema, volume)

    hub_cols = ["name", "group", "url", "headline", "blurb", "words"]
    page_cols = [
        "id",
        "origin",
        "channel",
        "source_type",
        "speaker",
        "country",
        "site",
        "title",
        "url",
        "fetched_at",
        "text",
        "colors",
        "logo_present",
        "logo_stretched",
        "logo_color",
        "logo_lockup",
        "logo_image",
        "logo_ground",
        "logo_image_label",
    ]
    guide_cols = ["id", "title", "status", "note", "color_tolerance", "payload"]

    insert_batches(
        w,
        warehouse_id,
        catalog,
        schema,
        "hub_products",
        hub_cols,
        read_jsonl(STAGING / "hub_products.jsonl"),
    )
    insert_batches(
        w,
        warehouse_id,
        catalog,
        schema,
        "pages",
        page_cols,
        read_jsonl(STAGING / "pages.jsonl"),
    )
    insert_batches(
        w,
        warehouse_id,
        catalog,
        schema,
        "guidelines",
        guide_cols,
        read_jsonl(STAGING / "guidelines.jsonl"),
    )

    for table in ("hub_products", "pages", "guidelines"):
        fqn = f"{catalog}.{schema}.{table}"
        rows = run_sql(w, warehouse_id, f"SELECT COUNT(*) AS n FROM {fqn}", catalog, schema)
        print(f"{fqn}: {rows}")

    print(json.dumps({"ok": True, "catalog": catalog, "schema": schema}, indent=2))


if __name__ == "__main__":
    main()

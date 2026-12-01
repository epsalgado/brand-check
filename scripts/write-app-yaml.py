"""Write app.yaml for Workspace deploy (includes runtime secrets from env; not for git)."""
from __future__ import annotations

import os
from pathlib import Path

out = Path(os.environ["APP_YAML_OUT"])
host = os.environ["DATABRICKS_HOST"].rstrip("/")
token = os.environ["DATABRICKS_TOKEN"]
warehouse = os.environ["DATABRICKS_WAREHOUSE_ID"]
workspace = os.environ["DATABRICKS_WORKSPACE_ID"]
genie = os.environ.get("DATABRICKS_GENIE_SPACE_ID", "")

# Keep YAML simple; quote values that need it.
text = f"""command:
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
out.write_text(text, encoding="utf-8")
print(f"wrote {out}")

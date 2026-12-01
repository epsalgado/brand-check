#!/usr/bin/env python3
"""Trigger brand-monitor-reddit (or create+run via Jobs API).

Requires a PAT with the `jobs` scope. Reads DATABRICKS_* from env / .env.

  python infra/databricks/run_reddit_job.py
  python infra/databricks/run_reddit_job.py --wait
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

try:
    from databricks.sdk import WorkspaceClient
    from databricks.sdk.service.jobs import RunLifeCycleState
except ImportError:
    print("Install databricks-sdk: pip install databricks-sdk", file=sys.stderr)
    raise SystemExit(1)

REPO = Path(__file__).resolve().parents[2]
DEFAULT_JOB_NAME = "brand-monitor-reddit"


def load_dotenv() -> None:
    env_path = REPO / ".env"
    if not env_path.is_file():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        if not line or line.strip().startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        if key and key not in os.environ:
            os.environ[key] = val.strip()


def find_job_id(w: WorkspaceClient, name: str) -> int | None:
    for job in w.jobs.list():
        settings = job.settings
        if settings and settings.name == name:
            return int(job.job_id)
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--job-name", default=DEFAULT_JOB_NAME)
    parser.add_argument("--wait", action="store_true", help="Poll until the run finishes")
    args = parser.parse_args()

    load_dotenv()
    for key in ("DATABRICKS_HOST", "DATABRICKS_TOKEN"):
        if not os.environ.get(key):
            raise SystemExit(f"Missing {key}")

    w = WorkspaceClient()
    job_id = find_job_id(w, args.job_name)
    if job_id is None:
        raise SystemExit(
            f"Job {args.job_name!r} not found. "
            "Re-run terraform apply after regenerating a PAT with the `jobs` scope."
        )

    run = w.jobs.run_now(job_id=job_id)
    run_id = int(run.run_id)
    print(json.dumps({"ok": True, "job_id": job_id, "run_id": run_id}, indent=2))

    if not args.wait:
        return

    while True:
        detail = w.jobs.get_run(run_id=run_id)
        state = detail.state
        life = state.life_cycle_state if state else None
        result = state.result_state if state else None
        print(f"run {run_id}: life={life} result={result}")
        if life in {
            RunLifeCycleState.TERMINATED,
            RunLifeCycleState.SKIPPED,
            RunLifeCycleState.INTERNAL_ERROR,
        }:
            if str(result) not in {"SUCCESS", "RunResultState.SUCCESS"}:
                raise SystemExit(f"Job run failed: life={life} result={result}")
            print(json.dumps({"ok": True, "run_id": run_id, "result": str(result)}, indent=2))
            return
        time.sleep(15)


if __name__ == "__main__":
    main()

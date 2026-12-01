"""Copy brand-check from personal Users path to Diggibyte Hackathon team folder."""
from __future__ import annotations

import base64
from pathlib import Path

from databricks.sdk import WorkspaceClient
from databricks.sdk.service.workspace import ExportFormat, ImportFormat

ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT / ".env"

SRC = "/Users/wilmerforsman@icloud.com/brand-check"
DST = "/Hackathon/Teams/team-alfa-laval-kim/brand-check"
SKIP_PARTS = {".git", "node_modules", ".next", "agent-tools", ".terraform"}


def load_env() -> dict[str, str]:
    env: dict[str, str] = {}
    for line in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip()
    return env


def should_skip(rel: str) -> bool:
    parts = rel.replace("\\", "/").split("/")
    return any(part in SKIP_PARTS for part in parts)


def main() -> None:
    env = load_env()
    w = WorkspaceClient(host=env["DATABRICKS_HOST"], token=env["DATABRICKS_TOKEN"])
    w.workspace.mkdirs(DST)

    def walk(path: str) -> None:
        objects = list(w.workspace.list(path) or [])
        for obj in objects:
            p = obj.path
            rel = p[len(SRC) :].lstrip("/")
            object_type = str(getattr(obj.object_type, "value", obj.object_type))
            if "DIRECTORY" in object_type:
                if should_skip(rel):
                    continue
                target = f"{DST}/{rel}" if rel else DST
                w.workspace.mkdirs(target)
                walk(p)
                continue
            if should_skip(rel):
                continue
            target = f"{DST}/{rel}"
            try:
                exported = w.workspace.export(path=p, format=ExportFormat.AUTO)
                raw = exported.content
                data = base64.b64decode(raw) if isinstance(raw, str) else raw
                w.workspace.upload(
                    target,
                    data,
                    overwrite=True,
                    format=ImportFormat.AUTO,
                )
                print(f"copied {rel}")
            except Exception as exc:  # noqa: BLE001
                print(f"fail {rel}: {exc}")

    print(f"copying {SRC} -> {DST}")
    walk(SRC)
    print("dst root:")
    for obj in list(w.workspace.list(DST) or []):
        print(obj.object_type, obj.path)


if __name__ == "__main__":
    main()

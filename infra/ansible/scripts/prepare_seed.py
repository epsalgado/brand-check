#!/usr/bin/env python3
"""Flatten repo JSON into JSONL for Databricks COPY INTO / read_files."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def products_rows(products_path: Path) -> list[dict]:
    data = json.loads(products_path.read_text(encoding="utf-8"))
    rows = []
    for p in data.get("products", []):
        rows.append(
            {
                "name": p.get("name"),
                "group": p.get("group"),
                "url": p.get("url"),
                "headline": p.get("headline"),
                "blurb": p.get("blurb"),
                "words": p.get("words"),
            }
        )
    return rows


def pages_rows(sources_path: Path, reddit_path: Path | None) -> list[dict]:
    data = json.loads(sources_path.read_text(encoding="utf-8"))
    pages = list(data.get("pages", []))
    if reddit_path and reddit_path.is_file():
        reddit = json.loads(reddit_path.read_text(encoding="utf-8"))
        # reddit-live may be a list or an object with pages
        if isinstance(reddit, list):
            pages.extend(reddit)
        elif isinstance(reddit, dict):
            pages.extend(reddit.get("pages", []))

    rows = []
    for page in pages:
        logo = page.get("logo") or {}
        rows.append(
            {
                "id": page.get("id"),
                "origin": page.get("origin"),
                "channel": page.get("channel"),
                "source_type": page.get("sourceType"),
                "speaker": page.get("speaker"),
                "country": page.get("country"),
                "site": page.get("site"),
                "title": page.get("title"),
                "url": page.get("url"),
                "fetched_at": page.get("fetchedAt"),
                "text": page.get("text"),
                "colors": page.get("colors") or [],
                "logo_present": bool(logo.get("present")),
                "logo_stretched": bool(logo.get("stretched")),
                "logo_color": logo.get("color") or "",
                "logo_lockup": logo.get("lockup") or "",
                "logo_image": logo.get("image") or "",
                "logo_ground": logo.get("ground") or "",
                "logo_image_label": logo.get("imageLabel") or "",
            }
        )
    return rows


def guidelines_rows(brand_book_path: Path) -> list[dict]:
    raw = brand_book_path.read_text(encoding="utf-8")
    data = json.loads(raw)
    return [
        {
            "id": "brand-book",
            "title": data.get("title"),
            "status": data.get("status"),
            "note": data.get("note"),
            "color_tolerance": int(data.get("colorTolerance") or 0),
            "payload": raw,
        }
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo-root",
        type=Path,
        required=True,
        help="Path to brand-check repo root",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        required=True,
        help="Directory for hub_products.jsonl, pages.jsonl, guidelines.jsonl",
    )
    parser.add_argument(
        "--include-reddit",
        action="store_true",
        help="Also merge data/reddit-live.json into pages when present",
    )
    args = parser.parse_args()

    data = args.repo_root / "data"
    write_jsonl(args.out_dir / "hub_products.jsonl", products_rows(data / "products.json"))
    reddit = data / "reddit-live.json" if args.include_reddit else None
    write_jsonl(
        args.out_dir / "pages.jsonl",
        pages_rows(data / "sources.json", reddit),
    )
    write_jsonl(
        args.out_dir / "guidelines.jsonl",
        guidelines_rows(data / "brand-book.json"),
    )
    print(f"Wrote JSONL seed files under {args.out_dir}")


if __name__ == "__main__":
    main()

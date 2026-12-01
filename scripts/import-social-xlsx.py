#!/usr/bin/env python3
"""Convert the social-media xlsx handoff into page JSON the app can scan.

Writes data/social-live.json in the same shape as reddit-live.json.
Re-run after replacing the xlsx:

  npm run import:social
"""

from __future__ import annotations

import argparse
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
TEXT_MAX = 2000

PLATFORM_SITE = {
    "linkedin": "linkedin.com",
    "facebook": "facebook.com",
    "instagram": "instagram.com",
    "youtube": "youtube.com",
    "x": "x.com",
    "twitter": "x.com",
}


def col_index(ref: str) -> int:
    match = re.match(r"([A-Z]+)", ref or "A")
    col = match.group(1) if match else "A"
    n = 0
    for ch in col:
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def cell_value(cell: ET.Element) -> str | None:
    cell_type = cell.attrib.get("t")
    if cell_type == "inlineStr":
        inline = cell.find("m:is", NS)
        if inline is None:
            return None
        return "".join(node.text or "" for node in inline.findall(".//m:t", NS))
    if cell_type == "s":
        # sharedStrings not used by this workbook; keep hook for future files
        value = cell.find("m:v", NS)
        return value.text if value is not None else None
    value = cell.find("m:v", NS)
    return value.text if value is not None else None


def read_sheet_rows(xlsx_path: Path, sheet_path: str = "xl/worksheets/sheet1.xml") -> list[dict[str, str | None]]:
    with zipfile.ZipFile(xlsx_path) as archive:
        root = ET.fromstring(archive.read(sheet_path))

    raw_rows: list[dict[int, str | None]] = []
    for row in root.findall("m:sheetData/m:row", NS):
        cells: dict[int, str | None] = {}
        for cell in row.findall("m:c", NS):
            cells[col_index(cell.attrib.get("r", "A1"))] = cell_value(cell)
        if cells:
            raw_rows.append(cells)

    if not raw_rows:
        return []

    max_col = max(max(row) for row in raw_rows)
    headers = [raw_rows[0].get(i) or f"col_{i}" for i in range(max_col + 1)]
    pages: list[dict[str, str | None]] = []
    for cells in raw_rows[1:]:
        pages.append({headers[i]: cells.get(i) for i in range(len(headers))})
    return pages


def site_for(platform: str) -> str:
    key = platform.strip().lower()
    return PLATFORM_SITE.get(key, f"{key.replace(' ', '')}.com" if key else "social")


def source_type_for(platform: str) -> str:
    name = platform.strip() or "Social"
    if name.lower() == "youtube":
        return "YouTube video"
    return f"{name} post"


def clean_text(title: str, body: str) -> str:
    title = title.strip()
    body = body.strip()
    if body and body.lower() != title.lower():
        text = f"{title}\n\n{body}" if title else body
    else:
        text = title or body
    if len(text) > TEXT_MAX:
        text = text[:TEXT_MAX].rsplit(" ", 1)[0] + "…"
    return text


def row_to_page(row: dict[str, str | None]) -> dict | None:
    record_id = str(row.get("Record ID") or "").strip()
    platform = str(row.get("Platform") or "").strip()
    title = str(row.get("Post Title") or "").strip()
    url = str(row.get("Post URL") or "").strip()
    body = str(row.get("Full Post Text / Extracted Content") or "").strip()
    post_date = str(row.get("Post Date") or "").strip()

    if not record_id or not title:
        return None
    if not url.startswith("http"):
        return None

    text = clean_text(title, body)
    if not text:
        return None

    return {
        "id": f"social-xlsx-{record_id}",
        "origin": "live",
        "channel": "social",
        "sourceType": source_type_for(platform),
        "speaker": "social",
        "country": "Worldwide",
        "site": site_for(platform),
        "title": title,
        "url": url,
        "fetchedAt": post_date or None,
        "text": text,
        "colors": [],
        "logo": {
            "present": False,
            "stretched": False,
            "color": "",
            "lockup": "missing",
        },
    }


def convert(xlsx_path: Path, out_path: Path) -> int:
    rows = read_sheet_rows(xlsx_path)
    pages = []
    seen = set()
    for row in rows:
        page = row_to_page(row)
        if not page or page["id"] in seen:
            continue
        seen.add(page["id"])
        pages.append(page)

    payload = {
        "fetchedAt": max((p.get("fetchedAt") or "") for p in pages) if pages else None,
        "source": xlsx_path.name,
        "note": (
            "Live social posts imported from the enriched xlsx handoff. "
            "Re-run npm run import:social after replacing the workbook. "
            "Social rows are judged for language, and for claims only when a Brand Hub product is named."
        ),
        "pages": pages,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(pages)


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--xlsx",
        type=Path,
        default=root / "data" / "alfa_laval_social_media_last_3_months_enriched.xlsx",
        help="Path to the social media workbook",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=root / "data" / "social-live.json",
        help="Output JSON path (merged by PageRepository)",
    )
    args = parser.parse_args()

    if not args.xlsx.is_file():
        raise SystemExit(f"Workbook not found: {args.xlsx}")

    count = convert(args.xlsx, args.out)
    print(f"Wrote {count} social posts to {args.out}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Convert the social-media xlsx handoff into page JSON the app can scan.

Writes data/social-live.json (Alfa Laval) or data/competitors-live.json.

  npm run import:social
  npm run import:competitors
"""

from __future__ import annotations

import argparse
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlparse

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
TEXT_MAX = 2000
MOCK_HOSTS = {
    "example.com",
    "example.org",
    "example.net",
    "localhost",
    "127.0.0.1",
}

PLATFORM_SITE = {
    "linkedin": "linkedin.com",
    "facebook": "facebook.com",
    "instagram": "instagram.com",
    "youtube": "youtube.com",
    "x": "x.com",
    "twitter": "x.com",
}

BODY_COLUMNS = (
    "Full Post Text / Extracted Content",
    "Extracted Post Content",
    "Post Content / Extracted Text",
)

DATE_COLUMNS = (
    "Post Date",
    "Post Date Evidence",
)

COMPETITOR_WORKBOOKS = (
    ("danfoss", "danfoss_social_media_last_3_months.xlsx"),
    ("gea", "GEA_Group_Social_Media_Last_3_Months.xlsx"),
)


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
        # sharedStrings not used by these workbooks; keep hook for future files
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


def first_value(row: dict[str, str | None], columns: tuple[str, ...]) -> str:
    for key in columns:
        value = str(row.get(key) or "").strip()
        if value:
            return value
    return ""


def parse_count(value: str | None) -> int:
    raw = str(value or "").strip().replace(",", "")
    if not raw:
        return 0
    match = re.search(r"\d+", raw)
    return int(match.group(0)) if match else 0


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


def is_real_post_url(url: str) -> bool:
    """Keep only real post URLs. Drop example.com and Google search placeholders."""
    if not url.startswith("http"):
        return False
    host = (urlparse(url).hostname or "").lower()
    if not host:
        return False
    if host in MOCK_HOSTS or host.endswith(".example.com"):
        return False
    if host in {"www.google.com", "google.com"} and "/search" in url:
        return False
    return True


def row_to_page(row: dict[str, str | None], brand: str) -> dict | None:
    record_id = str(row.get("Record ID") or "").strip()
    platform = str(row.get("Platform") or "").strip()
    title = str(row.get("Post Title") or "").strip()
    url = str(row.get("Post URL") or "").strip()
    body = first_value(row, BODY_COLUMNS)
    post_date = first_value(row, DATE_COLUMNS)
    topic = str(row.get("Topic / Theme") or "").strip()
    likes = parse_count(row.get("Likes / Reactions"))
    comments = parse_count(row.get("Comments"))

    if not record_id or not title:
        return None
    if not is_real_post_url(url):
        return None

    text = clean_text(title, body)
    if not text:
        return None

    brand_key = brand.strip().lower() or "alfa-laval"
    return {
        "id": f"social-{brand_key}-{record_id}",
        "origin": "live",
        "channel": "social",
        "sourceType": source_type_for(platform),
        "speaker": "social",
        "brand": brand_key,
        "country": "Worldwide",
        "site": site_for(platform),
        "title": title,
        "url": url,
        "fetchedAt": post_date or None,
        "text": text,
        "topic": topic or None,
        "engagement": {
            "likes": likes,
            "comments": comments,
        },
        "colors": [],
        "logo": {
            "present": False,
            "stretched": False,
            "color": "",
            "lockup": "missing",
        },
    }


def pages_from_xlsx(xlsx_path: Path, brand: str) -> list[dict]:
    rows = read_sheet_rows(xlsx_path)
    pages = []
    seen = set()
    for row in rows:
        page = row_to_page(row, brand)
        if not page or page["id"] in seen:
            continue
        seen.add(page["id"])
        pages.append(page)
    return pages


def write_payload(pages: list[dict], out_path: Path, source: str, note: str) -> int:
    payload = {
        "fetchedAt": max((p.get("fetchedAt") or "") for p in pages) if pages else None,
        "source": source,
        "note": note,
        "pages": pages,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return len(pages)


def convert(xlsx_path: Path, out_path: Path, brand: str = "alfa-laval") -> int:
    pages = pages_from_xlsx(xlsx_path, brand)
    note = (
        "Live social posts imported from the enriched xlsx handoff. "
        "Re-run npm run import:social after replacing the workbook. "
        "Social rows are judged for language, and for claims only when a Brand Hub product is named."
    )
    return write_payload(pages, out_path, xlsx_path.name, note)


def convert_competitors(root: Path, out_path: Path) -> int:
    pages: list[dict] = []
    sources: list[str] = []
    for brand, filename in COMPETITOR_WORKBOOKS:
        candidates = [
            root / "data" / filename,
            root / filename,
        ]
        xlsx_path = next((path for path in candidates if path.is_file()), None)
        if xlsx_path is None:
            raise SystemExit(f"Competitor workbook not found for {brand}: {filename}")
        chunk = pages_from_xlsx(xlsx_path, brand)
        pages.extend(chunk)
        sources.append(xlsx_path.name)
        print(f"  {brand}: {len(chunk)} posts from {xlsx_path.name}")

    note = (
        "Competitor social posts (Danfoss, GEA) for side-by-side comparison with Alfa Laval. "
        "Re-run npm run import:competitors after replacing the workbooks. "
        "Competitor rows are tone-checked (language only); they are not scored against the Alfa Brand Hub catalogue."
    )
    return write_payload(pages, out_path, ", ".join(sources), note)


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--xlsx",
        type=Path,
        default=None,
        help="Path to a single social media workbook (default: Alfa Laval enriched xlsx)",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="Output JSON path (merged by PageRepository)",
    )
    parser.add_argument(
        "--brand",
        default="alfa-laval",
        help="Brand key stamped on each page (alfa-laval, danfoss, gea)",
    )
    parser.add_argument(
        "--competitors",
        action="store_true",
        help="Import Danfoss + GEA workbooks into data/competitors-live.json",
    )
    args = parser.parse_args()

    if args.competitors:
        out_path = args.out or (root / "data" / "competitors-live.json")
        count = convert_competitors(root, out_path)
        print(f"Wrote {count} competitor posts to {out_path}")
        return

    xlsx_path = args.xlsx or (root / "data" / "alfa_laval_social_media_last_3_months_enriched.xlsx")
    out_path = args.out or (root / "data" / "social-live.json")
    if not xlsx_path.is_file():
        raise SystemExit(f"Workbook not found: {xlsx_path}")

    count = convert(xlsx_path, out_path, brand=args.brand)
    print(f"Wrote {count} social posts to {out_path}")


if __name__ == "__main__":
    main()

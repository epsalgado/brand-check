# Databricks notebook source
# Shared helpers for Reddit collect + social stand-in Brand Agent.
# Other notebooks: %run ./brand_common

from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from typing import Any

USER_AGENT = "brand-check/1.0 (Round Two; Databricks job; https://github.com/epsalgado/brand-check)"
TEXT_MAX = 2000
DEFAULT_QUERY = '"Alfa Laval"'
DEFAULT_LIMIT = 25

GENERIC_NAMES = {
    "multi",
    "pumps",
    "valves",
    "cooker",
    "modules",
    "sani",
    "systems",
    "models",
    "overview",
    "tubes",
    "filters",
    "heaters",
    "boilers",
}
SHORT_CODES = {"lkh", "glx", "axp", "cpm", "smp", "pche"}

CLAIM_NUMBER_RE = re.compile(
    r"\b\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:%|percent|times|bar)\b",
    re.IGNORECASE,
)


def widget_str(name: str, default: str) -> str:
    try:
        dbutils.widgets.text(name, default)  # noqa: F821
    except Exception:
        pass
    try:
        value = dbutils.widgets.get(name)  # noqa: F821
        return value if value is not None and str(value) != "" else default
    except Exception:
        return default


def schema_fqn(catalog: str, schema: str) -> str:
    return f"{catalog}.{schema}"


def normalize(value: str | None) -> str:
    text = (value or "").lower().replace("®", "")
    return re.sub(r"\s+", " ", text).strip()


def _boundary_pattern(name: str) -> re.Pattern[str]:
    escaped = re.escape(name)
    return re.compile(rf"(?:^|[^a-z0-9]){escaped}(?=$|[^a-z0-9])", re.IGNORECASE)


def find_mentions(text: str, catalogue: list[dict[str, Any]]) -> list[dict[str, Any]]:
    haystack = normalize(text)
    found: list[dict[str, Any]] = []
    by_length = sorted(catalogue, key=lambda p: len(normalize(p.get("name"))), reverse=True)

    for product in by_length:
        name = normalize(product.get("name"))
        if len(name) < 3:
            continue
        if len(name) < 4 and name not in SHORT_CODES:
            continue
        match = _boundary_pattern(name).search(haystack)
        if not match:
            continue
        start = match.start() + len(match.group(0)) - len(name)
        end = start + len(name)
        brand_nearby = "alfa laval" in haystack[max(0, start - 80) : start]
        if name in GENERIC_NAMES and not brand_nearby:
            continue
        if any(start >= item["start"] and end <= item["end"] for item in found):
            continue
        found.append({"product": product, "start": start, "end": end})

    found.sort(key=lambda item: item["start"])
    return [item["product"] for item in found[:6]]


def http_get_json(url: str) -> Any:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        body = resp.read().decode("utf-8", errors="replace")
        if resp.status >= 400:
            raise RuntimeError(f"HTTP {resp.status}: {body[:200]}")
        return json.loads(body)


def fetch_reddit_posts(query: str, limit: int) -> tuple[list[dict[str, Any]], str]:
    reddit_url = (
        "https://www.reddit.com/search.json"
        f"?q={urllib.parse.quote(query)}&sort=new&t=year&limit={limit}"
    )
    try:
        payload = http_get_json(reddit_url)
        children = payload.get("data", {}).get("children")
        if not isinstance(children, list):
            raise RuntimeError("Reddit search returned no post list.")
        posts = [child.get("data") for child in children if isinstance(child, dict)]
        return [p for p in posts if p], "reddit-search.json"
    except Exception as reddit_error:  # noqa: BLE001
        print(f"Reddit public JSON failed: {reddit_error}")
        print("Falling back to Pullpush archive.")
        pullpush_url = (
            "https://api.pullpush.io/reddit/search/submission/"
            f"?q={urllib.parse.quote(query)}&size={limit}&sort=desc&sort_type=created_utc"
        )
        payload = http_get_json(pullpush_url)
        rows = payload if isinstance(payload, list) else payload.get("data")
        if not isinstance(rows, list):
            raise RuntimeError("Pullpush returned no post list.") from reddit_error
        return rows, "pullpush"


def posts_to_pages(posts: list[dict[str, Any]], fetched_at: str) -> list[dict[str, Any]]:
    pages: list[dict[str, Any]] = []
    seen: set[str] = set()
    for post in posts:
        title = str(post.get("title") or "").strip()
        if not title:
            continue
        raw_id = post.get("id") or post.get("name")
        if not raw_id:
            continue
        page_id = f"reddit-{str(raw_id).replace('t3_', '')}"
        if page_id in seen:
            continue
        seen.add(page_id)

        selftext = str(post.get("selftext") or "").strip()
        if selftext and selftext not in {"[removed]", "[deleted]"}:
            text = f"{title}\n\n{selftext}"
        else:
            text = title
        if len(text) > TEXT_MAX:
            text = re.sub(r"\s+\S*$", "", text[:TEXT_MAX]) + "…"

        permalink = str(post.get("permalink") or "")
        if permalink.startswith("http"):
            url = permalink
        elif permalink:
            url = f"https://www.reddit.com{permalink}"
        else:
            url = "https://www.reddit.com/"

        pages.append(
            {
                "id": page_id,
                "origin": "live",
                "channel": "social",
                "source_type": "Reddit post",
                "speaker": "social",
                "country": "Worldwide",
                "site": "reddit.com",
                "title": title,
                "url": url,
                "fetched_at": fetched_at,
                "text": text,
                "colors": [],
                "logo_present": False,
                "logo_stretched": False,
                "logo_color": "",
                "logo_lockup": "missing",
                "logo_image": "",
                "logo_ground": "",
                "logo_image_label": "",
            }
        )
    return pages


def page_row_to_page_json(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id"),
        "origin": row.get("origin"),
        "channel": row.get("channel"),
        "sourceType": row.get("source_type") or row.get("sourceType"),
        "speaker": row.get("speaker"),
        "country": row.get("country"),
        "site": row.get("site"),
        "title": row.get("title"),
        "url": row.get("url"),
        "fetchedAt": row.get("fetched_at") or row.get("fetchedAt"),
        "text": row.get("text"),
        "colors": row.get("colors") or [],
        "logo": {
            "present": bool(row.get("logo_present")),
            "stretched": bool(row.get("logo_stretched")),
            "color": row.get("logo_color") or "",
            "lockup": row.get("logo_lockup") or "missing",
            "image": row.get("logo_image") or "",
            "ground": row.get("logo_ground") or "",
            "imageLabel": row.get("logo_image_label") or "",
        },
    }


def claims_in(text: str, book: dict[str, Any]) -> list[str]:
    found: list[str] = []
    for match in CLAIM_NUMBER_RE.finditer(text or ""):
        found.append(re.sub(r"\s+", " ", match.group(0)).strip())
    lower = (text or "").lower()
    for phrase in (book.get("claims") or {}).get("phrases") or []:
        if phrase in lower:
            found.append(phrase)
    # unique preserve order
    out: list[str] = []
    seen: set[str] = set()
    for item in found:
        if item not in seen:
            seen.add(item)
            out.append(item)
    return out


def is_social(page: dict[str, Any]) -> bool:
    return page.get("speaker") == "social" or page.get("channel") == "social"


def verdict_for(flags: list[dict[str, Any]]) -> str:
    if any(flag.get("severity") == "high" for flag in flags):
        return "mismatch"
    if flags:
        return "review"
    return "on-brand"


def _claim_overlap_score(claim_norm: str, snippet: str) -> int:
    tokens = [token for token in claim_norm.split() if token]
    if not tokens:
        return 0
    return sum(1 for token in tokens if token in snippet)


def _ground_claim(claim_norm: str, products: list[dict[str, Any]]) -> dict[str, str]:
    best = products[0]
    best_score = -1
    for product in products:
        snippet = normalize(
            f"{product.get('words') or ''} {product.get('blurb') or ''} {product.get('headline') or ''}"
        )
        score = _claim_overlap_score(claim_norm, snippet)
        if score > best_score:
            best_score = score
            best = product
    hub_text = best.get("words") or best.get("blurb") or best.get("headline") or ""
    hub_snippet = re.sub(r"\s+", " ", hub_text).strip()
    if len(hub_snippet) > 160:
        hub_snippet = re.sub(r"\s+\S*$", "", hub_snippet[:160]) + "…"
    return {
        "productId": str(best.get("id") or best.get("url") or best.get("name") or ""),
        "productName": str(best.get("name") or "the catalogue"),
        "hubSnippet": hub_snippet,
    }


def check_claims(
    page: dict[str, Any],
    products: list[dict[str, Any]],
    authentic: str,
    book: dict[str, Any],
) -> dict[str, Any]:
    flags: list[dict[str, Any]] = []
    if not products:
        if is_social(page):
            return {
                "id": "claims",
                "label": "Claims",
                "applicable": False,
                "flags": flags,
                "pass": (
                    "Brand Agent: no product from the Brand Hub was named. "
                    "On social, only language is checked until a product is named."
                ),
            }
        flags.append(
            {
                "severity": "high",
                "checkId": "claims",
                "detail": "Brand Agent: this page does not name a product the Brand Hub holds.",
            }
        )
        return {"id": "claims", "label": "Claims", "applicable": True, "flags": flags}

    for claim in claims_in(page.get("text") or "", book):
        claim_norm = normalize(claim)
        if claim_norm in authentic:
            continue
        grounded = _ground_claim(claim_norm, products)
        flags.append(
            {
                "severity": "high",
                "checkId": "claims",
                "productId": grounded["productId"],
                "productName": grounded["productName"],
                "hubSnippet": grounded["hubSnippet"],
                "claim": claim,
                "detail": (
                    f"Brand Agent: “{claim}” is not in the Brand Hub entry "
                    f"for {grounded['productName']}."
                ),
            }
        )
    return {"id": "claims", "label": "Claims", "applicable": True, "flags": flags}


def check_logo(page: dict[str, Any], book: dict[str, Any]) -> dict[str, Any]:
    if is_social(page):
        return {
            "id": "logo",
            "label": "Logo",
            "applicable": False,
            "flags": [],
            "pass": (
                "Brand Agent: social text is not checked for logo. "
                "Logo facts are not collected from Reddit."
            ),
        }
    return {"id": "logo", "label": "Logo", "applicable": True, "flags": [], "pass": "Matches"}


def check_colors(page: dict[str, Any], book: dict[str, Any]) -> dict[str, Any]:
    if is_social(page):
        return {
            "id": "color",
            "label": "Color",
            "applicable": False,
            "flags": [],
            "pass": (
                "Brand Agent: social text is not checked for colour. "
                "Colour is checked on Alfa Laval pages and on the logo when shown."
            ),
        }
    return {"id": "color", "label": "Color", "applicable": True, "flags": [], "pass": "Matches"}


def _theme_hint(voice: dict[str, Any]) -> str:
    themes = voice.get("themes") or []
    if not themes:
        return "efficiency, reliability, and uptime"
    if len(themes) == 1:
        return themes[0]
    if len(themes) == 2:
        return f"{themes[0]} and {themes[1]}"
    return f"{', '.join(themes[:-1])}, and {themes[-1]}"


def check_language(
    page: dict[str, Any], authentic: str, book: dict[str, Any]
) -> dict[str, Any]:
    flags: list[dict[str, Any]] = []
    lower = normalize(page.get("text"))
    voice = book.get("voice") or {}
    for word in voice.get("hypeWords") or []:
        if word in lower and word not in authentic:
            flags.append(
                {
                    "severity": "low",
                    "checkId": "language",
                    "detail": (
                        f"Brand Agent: “{word}” is not how the Brand Hub writes about this product."
                    ),
                }
            )
    for pattern in voice.get("forbiddenPatterns") or []:
        needle = normalize(pattern)
        if not needle:
            continue
        if needle in lower and needle not in authentic:
            flags.append(
                {
                    "severity": "low",
                    "checkId": "language",
                    "detail": (
                        f"Brand Agent: “{pattern}” breaks the Brand Hub voice. "
                        f"Prefer concrete terms about {_theme_hint(voice)}."
                    ),
                }
            )
    return {"id": "language", "label": "Language", "applicable": True, "flags": flags}


def analyze_page(
    page: dict[str, Any], catalogue: list[dict[str, Any]], book: dict[str, Any]
) -> dict[str, Any]:
    products = find_mentions(page.get("text") or "", catalogue)
    authentic = normalize(
        " \n ".join(
            f"{p.get('words') or ''} {p.get('blurb') or ''} {p.get('headline') or ''}"
            for p in products
        )
    )
    checks = [
        check_claims(page, products, authentic, book),
        check_logo(page, book),
        check_colors(page, book),
        check_language(page, authentic, book),
    ]
    flags = [flag for check in checks for flag in check.get("flags") or []]
    verdict = verdict_for(flags)
    return {
        "page": page,
        "products": products,
        "checks": checks,
        "flags": flags,
        "verdict": verdict,
        "judgment": {
            "status": "stand-in",
            "label": "Brand Agent",
            "note": "Stand-in social judge on Databricks Job until Brand Agent / ai_query connects.",
            "verdict": verdict,
            "reasons": [flag.get("detail") for flag in flags if flag.get("detail")],
        },
    }


def today_iso() -> str:
    return date.today().isoformat()


def sql_string(value: str) -> str:
    return "'" + value.replace("\\", "\\\\").replace("'", "''") + "'"

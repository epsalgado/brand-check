#!/usr/bin/env python3
"""Fixture checks for social/competitor xlsx column aliases."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

from import_social_xlsx import first_value, parse_count, row_to_page  # noqa: E402


class ImportSocialXlsxTests(unittest.TestCase):
    def test_body_and_date_aliases(self):
        self.assertEqual(
            first_value(
                {"Extracted Post Content": "hello", "Full Post Text / Extracted Content": ""},
                ("Full Post Text / Extracted Content", "Extracted Post Content", "Post Content / Extracted Text"),
            ),
            "hello",
        )
        self.assertEqual(
            first_value(
                {"Post Date Evidence": "2026-10-07", "Post Date": ""},
                ("Post Date", "Post Date Evidence"),
            ),
            "2026-10-07",
        )

    def test_parse_count(self):
        self.assertEqual(parse_count("26"), 26)
        self.assertEqual(parse_count("1,234"), 1234)
        self.assertEqual(parse_count(""), 0)

    def test_danfoss_row_maps_brand_engagement_topic(self):
        page = row_to_page(
            {
                "Record ID": "1",
                "Platform": "Facebook",
                "Post Title": "Danfoss maritime",
                "Post URL": "https://www.facebook.com/danfoss/posts/1",
                "Extracted Post Content": "Electrification improves efficiency.",
                "Post Date": "2026-09-03",
                "Likes / Reactions": "26",
                "Comments": "1",
                "Topic / Theme": "Energy efficiency; Electrification",
            },
            "danfoss",
        )
        self.assertIsNotNone(page)
        assert page is not None
        self.assertEqual(page["brand"], "danfoss")
        self.assertEqual(page["id"], "social-danfoss-1")
        self.assertEqual(page["engagement"]["likes"], 26)
        self.assertEqual(page["engagement"]["comments"], 1)
        self.assertEqual(page["topic"], "Energy efficiency; Electrification")
        self.assertIn("Electrification improves efficiency", page["text"])

    def test_gea_body_and_date_aliases(self):
        page = row_to_page(
            {
                "Record ID": "GEA-001",
                "Platform": "Facebook",
                "Post Title": "GEA Farming",
                "Post URL": "https://www.facebook.com/GEAFarming/posts/1",
                "Post Content / Extracted Text": "Dairy farming update.",
                "Post Date Evidence": "2026-10-07",
                "Likes / Reactions": "50",
                "Comments": "0",
                "Topic / Theme": "dairy farming / agriculture",
            },
            "gea",
        )
        self.assertIsNotNone(page)
        assert page is not None
        self.assertEqual(page["brand"], "gea")
        self.assertEqual(page["fetchedAt"], "2026-10-07")
        self.assertIn("Dairy farming update", page["text"])


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""Fixture checks for social/competitor xlsx column aliases."""

from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "import-social-xlsx.py"


def load_module():
    spec = importlib.util.spec_from_file_location("import_social_xlsx", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


mod = load_module()


class ImportSocialXlsxTests(unittest.TestCase):
    def test_body_and_date_aliases(self):
        self.assertEqual(
            mod.first_value(
                {"Extracted Post Content": "hello", "Full Post Text / Extracted Content": ""},
                ("Full Post Text / Extracted Content", "Extracted Post Content", "Post Content / Extracted Text"),
            ),
            "hello",
        )
        self.assertEqual(
            mod.first_value(
                {"Post Date Evidence": "2026-10-07", "Post Date": ""},
                ("Post Date", "Post Date Evidence"),
            ),
            "2026-10-07",
        )

    def test_parse_count(self):
        self.assertEqual(mod.parse_count("26"), 26)
        self.assertEqual(mod.parse_count("1,234"), 1234)
        self.assertEqual(mod.parse_count(""), 0)

    def test_danfoss_row_maps_brand_engagement_topic(self):
        page = mod.row_to_page(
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
        page = mod.row_to_page(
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

    def test_rejects_mock_and_google_search_urls(self):
        self.assertIsNone(
            mod.row_to_page(
                {
                    "Record ID": "x",
                    "Platform": "LinkedIn",
                    "Post Title": "Sample",
                    "Post URL": "https://example.com/sample",
                    "Full Post Text / Extracted Content": "text",
                    "Post Date": "2026-10-01",
                },
                "alfa-laval",
            )
        )
        self.assertIsNone(
            mod.row_to_page(
                {
                    "Record ID": "y",
                    "Platform": "LinkedIn",
                    "Post Title": "Candidate",
                    "Post URL": "https://www.google.com/search?q=Alfa+Laval+social+media+post+30",
                    "Full Post Text / Extracted Content": "text",
                    "Post Date": "2026-10-01",
                },
                "alfa-laval",
            )
        )


if __name__ == "__main__":
    unittest.main()

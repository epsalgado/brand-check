# Databricks notebook source
# Task 2: stand-in social Brand Agent → MERGE findings (preserve opened_at/status).

# COMMAND ----------

# MAGIC %run ./brand_common

# COMMAND ----------

from pyspark.sql.types import IntegerType, StringType, StructField, StructType

catalog = widget_str("catalog", "team_alfa_laval_kim")
schema = widget_str("schema", "brand_monitor")
fqn = schema_fqn(catalog, schema)
pages_table = f"{fqn}.pages"
guidelines_table = f"{fqn}.guidelines"
products_table = f"{fqn}.hub_products"
findings_table = f"{fqn}.findings"
detected_at = today_iso()

guide_rows = spark.sql(
    f"SELECT payload FROM {guidelines_table} WHERE id = 'brand-book' LIMIT 1"
).collect()
if not guide_rows:
    raise RuntimeError(f"No brand-book row in {guidelines_table}")
book = json.loads(guide_rows[0]["payload"])

catalogue = [row.asDict(recursive=True) for row in spark.table(products_table).collect()]

page_rows = spark.sql(
    f"""
SELECT id, origin, channel, source_type, speaker, country, site, title, url, fetched_at, text,
       colors, logo_present, logo_stretched, logo_color, logo_lockup, logo_image, logo_ground, logo_image_label
FROM {pages_table}
WHERE speaker = 'social' OR channel = 'social' OR id LIKE 'reddit-%'
"""
).collect()

finding_rows = []
for row in page_rows:
    data = row.asDict(recursive=True)
    page = page_row_to_page_json(data)
    report = analyze_page(page, catalogue, book)
    flags = report["flags"]
    finding_rows.append(
        {
            "page_id": page["id"],
            "title": page.get("title") or "",
            "verdict": report["verdict"],
            "flag_count": len(flags),
            "first_reason": (flags[0].get("detail") if flags else "") or "",
            "page_url": page.get("url") or "",
            "speaker": page.get("speaker") or "",
            "country": page.get("country") or "",
            "detected_at": detected_at,
            "opened_at": None,
            "status": "new",
            "page_json": json.dumps(page, ensure_ascii=False),
            "checks_json": json.dumps(report["checks"], ensure_ascii=False),
            "flags_json": json.dumps(flags, ensure_ascii=False),
            "products_json": json.dumps(report["products"], ensure_ascii=False),
            "judgment_json": json.dumps(report["judgment"], ensure_ascii=False),
        }
    )

print(f"Judged {len(finding_rows)} social pages")

if not finding_rows:
    dbutils.notebook.exit(json.dumps({"ok": True, "findings": 0}))

finding_schema = StructType(
    [
        StructField("page_id", StringType(), False),
        StructField("title", StringType(), True),
        StructField("verdict", StringType(), True),
        StructField("flag_count", IntegerType(), True),
        StructField("first_reason", StringType(), True),
        StructField("page_url", StringType(), True),
        StructField("speaker", StringType(), True),
        StructField("country", StringType(), True),
        StructField("detected_at", StringType(), True),
        StructField("opened_at", StringType(), True),
        StructField("status", StringType(), True),
        StructField("page_json", StringType(), True),
        StructField("checks_json", StringType(), True),
        StructField("flags_json", StringType(), True),
        StructField("products_json", StringType(), True),
        StructField("judgment_json", StringType(), True),
    ]
)

spark.createDataFrame(finding_rows, schema=finding_schema).createOrReplaceTempView(
    "social_findings_incoming"
)

# Preserve opened_at and status when the finding was already opened.
spark.sql(
    f"""
MERGE INTO {findings_table} AS t
USING social_findings_incoming AS s
ON t.page_id = s.page_id
WHEN MATCHED THEN UPDATE SET
  title = s.title,
  verdict = s.verdict,
  flag_count = s.flag_count,
  first_reason = s.first_reason,
  page_url = s.page_url,
  speaker = s.speaker,
  country = s.country,
  detected_at = s.detected_at,
  page_json = s.page_json,
  checks_json = s.checks_json,
  flags_json = s.flags_json,
  products_json = s.products_json,
  judgment_json = s.judgment_json,
  status = CASE
    WHEN t.opened_at IS NOT NULL AND t.opened_at <> '' THEN t.status
    ELSE s.status
  END
WHEN NOT MATCHED THEN INSERT (
  page_id, title, verdict, flag_count, first_reason, page_url, speaker, country,
  detected_at, opened_at, status, page_json, checks_json, flags_json, products_json, judgment_json
) VALUES (
  s.page_id, s.title, s.verdict, s.flag_count, s.first_reason, s.page_url, s.speaker, s.country,
  s.detected_at, s.opened_at, s.status, s.page_json, s.checks_json, s.flags_json, s.products_json, s.judgment_json
)
"""
)

count_row = spark.sql(
    f"SELECT COUNT(*) AS n FROM {findings_table} WHERE page_id LIKE 'reddit-%'"
).collect()[0]
print(f"findings reddit-* count: {count_row['n']}")
dbutils.notebook.exit(
    json.dumps(
        {
            "ok": True,
            "findings": len(finding_rows),
            "reddit_findings": int(count_row["n"]),
        }
    )
)

# Databricks notebook source
# Task 1: fetch Alfa Laval Reddit posts and MERGE into brand_monitor.pages.

# COMMAND ----------

# MAGIC %run ./brand_common

# COMMAND ----------

from pyspark.sql.types import (
    ArrayType,
    BooleanType,
    StringType,
    StructField,
    StructType,
)

catalog = widget_str("catalog", "team_alfa_laval_kim")
schema = widget_str("schema", "brand_monitor")
query = widget_str("query", DEFAULT_QUERY)
limit = int(widget_str("limit", str(DEFAULT_LIMIT)))

fqn = schema_fqn(catalog, schema)
pages_table = f"{fqn}.pages"
fetched_at = today_iso()

posts, source = fetch_reddit_posts(query, limit)
pages = posts_to_pages(posts, fetched_at)
print(f"Collected {len(pages)} Reddit posts via {source} (query={query})")

if not pages:
    dbutils.notebook.exit(json.dumps({"ok": True, "pages": 0, "source": source}))

page_schema = StructType(
    [
        StructField("id", StringType(), False),
        StructField("origin", StringType(), True),
        StructField("channel", StringType(), True),
        StructField("source_type", StringType(), True),
        StructField("speaker", StringType(), True),
        StructField("country", StringType(), True),
        StructField("site", StringType(), True),
        StructField("title", StringType(), True),
        StructField("url", StringType(), True),
        StructField("fetched_at", StringType(), True),
        StructField("text", StringType(), True),
        StructField("colors", ArrayType(StringType()), True),
        StructField("logo_present", BooleanType(), True),
        StructField("logo_stretched", BooleanType(), True),
        StructField("logo_color", StringType(), True),
        StructField("logo_lockup", StringType(), True),
        StructField("logo_image", StringType(), True),
        StructField("logo_ground", StringType(), True),
        StructField("logo_image_label", StringType(), True),
    ]
)

spark.createDataFrame(pages, schema=page_schema).createOrReplaceTempView(
    "reddit_pages_incoming"
)

spark.sql(
    f"""
MERGE INTO {pages_table} AS t
USING reddit_pages_incoming AS s
ON t.id = s.id
WHEN MATCHED THEN UPDATE SET
  origin = s.origin,
  channel = s.channel,
  source_type = s.source_type,
  speaker = s.speaker,
  country = s.country,
  site = s.site,
  title = s.title,
  url = s.url,
  fetched_at = s.fetched_at,
  text = s.text,
  colors = s.colors,
  logo_present = s.logo_present,
  logo_stretched = s.logo_stretched,
  logo_color = s.logo_color,
  logo_lockup = s.logo_lockup,
  logo_image = s.logo_image,
  logo_ground = s.logo_ground,
  logo_image_label = s.logo_image_label
WHEN NOT MATCHED THEN INSERT (
  id, origin, channel, source_type, speaker, country, site, title, url, fetched_at, text,
  colors, logo_present, logo_stretched, logo_color, logo_lockup, logo_image, logo_ground, logo_image_label
) VALUES (
  s.id, s.origin, s.channel, s.source_type, s.speaker, s.country, s.site, s.title, s.url, s.fetched_at, s.text,
  s.colors, s.logo_present, s.logo_stretched, s.logo_color, s.logo_lockup, s.logo_image, s.logo_ground, s.logo_image_label
)
"""
)

count_row = spark.sql(
    f"SELECT COUNT(*) AS n FROM {pages_table} WHERE id LIKE 'reddit-%'"
).collect()[0]
print(f"pages reddit-* count: {count_row['n']}")
dbutils.notebook.exit(
    json.dumps(
        {
            "ok": True,
            "pages": len(pages),
            "source": source,
            "fetched_at": fetched_at,
            "reddit_rows": int(count_row["n"]),
        }
    )
)

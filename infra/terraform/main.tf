# Existing Diggibyte catalog (no CREATE CATALOG privilege on this metastore).
data "databricks_catalog" "target" {
  name = var.catalog_name
}

resource "databricks_schema" "brand_monitor" {
  catalog_name = data.databricks_catalog.target.id
  name         = var.schema_name
  comment      = "Collected pages, hub products, and stand-in brand guidelines."
  properties = {
    purpose = "brand-monitor"
  }
}

resource "databricks_volume" "assets" {
  name         = var.volume_name
  catalog_name = data.databricks_catalog.target.name
  schema_name  = databricks_schema.brand_monitor.name
  volume_type  = "MANAGED"
  comment      = "Brand Hub logo, found logo examples, and staged seed JSON."
}

locals {
  catalog_name = data.databricks_catalog.target.name
  warehouse_id = var.warehouse_id != "" ? var.warehouse_id : null
}

resource "databricks_sql_table" "hub_products" {
  name               = "hub_products"
  catalog_name       = local.catalog_name
  schema_name        = databricks_schema.brand_monitor.name
  table_type         = "MANAGED"
  data_source_format = "DELTA"
  warehouse_id       = local.warehouse_id
  comment            = "Product catalogue stand-in from data/products.json (375 pages)."

  column {
    name = "name"
    type = "string"
  }
  column {
    name = "group"
    type = "string"
  }
  column {
    name = "url"
    type = "string"
  }
  column {
    name = "headline"
    type = "string"
  }
  column {
    name = "blurb"
    type = "string"
  }
  column {
    name = "words"
    type = "string"
  }
}

resource "databricks_sql_table" "pages" {
  name               = "pages"
  catalog_name       = local.catalog_name
  schema_name        = databricks_schema.brand_monitor.name
  table_type         = "MANAGED"
  data_source_format = "DELTA"
  warehouse_id       = local.warehouse_id
  comment            = "Collected pages from data/sources.json (and later reddit-live)."

  column {
    name = "id"
    type = "string"
  }
  column {
    name = "origin"
    type = "string"
  }
  column {
    name = "channel"
    type = "string"
  }
  column {
    name    = "source_type"
    type    = "string"
    comment = "JSON field sourceType"
  }
  column {
    name = "speaker"
    type = "string"
  }
  column {
    name = "country"
    type = "string"
  }
  column {
    name = "site"
    type = "string"
  }
  column {
    name = "title"
    type = "string"
  }
  column {
    name = "url"
    type = "string"
  }
  column {
    name = "fetched_at"
    type = "string"
  }
  column {
    name = "text"
    type = "string"
  }
  column {
    name = "colors"
    type = "array<string>"
  }
  column {
    name = "logo_present"
    type = "boolean"
  }
  column {
    name = "logo_stretched"
    type = "boolean"
  }
  column {
    name = "logo_color"
    type = "string"
  }
  column {
    name = "logo_lockup"
    type = "string"
  }
  column {
    name = "logo_image"
    type = "string"
  }
  column {
    name = "logo_ground"
    type = "string"
  }
  column {
    name = "logo_image_label"
    type = "string"
  }
}

resource "databricks_sql_table" "guidelines" {
  name               = "guidelines"
  catalog_name       = local.catalog_name
  schema_name        = databricks_schema.brand_monitor.name
  table_type         = "MANAGED"
  data_source_format = "DELTA"
  warehouse_id       = local.warehouse_id
  comment            = "Stand-in brand book from data/brand-book.json (single document row)."

  column {
    name    = "id"
    type    = "string"
    comment = "Always brand-book for the seed load"
  }
  column {
    name = "title"
    type = "string"
  }
  column {
    name = "status"
    type = "string"
  }
  column {
    name = "note"
    type = "string"
  }
  column {
    name = "color_tolerance"
    type = "int"
  }
  column {
    name    = "payload"
    type    = "string"
    comment = "Full brand-book.json as a JSON string"
  }
}

resource "databricks_sql_table" "findings" {
  name               = "findings"
  catalog_name       = local.catalog_name
  schema_name        = databricks_schema.brand_monitor.name
  table_type         = "MANAGED"
  data_source_format = "DELTA"
  warehouse_id       = local.warehouse_id
  comment            = "Gold findings from Brand Agent (stand-in or model job). Dashboard and alerts read this."

  column {
    name = "page_id"
    type = "string"
  }
  column {
    name = "title"
    type = "string"
  }
  column {
    name = "verdict"
    type = "string"
  }
  column {
    name = "flag_count"
    type = "int"
  }
  column {
    name = "first_reason"
    type = "string"
  }
  column {
    name = "page_url"
    type = "string"
  }
  column {
    name = "speaker"
    type = "string"
  }
  column {
    name = "country"
    type = "string"
  }
  column {
    name = "detected_at"
    type = "string"
  }
  column {
    name = "opened_at"
    type = "string"
  }
  column {
    name = "status"
    type = "string"
  }
  column {
    name    = "page_json"
    type    = "string"
    comment = "Full collected page object as JSON for the dashboard"
  }
  column {
    name    = "checks_json"
    type    = "string"
    comment = "Checks array as JSON"
  }
  column {
    name    = "flags_json"
    type    = "string"
    comment = "Flags array as JSON"
  }
  column {
    name    = "products_json"
    type    = "string"
    comment = "Matched products as JSON"
  }
  column {
    name    = "judgment_json"
    type    = "string"
    comment = "Judgment envelope as JSON"
  }
}

# Placeholder: grant schema access once the workspace group names are known.
# resource "databricks_grants" "brand_monitor" {
#   schema = databricks_schema.brand_monitor.id
#   grant {
#     principal  = "brand-check-users"
#     privileges = ["USE_SCHEMA", "SELECT", "MODIFY", "READ_VOLUME", "WRITE_VOLUME"]
#   }
# }

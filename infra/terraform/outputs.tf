output "catalog_name" {
  value       = data.databricks_catalog.target.name
  description = "Existing Unity Catalog catalog used for brand-check seed data."
}

output "schema_name" {
  value       = databricks_schema.brand_monitor.name
  description = "Schema name under the catalog."
}

output "schema_fqn" {
  value       = "${data.databricks_catalog.target.name}.${databricks_schema.brand_monitor.name}"
  description = "Fully qualified schema (catalog.schema)."
}

output "volume_name" {
  value       = databricks_volume.assets.name
  description = "Managed volume name."
}

output "volume_path" {
  value       = "/Volumes/${data.databricks_catalog.target.name}/${databricks_schema.brand_monitor.name}/${databricks_volume.assets.name}"
  description = "UC volume path for assets and staged seed files."
}

output "hub_products_table" {
  value       = databricks_sql_table.hub_products.id
  description = "FQN of hub_products table."
}

output "pages_table" {
  value       = databricks_sql_table.pages.id
  description = "FQN of pages table."
}

output "guidelines_table" {
  value       = databricks_sql_table.guidelines.id
  description = "FQN of guidelines table."
}

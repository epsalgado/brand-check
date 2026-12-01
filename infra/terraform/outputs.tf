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

output "findings_table" {
  value       = databricks_sql_table.findings.id
  description = "FQN of findings table."
}

output "reddit_job_id" {
  value       = databricks_job.reddit_brand.id
  description = "Databricks Job id for Reddit collect + social judge."
}

output "reddit_job_url" {
  value       = databricks_job.reddit_brand.url
  description = "Jobs UI URL for brand-monitor-reddit."
}

output "workspace_app_path" {
  value       = var.workspace_app_path
  description = "Hackathon team folder for Databricks App source (not personal Users)."
}

output "reddit_jobs_path" {
  value       = local.jobs_root
  description = "Hackathon team folder with Reddit Job notebooks."
}

output "genie_agent_id" {
  value       = databricks_genie_agent.brand_monitor.genie_agent_id
  description = "Genie agent / space ID for DATABRICKS_GENIE_SPACE_ID (app Conversation API)."
}

output "genie_agent_path" {
  value       = databricks_genie_agent.brand_monitor.effective_parent_path
  description = "Workspace folder that contains the Brand Monitor Genie agent."
}

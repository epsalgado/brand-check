# Auth via env (do not commit tokens):
#   DATABRICKS_HOST         — workspace URL (e.g. https://diggibyte.databricks.com)
#   DATABRICKS_TOKEN        — personal access token or SP token
#   DATABRICKS_WORKSPACE_ID — required for unified hosts (o= value in the workspace URL)
#
# PAT scopes: sql + Unity Catalog for tables; files for volume uploads;
# jobs to create/run brand-monitor-reddit; apps for Databricks Apps deploy.
# Or set values in terraform.tfvars (gitignored).

provider "databricks" {
  host         = var.databricks_host != "" ? var.databricks_host : null
  token        = var.databricks_token != "" ? var.databricks_token : null
  workspace_id = var.databricks_workspace_id != "" ? var.databricks_workspace_id : null
}

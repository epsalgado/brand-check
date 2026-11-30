variable "databricks_host" {
  type        = string
  description = "Workspace URL. Leave empty to use DATABRICKS_HOST."
  default     = ""
  sensitive   = true
}

variable "databricks_token" {
  type        = string
  description = "PAT or service principal token. Leave empty to use DATABRICKS_TOKEN."
  default     = ""
  sensitive   = true
}

variable "databricks_workspace_id" {
  type        = string
  description = "Workspace ID (o= in the browser URL). Required for unified hosts like diggibyte.databricks.com. Leave empty to use DATABRICKS_WORKSPACE_ID."
  default     = ""
}

variable "catalog_name" {
  type        = string
  description = "Existing Unity Catalog catalog to deploy into (Diggibyte: team_alfa_laval_kim)."
  default     = "team_alfa_laval_kim"
}

variable "schema_name" {
  type        = string
  description = "Schema under the catalog (README: brand_monitor)."
  default     = "brand_monitor"
}

variable "volume_name" {
  type        = string
  description = "Managed volume for logo assets and staged seed JSON."
  default     = "assets"
}

variable "warehouse_id" {
  type        = string
  description = "Optional SQL warehouse ID used when creating managed tables. Leave empty to let the provider use its auto cluster."
  default     = ""
}

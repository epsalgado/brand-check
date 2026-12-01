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

variable "workspace_app_path" {
  type        = string
  description = "Diggibyte Hackathon team folder for app source (not a personal /Users path)."
  default     = "/Hackathon/Teams/team-alfa-laval-kim/brand-check"
}

variable "jobs_workspace_path" {
  type        = string
  description = "Workspace folder for Reddit Job notebooks. Empty = {workspace_app_path}/lakeflow-reddit (not the imported repo /jobs tree)."
  default     = ""
}

variable "reddit_job_name" {
  type        = string
  description = "Databricks Job name for Reddit collect + social judge."
  default     = "brand-monitor-reddit"
}

variable "reddit_job_cron" {
  type        = string
  description = "Quartz cron for the Reddit Job (default daily 08:00)."
  default     = "0 0 8 * * ?"
}

variable "reddit_job_timezone" {
  type        = string
  description = "Timezone for the Reddit Job schedule."
  default     = "Europe/Stockholm"
}

variable "reddit_job_pause_status" {
  type        = string
  description = "UNPAUSED or PAUSED for the Reddit Job schedule."
  default     = "UNPAUSED"
}

variable "reddit_query" {
  type        = string
  description = "Reddit search query passed to the collect task."
  default     = "\"Alfa Laval\""
}

variable "reddit_limit" {
  type        = number
  description = "Max Reddit posts to collect per run."
  default     = 25
}

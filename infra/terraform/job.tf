# Production Reddit collect → social brand judge Job (serverless notebook tasks).
# Notebooks live under the Diggibyte Hackathon team folder (not /Users/<person>).

locals {
  # Keep notebooks out of imported repo trees (FILE vs NOTEBOOK type clashes).
  jobs_root = var.jobs_workspace_path != "" ? var.jobs_workspace_path : "${var.workspace_app_path}/lakeflow-reddit"
  job_parameters = {
    catalog = local.catalog_name
    schema  = databricks_schema.brand_monitor.name
    query   = var.reddit_query
    limit   = tostring(var.reddit_limit)
  }
}

resource "databricks_directory" "jobs" {
  path = local.jobs_root
}

resource "databricks_notebook" "brand_common" {
  path     = "${databricks_directory.jobs.path}/brand_common"
  language = "PYTHON"
  source   = "${path.module}/../databricks/jobs/brand_common.py"
}

resource "databricks_notebook" "collect_reddit" {
  path     = "${databricks_directory.jobs.path}/collect_reddit"
  language = "PYTHON"
  source   = "${path.module}/../databricks/jobs/collect_reddit.py"

  depends_on = [databricks_notebook.brand_common]
}

resource "databricks_notebook" "judge_social" {
  path     = "${databricks_directory.jobs.path}/judge_social"
  language = "PYTHON"
  source   = "${path.module}/../databricks/jobs/judge_social.py"

  depends_on = [databricks_notebook.brand_common]
}

resource "databricks_job" "reddit_brand" {
  name        = var.reddit_job_name
  description = "Daily Reddit collect for Alfa Laval, MERGE into pages, stand-in social Brand Agent MERGE into findings."
  max_concurrent_runs = 1

  task {
    task_key = "collect_reddit"

    notebook_task {
      notebook_path = databricks_notebook.collect_reddit.path
      source        = "WORKSPACE"
      base_parameters = local.job_parameters
    }
  }

  task {
    task_key = "judge_social"

    depends_on {
      task_key = "collect_reddit"
    }

    notebook_task {
      notebook_path = databricks_notebook.judge_social.path
      source        = "WORKSPACE"
      base_parameters = {
        catalog = local.catalog_name
        schema  = databricks_schema.brand_monitor.name
      }
    }
  }

  schedule {
    quartz_cron_expression = var.reddit_job_cron
    timezone_id            = var.reddit_job_timezone
    pause_status           = var.reddit_job_pause_status
  }

  tags = {
    purpose = "brand-monitor"
    feed    = "reddit"
  }

  depends_on = [
    databricks_sql_table.pages,
    databricks_sql_table.findings,
    databricks_sql_table.guidelines,
    databricks_sql_table.hub_products,
  ]
}

# Genie agent for brand_monitor findings + pages (Conversation API / app Genie panel).
# Requires a Pro or Serverless SQL warehouse and Databricks Assistant enabled.

locals {
  genie_warehouse_id = var.warehouse_id != "" ? var.warehouse_id : "cd6a84402b391d2d"
  genie_parent_path  = "${var.workspace_app_path}/genie"
  findings_fqn       = "${local.catalog_name}.${databricks_schema.brand_monitor.name}.findings"
  pages_fqn          = "${local.catalog_name}.${databricks_schema.brand_monitor.name}.pages"
}

resource "databricks_directory" "genie" {
  path = local.genie_parent_path
}

resource "databricks_genie_agent" "brand_monitor" {
  display_name = "Brand Monitor"
  description  = "Natural-language questions over brand_monitor findings and pages for the brand-check app."
  warehouse_id = local.genie_warehouse_id
  parent_path  = databricks_directory.genie.path

  definition = {
    config = {
      sample_questions = [
        {
          id       = "a1b2c3d4e5f601000000000000000001"
          question = "Which countries have mismatches?"
        },
        {
          id       = "a1b2c3d4e5f601000000000000000002"
          question = "How many pages are on brand by speaker?"
        },
        {
          id       = "a1b2c3d4e5f601000000000000000003"
          question = "What share of pages are on brand overall?"
        },
      ]
    }
    data_sources = {
      tables = [
        {
          identifier  = local.findings_fqn
          description = "Gold Brand Agent findings. One row per page: verdict (on-brand, review, mismatch), country, speaker, flags."
          column_configs = [
            {
              column                   = "country"
              enable_entity_matching   = true
              enable_format_assistance = true
            },
            {
              column                   = "speaker"
              description              = "Source group: alfa-laval, distributor, partner, website, or social."
              enable_entity_matching   = true
              enable_format_assistance = true
            },
            {
              column                   = "status"
              enable_entity_matching   = true
              enable_format_assistance = true
            },
            {
              column                   = "verdict"
              description              = "on-brand, review, or mismatch. Review does not pass."
              enable_entity_matching   = true
              enable_format_assistance = true
            },
          ]
        },
        {
          identifier  = local.pages_fqn
          description = "Collected pages (title, url, speaker, country, text). Join to findings on page_id = id when more page detail is needed."
          column_configs = [
            {
              column                   = "country"
              enable_entity_matching   = true
              enable_format_assistance = true
            },
            {
              column                   = "speaker"
              enable_entity_matching   = true
              enable_format_assistance = true
            },
          ]
        },
      ]
    }
    instructions = {
      text_instructions = [
        {
          id = "a1b2c3d4e5f6010000000000000000a1"
          content = <<-EOT
            Prefer the findings table for scores, mismatches, and on-brand counts.
            Mismatch means verdict = 'mismatch'. On brand means verdict = 'on-brand'. Review does not pass.
            Speaker is the source group (alfa-laval, distributor, partner, website, social), not a person.
            Country is the country recorded on the page.
            Join findings.page_id to pages.id when the question needs page text or origin.
            Do not invent click rates or download counts; those tables are not in this agent.
          EOT
        },
      ]
      join_specs = [
        {
          id                = "a1b2c3d4e5f6010000000000000000b1"
          left              = { identifier = local.findings_fqn, alias = "findings" }
          right             = { identifier = local.pages_fqn, alias = "pages" }
          sql               = "findings.page_id = pages.id"
          relationship_type = "GENIE_AGENT_JOIN_RELATIONSHIP_TYPE_ONE_TO_ONE"
          instruction       = "Use when a question needs page text, origin, or site together with a finding."
        },
      ]
      example_question_sqls = [
        {
          id       = "a1b2c3d4e5f6010000000000000000c1"
          question = "Which countries have mismatches?"
          sql      = "SELECT country, COUNT(*) AS mismatches FROM ${local.findings_fqn} WHERE verdict = 'mismatch' GROUP BY country ORDER BY mismatches DESC"
        },
        {
          id       = "a1b2c3d4e5f6010000000000000000c2"
          question = "How many pages are on brand by speaker?"
          sql      = "SELECT speaker, SUM(CASE WHEN verdict = 'on-brand' THEN 1 ELSE 0 END) AS on_brand, COUNT(*) AS total FROM ${local.findings_fqn} GROUP BY speaker ORDER BY total DESC"
        },
        {
          id       = "a1b2c3d4e5f6010000000000000000c3"
          question = "What share of pages are on brand overall?"
          sql      = "SELECT SUM(CASE WHEN verdict = 'on-brand' THEN 1 ELSE 0 END) AS on_brand, COUNT(*) AS total, ROUND(100.0 * SUM(CASE WHEN verdict = 'on-brand' THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 0) AS share_pct FROM ${local.findings_fqn}"
        },
      ]
    }
  }

  depends_on = [
    databricks_sql_table.findings,
    databricks_sql_table.pages,
  ]
}

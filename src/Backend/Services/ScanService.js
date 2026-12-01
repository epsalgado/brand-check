import { loadBrandHub } from "@/Backend/Services/BrandHubService";
import { getAllPages } from "@/Backend/Repositories/PageRepository";
import { getAllFindingsAsReports } from "@/Backend/Repositories/FindingsRepository";
import { judgePage } from "@/Backend/Services/BrandAgentService";
import { scoreRun } from "@/Backend/Services/ScoringService";

/**
 * Full pipeline: hub + pages → judge → score.
 * When BRAND_CHECK_DATA_SOURCE=databricks, reports come from findings (gold).
 * Controllers call this; they do not call Repositories directly.
 */
export async function runScan() {
  const hub = await loadBrandHub();
  const source = (process.env.BRAND_CHECK_DATA_SOURCE || "json").toLowerCase();

  if (source === "databricks") {
    const reports = await getAllFindingsAsReports();
    const score = scoreRun(reports);
    return { hub, reports, score, dataSource: "databricks" };
  }

  const pages = await getAllPages();
  const reports = pages.map((page) => judgePage(page, hub));
  const score = scoreRun(reports);
  return { hub, reports, score, dataSource: "json" };
}

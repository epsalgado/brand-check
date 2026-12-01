/**
 * App bootstrap. Loads the scan from Backend via Frontend/Api, then mounts UI features.
 * Does not judge pages in the browser.
 */

import { getScan } from "@/Frontend/Api/scanApi";
import { renderDashboard, bindDashboard, setScanning } from "@/Frontend/Features/Dashboard/dashboard";
import { mountAlerts, refreshAlerts } from "@/Frontend/Features/Alerts/alerts";
import { mountGenie, refreshGenie } from "@/Frontend/Features/Genie/genie";
import { mountBrandBook, refreshBrandBook } from "@/Frontend/Features/BrandBook/brandBook";

export async function startMonitor() {
  const { hub, reports, score, dataSource } = await getScan();
  const context = { hub, score, dataSource: dataSource || "json" };

  renderDashboard(reports, context);
  bindDashboard(reports, context, () => runScan(reports, context));
  mountAlerts(reports);
  mountGenie(reports);
  mountBrandBook(hub);

  writeRunNote(hub, score, context.dataSource);
}

/** Re-fetches the Backend scan, then redraws. */
async function runScan(previousReports, previousContext) {
  setScanning(true);
  try {
    const { hub, reports, score, dataSource } = await getScan();
    const context = { hub, score, dataSource: dataSource || "json" };
    renderDashboard(reports, context);
    refreshAlerts(reports);
    refreshGenie(reports);
    refreshBrandBook(hub);
    writeRunNote(hub, score, context.dataSource);
    Object.assign(previousContext, context);
    previousReports.splice(0, previousReports.length, ...reports);
  } catch (error) {
    const caseNode = document.getElementById("case");
    if (caseNode) caseNode.textContent = error.message;
  } finally {
    setScanning(false);
  }
}

function writeRunNote(hub, score, dataSource) {
  const note = document.getElementById("run-note");
  if (!note) return;
  const source = dataSource === "databricks" ? "Databricks findings" : "local JSON";
  const owned = score.owned;
  const ownedLine = owned && owned.total
    ? ` Owned/partner surfaces ${owned.passed} of ${owned.total} (${owned.share}%).`
    : "";
  const weighted = typeof score.weightedShare === "number"
    ? ` Weighted ${score.weightedShare}%.`
    : "";
  note.textContent =
    `${score.passed} of ${score.total} on brand (${score.share}%).${ownedLine}${weighted} ${hub.catalogueCount} products in the Brand Hub stand-in. Source: ${source}.`;
}

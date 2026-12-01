/**
 * Genie query. Uses Databricks Genie when DATABRICKS_GENIE_SPACE_ID is set.
 * Otherwise keyword stand-in over this run + downloads.json.
 * Keep return shape { text, columns, rows, note, conversationId?, source }.
 */

import {
  askGenieSpace,
  genieIsConfigured
} from "@/Backend/Repositories/GenieRepository";
import { scoreRun } from "@/Backend/Services/ScoringService";

const SOURCE = {
  "alfa-laval": "Alfa Laval site",
  distributor: "Distributors",
  partner: "Partners",
  website: "Other websites",
  social: "Social"
};

export function isLiveGenie() {
  return genieIsConfigured();
}

/**
 * @param {string} question
 * @param {{ reports?: Array, downloads?: Array, conversationId?: string|null }} [opts]
 */
export async function askGenie(question, opts = {}) {
  const { reports = [], downloads = [], conversationId = null } = opts;
  if (genieIsConfigured()) {
    return askGenieSpace(question, conversationId);
  }
  return askStandIn(question, reports, downloads);
}

function askStandIn(question, reports, downloads) {
  const q = question.toLowerCase();
  if (/\bclicks?\b|click rate/.test(q)) return withSource(noClicks());
  if (/competitor|danfoss|\bgea\b|vs danfoss|versus/.test(q)) {
    return withSource(competitorsAnswer(reports));
  }
  if (/download|template|logo/.test(q)) return withSource(downloadsAnswer(q, downloads));
  if (/mismatch|off brand|not on brand/.test(q)) return withSource(mismatches(reports));
  if (/source|spread|distributor|partner|social|speaking/.test(q)) {
    return withSource(bySource(q, reports));
  }
  if (/countr|world|where/.test(q)) return withSource(byCountry(q, reports));
  if (/product/.test(q)) return withSource(byProduct(reports));
  if (/on brand|score|how are we/.test(q)) return withSource(scoreAnswer(reports));
  if (/30|60|90/.test(q)) return withSource(downloadsAnswer(q, downloads));
  return withSource({
    text: "Ask which countries have mismatches, how Alfa compares to Danfoss or GEA, how the brand is spreading by source, or who downloaded logos and templates. Clicks are not in this stand-in.",
    note: "A connected Genie space answers in its own words from the tables. Set DATABRICKS_GENIE_SPACE_ID from terraform output genie_agent_id."
  });
}

function withSource(answer) {
  return { ...answer, source: "standin", conversationId: null };
}

function noClicks() {
  return {
    text: "Clicks are not in this stand-in. What is here is where pages were found, whether they match, and a sample of logo and template downloads.",
    note: "Connect the site analytics table before asking Genie for a click rate."
  };
}

function mismatches(reports) {
  const rows = reports.filter(
    (report) => report.verdict === "mismatch" && !isCompetitorBrand(report.page)
  );
  const byCountry = groupCount(rows.map((report) => report.page.country || "Country not recorded"));
  const top = byCountry[0];
  return {
    text: rows.length
      ? `${rows.length} pages are a Mismatch. ${top.label} has ${top.count}.`
      : "No mismatch is in this run.",
    columns: [
      { key: "label", label: "Country" },
      { key: "count", label: "Mismatches", bar: true }
    ],
    rows: withShare(byCountry),
    note: "Counted from Alfa Laval pages in this run. Review and competitor tone checks are not included."
  };
}

function bySource(q, reports) {
  const wanted = Object.entries(SOURCE).find(
    ([, label]) =>
      q.includes(label.toLowerCase().replace(" site", "")) ||
      q.includes(label.toLowerCase())
  );
  const alfaReports = reports.filter((report) => !isCompetitorBrand(report.page));
  const groups = Object.keys(SOURCE)
    .map((key) => {
      const group = alfaReports.filter((report) => speakerOf(report.page) === key);
      const passed = group.filter((report) => report.verdict === "on-brand").length;
      return { label: SOURCE[key], count: `${passed} of ${group.length}`, total: group.length, passed };
    })
    .filter((group) => !wanted || group.label === wanted[1]);
  const shown = groups.filter((group) => group.total);
  return {
    text: "On brand by source is how many pages passed. Review and Mismatch do not pass.",
    columns: [
      { key: "label", label: "Source" },
      { key: "count", label: "On brand" }
    ],
    rows: shown,
    note: "Same count as the strip above. Competitor posts are excluded."
  };
}

function byCountry(q, reports) {
  const known = [...new Set(reports.map((report) => report.page.country).filter(Boolean))];
  const named = known.find((country) => q.includes(country.toLowerCase()));
  const rows = named ? reports.filter((report) => report.page.country === named) : reports;
  const groups = groupCount(rows.map((report) => report.page.country || "Country not recorded"));
  const passed = rows.filter((report) => report.verdict === "on-brand").length;
  return {
    text: named
      ? `${named}: ${passed} of ${rows.length} on brand.`
      : `${passed} of ${rows.length} pages are on brand. The split by country is below.`,
    columns: [
      { key: "label", label: "Country" },
      { key: "count", label: "Pages", bar: true }
    ],
    rows: withShare(groups),
    note: "Country is the country recorded on the page, not a visitor's location."
  };
}

function byProduct(reports) {
  const counts = new Map();
  for (const report of reports) {
    for (const product of report.products || []) {
      if (!counts.has(product.name)) counts.set(product.name, { label: product.name, pages: 0, mismatches: 0 });
      const row = counts.get(product.name);
      row.pages += 1;
      if (report.verdict === "mismatch") row.mismatches += 1;
    }
  }
  const rows = [...counts.values()].sort((a, b) => b.mismatches - a.mismatches || b.pages - a.pages);
  return {
    text: rows.length
      ? `${rows.length} Brand Hub products are named in this run.`
      : "No Brand Hub product was named in this run.",
    columns: [
      { key: "label", label: "Product" },
      { key: "pages", label: "Pages" },
      { key: "mismatches", label: "Mismatches" }
    ],
    rows,
    note: "A page is counted when its text names the product."
  };
}

function scoreAnswer(reports) {
  const alfa = reports.filter((report) => !isCompetitorBrand(report.page));
  const total = alfa.length;
  const passed = alfa.filter((report) => report.verdict === "on-brand").length;
  const share = total ? Math.round((passed / total) * 100) : 0;
  return {
    text: `${passed} of ${total} Alfa Laval pages are on brand, ${share}%.`,
    note: "Review does not pass. Competitor posts are excluded from this score."
  };
}

function competitorsAnswer(reports) {
  const rollup = scoreRun(reports).competitors;
  const rows = (rollup.brands || []).map((brand) => ({
    label: brand.label,
    posts: brand.posts,
    likes: brand.likes,
    comments: brand.comments,
    tone: `${brand.toneShare}% (${brand.tonePassed}/${brand.toneTotal})`
  }));
  const overlap = (rollup.topicOverlap || []).length
    ? ` Shared themes with Alfa: ${rollup.topicOverlap.join("; ")}.`
    : "";
  return {
    text: rows.length
      ? `Social comparison: Alfa Laval, Danfoss, and GEA by posts, engagement, and tone pass rate.${overlap}`
      : "No competitor social posts are in this run. Run npm run import:competitors.",
    columns: [
      { key: "label", label: "Brand" },
      { key: "posts", label: "Posts" },
      { key: "likes", label: "Likes" },
      { key: "comments", label: "Comments" },
      { key: "tone", label: "Tone / on brand" }
    ],
    rows,
    note: rollup.note || "Danfoss and GEA are language tone only; Alfa social follows Brand Hub social rules."
  };
}

function isCompetitorBrand(page) {
  const brand = String(page?.brand || "").toLowerCase();
  return brand === "danfoss" || brand === "gea";
}

function downloadsAnswer(q, downloads) {
  const windowDays = /30/.test(q) ? 30 : /60/.test(q) ? 60 : 90;
  const kind = /template/.test(q) ? "template" : /logo/.test(q) ? "logo" : "";
  const rows = downloads.filter((row) => row.ageDays <= windowDays && (!kind || row.kind === kind));
  const groupKey = /compan|type|who|using/.test(q) ? "companyType" : /countr|where/.test(q) ? "country" : "asset";
  const grouped = new Map();
  for (const row of rows) {
    const label = row[groupKey];
    grouped.set(label, (grouped.get(label) || 0) + Number(row.downloads || 0));
  }
  const table = [...grouped.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
  const total = table.reduce((sum, row) => sum + row.count, 0);
  const what = kind === "logo" ? "logo" : kind === "template" ? "template" : "logo and template";
  const top = table[0];
  return {
    text: total
      ? `${total} ${what} downloads in the sample, last ${windowDays} days. ${top.label} is the largest, with ${top.count}.`
      : `No ${what} downloads in the sample for the last ${windowDays} days.`,
    columns: [
      {
        key: "label",
        label: groupKey === "companyType" ? "Company type" : groupKey === "country" ? "Country" : "Asset"
      },
      { key: "count", label: "Downloads", bar: true }
    ],
    rows: withShare(table),
    note: "Sample counts from data/downloads.json. Not Frontify. Replace that file with the real download table."
  };
}

function speakerOf(page) {
  if (page.channel === "social") return "social";
  return page.speaker || "website";
}

function groupCount(labels) {
  const grouped = new Map();
  for (const label of labels) grouped.set(label, (grouped.get(label) || 0) + 1);
  return [...grouped.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

function withShare(rows) {
  const max = Math.max(...rows.map((row) => Number(row.count) || 0), 1);
  return rows.map((row) => ({ ...row, share: Math.round((Number(row.count) / max) * 100) }));
}

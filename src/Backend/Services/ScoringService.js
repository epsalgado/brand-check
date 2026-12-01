/**
 * Score is the share of pages that passed. Passed means On brand.
 * Review and Mismatch do not pass.
 *
 * Also rolls up guideline pillars (byCheck), source groups (bySpeaker),
 * and a severity-weighted share so language-only reviews hurt less than mismatches.
 *
 * Competitor brands (Danfoss, GEA) are excluded from the main Alfa KPIs and
 * surface under score.competitors with engagement + tone pass rate.
 */

const CHECK_ORDER = ["claims", "logo", "color", "language"];
const CHECK_LABEL = {
  claims: "Claims",
  logo: "Logo",
  color: "Color",
  language: "Language"
};

const SPEAKER_ORDER = ["alfa-laval", "distributor", "partner", "website", "social"];

/** Speakers that represent commercial brand surfaces (excludes social chatter). */
const OWNED_SPEAKERS = new Set(["alfa-laval", "distributor", "partner", "website"]);

const COMPETITOR_BRANDS = new Set(["danfoss", "gea"]);
const COMPARE_BRAND_ORDER = ["alfa-laval", "danfoss", "gea"];
const BRAND_LABEL = {
  "alfa-laval": "Alfa Laval",
  danfoss: "Danfoss",
  gea: "GEA"
};

export function scoreRun(reports) {
  const alfaReports = reports.filter((report) => !isCompetitorBrand(report.page));
  const total = alfaReports.length;
  const passed = alfaReports.filter((report) => report.verdict === "on-brand").length;
  const byCountry = rollupByKey(alfaReports, (report) => report.page?.country || "Country not recorded", "country");
  const bySpeaker = rollupSpeakers(alfaReports);
  const byCheck = rollupChecks(alfaReports);
  const weightedShare = weightedShareOf(alfaReports);
  const owned = ownedScore(alfaReports);
  const competitors = rollupCompetitors(reports);

  return {
    passed,
    total,
    share: shareOf(passed, total),
    weightedShare,
    byCountry,
    bySpeaker,
    byCheck,
    owned,
    competitors
  };
}

function rollupByKey(reports, keyOf, keyName) {
  const groups = new Map();

  for (const report of reports) {
    const key = keyOf(report);
    if (!groups.has(key)) {
      groups.set(key, { [keyName]: key, passed: 0, total: 0, review: 0, mismatch: 0 });
    }
    const group = groups.get(key);
    group.total += 1;
    if (report.verdict === "on-brand") group.passed += 1;
    else if (report.verdict === "review") group.review += 1;
    else if (report.verdict === "mismatch") group.mismatch += 1;
  }

  return [...groups.values()].map((group) => ({
    ...group,
    share: shareOf(group.passed, group.total)
  }));
}

function rollupSpeakers(reports) {
  const groups = new Map(
    SPEAKER_ORDER.map((speaker) => [
      speaker,
      { speaker, passed: 0, total: 0, review: 0, mismatch: 0 }
    ])
  );

  for (const report of reports) {
    const speaker = speakerOf(report.page);
    if (!groups.has(speaker)) {
      groups.set(speaker, { speaker, passed: 0, total: 0, review: 0, mismatch: 0 });
    }
    const group = groups.get(speaker);
    group.total += 1;
    if (report.verdict === "on-brand") group.passed += 1;
    else if (report.verdict === "review") group.review += 1;
    else if (report.verdict === "mismatch") group.mismatch += 1;
  }

  return SPEAKER_ORDER.map((speaker) => {
    const group = groups.get(speaker);
    return { ...group, share: shareOf(group.passed, group.total) };
  });
}

function rollupChecks(reports) {
  const groups = new Map(
    CHECK_ORDER.map((id) => [
      id,
      { id, label: CHECK_LABEL[id], passed: 0, total: 0, flagCount: 0 }
    ])
  );

  for (const report of reports) {
    for (const check of report.checks || []) {
      if (!check?.id || check.applicable === false) continue;
      if (!groups.has(check.id)) {
        groups.set(check.id, {
          id: check.id,
          label: check.label || check.id,
          passed: 0,
          total: 0,
          flagCount: 0
        });
      }
      const group = groups.get(check.id);
      group.total += 1;
      const flags = check.flags || [];
      group.flagCount += flags.length;
      if (!flags.length) group.passed += 1;
    }
  }

  return CHECK_ORDER.map((id) => {
    const group = groups.get(id);
    return { ...group, share: shareOf(group.passed, group.total) };
  });
}

/**
 * On brand = 1, review = 0.5, mismatch = 0.
 * High-severity problems therefore pull the share down harder than language-only reviews.
 */
function weightedShareOf(reports) {
  if (!reports.length) return 0;
  const sum = reports.reduce((acc, report) => acc + pageWeight(report), 0);
  return Math.round((sum / reports.length) * 100);
}

function pageWeight(report) {
  if (report.verdict === "on-brand") return 1;
  if (report.verdict === "review") return 0.5;
  return 0;
}

function ownedScore(reports) {
  const ownedReports = reports.filter((report) => OWNED_SPEAKERS.has(speakerOf(report.page)));
  const total = ownedReports.length;
  const passed = ownedReports.filter((report) => report.verdict === "on-brand").length;
  return {
    passed,
    total,
    share: shareOf(passed, total)
  };
}

function rollupCompetitors(reports) {
  const socialCompare = reports.filter((report) => isCompareSocial(report.page));
  const brands = COMPARE_BRAND_ORDER.map((brand) => {
    const group = socialCompare.filter((report) => brandOf(report.page) === brand);
    const likes = group.reduce((sum, report) => sum + engagementOf(report.page).likes, 0);
    const comments = group.reduce((sum, report) => sum + engagementOf(report.page).comments, 0);
    const tonePassed = group.filter((report) => isTonePass(report)).length;
    const platforms = topCounts(group.map((report) => platformOf(report.page)), 4);
    const topics = topCounts(
      group.flatMap((report) => splitTopics(report.page?.topic)),
      5
    );
    return {
      brand,
      label: BRAND_LABEL[brand] || brand,
      posts: group.length,
      likes,
      comments,
      tonePassed,
      toneTotal: group.length,
      toneShare: shareOf(tonePassed, group.length),
      platforms,
      topics
    };
  });

  const alfaTopics = new Set(brands.find((item) => item.brand === "alfa-laval")?.topics.map((t) => t.label) || []);
  const topicOverlap = [...new Set(
    brands
      .filter((item) => item.brand !== "alfa-laval")
      .flatMap((item) => item.topics.map((topic) => topic.label))
      .filter((label) => alfaTopics.has(label))
  )].slice(0, 8);

  return {
    brands,
    topicOverlap,
    note: "Alfa Laval social uses Brand Hub language rules; Danfoss and GEA are tone-only (never On brand / Review / Mismatch)."
  };
}

/** Alfa social passes on-brand; competitors pass on tone-pass only. */
function isTonePass(report) {
  if (isCompetitorBrand(report.page)) return report.verdict === "tone-pass";
  return report.verdict === "on-brand";
}

function isCompareSocial(page) {
  if (!page) return false;
  if (isCompetitorBrand(page)) return true;
  return speakerOf(page) === "social" && brandOf(page) === "alfa-laval";
}

function isCompetitorBrand(page) {
  return COMPETITOR_BRANDS.has(brandOf(page));
}

function brandOf(page) {
  const brand = String(page?.brand || "").toLowerCase();
  if (COMPETITOR_BRANDS.has(brand)) return brand;
  if (brand === "alfa-laval") return "alfa-laval";
  return "alfa-laval";
}

function engagementOf(page) {
  const likes = Number(page?.engagement?.likes);
  const comments = Number(page?.engagement?.comments);
  return {
    likes: Number.isFinite(likes) ? likes : 0,
    comments: Number.isFinite(comments) ? comments : 0
  };
}

function platformOf(page) {
  const type = String(page?.sourceType || "").replace(/\s+post$/i, "").replace(/\s+video$/i, "").trim();
  if (type) return type;
  return page?.site || "Social";
}

function splitTopics(topic) {
  if (!topic || typeof topic !== "string") return [];
  return topic
    .split(/[;/|]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.replace(/\s+/g, " "));
}

function topCounts(values, limit) {
  const counts = new Map();
  for (const value of values) {
    const key = String(value || "").trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

function speakerOf(page) {
  if (!page) return "website";
  if (page.channel === "social") return "social";
  return page.speaker || "website";
}

function shareOf(passed, total) {
  if (!total) return 0;
  return Math.round((passed / total) * 100);
}

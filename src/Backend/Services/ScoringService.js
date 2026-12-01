/**
 * Score is the share of pages that passed. Passed means On brand.
 * Review and Mismatch do not pass.
 *
 * Also rolls up guideline pillars (byCheck), source groups (bySpeaker),
 * and a severity-weighted share so language-only reviews hurt less than mismatches.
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

export function scoreRun(reports) {
  const total = reports.length;
  const passed = reports.filter((report) => report.verdict === "on-brand").length;
  const byCountry = rollupByKey(reports, (report) => report.page?.country || "Country not recorded", "country");
  const bySpeaker = rollupSpeakers(reports);
  const byCheck = rollupChecks(reports);
  const weightedShare = weightedShareOf(reports);
  const owned = ownedScore(reports);

  return {
    passed,
    total,
    share: shareOf(passed, total),
    weightedShare,
    byCountry,
    bySpeaker,
    byCheck,
    owned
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

function speakerOf(page) {
  if (!page) return "website";
  if (page.channel === "social") return "social";
  return page.speaker || "website";
}

function shareOf(passed, total) {
  if (!total) return 0;
  return Math.round((passed / total) * 100);
}

/**
 * Dashboard
 * ---------
 * Two views: Brand checks (Alfa Hub verdicts) and Social comparison
 * (Alfa social + Danfoss/GEA tone/engagement/topics). Judgment stays on
 * the Backend; this file only presents API results.
 */

import { escapeHtml } from "@/Frontend/Components/escapeHtml";
import { openFinding } from "@/Frontend/Api/findingsApi";

const VERDICT_LABEL = {
  "on-brand": "On brand",
  review: "Review",
  mismatch: "Mismatch",
  "tone-pass": "Tone pass",
  "tone-flag": "Tone flag"
};

const VERDICT_RANK = {
  mismatch: 0,
  "tone-flag": 1,
  review: 2,
  "on-brand": 3,
  "tone-pass": 4
};

const SPEAKER_ORDER = ["alfa-laval", "distributor", "partner", "website", "social"];

const SPEAKER_LABEL = {
  "alfa-laval": "Alfa Laval site",
  distributor: "Distributors",
  partner: "Partners",
  website: "Other websites",
  social: "Social"
};

const SPEAKER_ROW = {
  "alfa-laval": "Alfa Laval",
  distributor: "Distributor",
  partner: "Partner",
  website: "Website",
  social: "Social"
};

const BRAND_LABEL = {
  "alfa-laval": "Alfa Laval",
  danfoss: "Danfoss",
  gea: "GEA"
};

const COMPETITOR_BRANDS = new Set(["danfoss", "gea"]);
const SOCIAL_BRAND_ORDER = ["alfa-laval", "danfoss", "gea"];
const DIMENSIONS = ["tone", "engagement", "topics"];

let selectedId = "";
const SEEN_KEY = "brand-check-seen";
let seenIds = loadSeen();
let activeView = "brand";
let socialDimension = "tone";
let filters = defaultFilters();
let bound = false;

function defaultFilters() {
  return {
    speaker: "",
    country: "",
    checkId: "",
    verdict: "",
    socialBrand: "",
    platform: "",
    topic: "",
    tone: ""
  };
}

export function renderDashboard(reports, context) {
  syncSeenFromFindings(reports);
  applyViewChrome();

  if (!reports.length) {
    document.getElementById("kpis").innerHTML = "";
    const guidelines = document.getElementById("guidelines");
    if (guidelines) guidelines.innerHTML = "";
    const competitors = document.getElementById("competitors");
    if (competitors) competitors.innerHTML = "";
    document.getElementById("queue").innerHTML = "<p>No findings yet.</p>";
    return;
  }

  const visible = sortBrandFirst(filterReports(reports));
  if (!selectedId || !visible.some((report) => report.page.id === selectedId)) {
    const firstProblem = visible.find((report) => !isPassingVerdict(report.verdict));
    selectedId = (firstProblem || visible[0] || reports[0]).page.id;
  }

  if (activeView === "brand") {
    const alfaReports = reports.filter((report) => !isCompetitorBrand(report.page));
    renderCounts(alfaReports, context.score);
    renderGuidelines(context.score);
    renderSpeakers(context.score);
    renderCoverage(context.score);
    renderVerdictFilters();
    renderBrandActiveFilters(reports, visible);
  } else {
    renderSocialComparison(context.score);
    renderSocialFilters(reports);
    renderSocialActiveFilters(reports, visible);
  }

  renderQueueTitle(reports, visible);
  renderQueue(visible);
  renderCase(reports.find((report) => report.page.id === selectedId), context.hub);
}

export function bindDashboard(reports, context, onScan) {
  if (bound) return;
  bound = true;

  document.getElementById("scan").addEventListener("click", () => onScan());
  document.getElementById("queue").addEventListener("click", (event) => {
    const row = event.target.closest("[data-id]");
    if (!row) return;
    selectedId = row.dataset.id;
    markSeen(selectedId, context?.dataSource);
    renderDashboard(reports, context);
  });

  document.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-view-tab]");
    if (tab) {
      const next = tab.getAttribute("data-view-tab") || "brand";
      if (next !== activeView) {
        activeView = next;
        filters = defaultFilters();
        selectedId = "";
        renderDashboard(reports, context);
      }
      return;
    }

    const dimension = event.target.closest("[data-social-dimension]");
    if (dimension) {
      socialDimension = dimension.getAttribute("data-social-dimension") || "tone";
      renderDashboard(reports, context);
      return;
    }

    const clear = event.target.closest("[data-filter-clear]");
    if (clear) {
      filters = defaultFilters();
      renderDashboard(reports, context);
      return;
    }

    const chip = event.target.closest([
      "[data-filter-speaker]",
      "[data-filter-country]",
      "[data-filter-check]",
      "[data-filter-verdict]",
      "[data-filter-social-brand]",
      "[data-filter-platform]",
      "[data-filter-topic]",
      "[data-filter-tone]"
    ].join(", "));
    if (!chip) return;

    toggleFilter(chip, "data-filter-speaker", "speaker");
    toggleFilter(chip, "data-filter-country", "country");
    toggleFilter(chip, "data-filter-check", "checkId");
    toggleFilter(chip, "data-filter-verdict", "verdict");
    toggleFilter(chip, "data-filter-social-brand", "socialBrand");
    toggleFilter(chip, "data-filter-platform", "platform");
    toggleFilter(chip, "data-filter-topic", "topic");
    toggleFilter(chip, "data-filter-tone", "tone");
    renderDashboard(reports, context);
  });
}

export function setScanning(isScanning) {
  const button = document.getElementById("scan");
  button.disabled = isScanning;
  button.textContent = isScanning ? "Scanning…" : "Scan collected pages";
  document.body.classList.toggle("is-scanning", isScanning);
}

function toggleFilter(chip, attr, key) {
  if (!chip.hasAttribute(attr)) return;
  const value = chip.getAttribute(attr) || "";
  filters[key] = filters[key] === value ? "" : value;
}

function applyViewChrome() {
  const app = document.querySelector(".app");
  if (app) app.dataset.view = activeView;

  const brandChrome = document.getElementById("brand-chrome");
  const socialChrome = document.getElementById("social-chrome");
  if (brandChrome) brandChrome.hidden = activeView !== "brand";
  if (socialChrome) socialChrome.hidden = activeView !== "social";

  const genie = document.getElementById("genie");
  if (genie) genie.hidden = activeView !== "brand";

  const workspace = document.getElementById("workspace");
  if (workspace) workspace.classList.toggle("is-social", activeView === "social");

  document.querySelectorAll("[data-view-tab]").forEach((button) => {
    const on = button.getAttribute("data-view-tab") === activeView;
    button.classList.toggle("is-active", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  });
}

function renderCounts(reports, score) {
  const review = reports.filter((report) => report.verdict === "review").length;
  const mismatch = reports.filter((report) => report.verdict === "mismatch").length;
  const owned = score.owned;
  const ownedNote = owned && owned.total
    ? `Owned/partner ${owned.share}% · All ${score.share}%`
    : `${score.passed} of ${score.total} passed`;
  document.getElementById("kpis").innerHTML = `
    ${kpi("Collected", score.total, "Alfa pages in this run")}
    ${kpi("On brand", `${score.share}%`, ownedNote, true)}
    ${kpi("Review", review, "Language only")}
    ${kpi("Mismatches", mismatch, "Open alerts")}`;
}

function renderGuidelines(score) {
  const node = document.getElementById("guidelines");
  if (!node) return;
  const pillars = score.byCheck || [];
  if (!pillars.length) {
    node.innerHTML = "";
    return;
  }
  const cards = pillars.map((pillar) => {
    const active = filters.checkId === pillar.id ? " is-active" : "";
    const flagNote = pillar.flagCount === 1 ? "1 flag" : `${pillar.flagCount} flags`;
    return `
      <button type="button" class="guideline-pill${active}" data-filter-check="${escapeHtml(pillar.id)}">
        <span>${escapeHtml(pillar.label)}</span>
        <strong>${pillar.share}%</strong>
        <em>${pillar.passed}/${pillar.total} · ${escapeHtml(flagNote)}</em>
      </button>`;
  }).join("");
  node.innerHTML = `
    <p class="guidelines-label">Guidelines</p>
    <div class="guidelines-pills">${cards}</div>`;
}

function renderSpeakers(score) {
  const node = document.getElementById("speakers");
  if (!node) return;
  const groups = score.bySpeaker || [];
  const chips = SPEAKER_ORDER.map((speaker) => {
    const group = groups.find((item) => item.speaker === speaker) || {
      speaker, passed: 0, total: 0
    };
    if (!group.total) return "";
    const active = filters.speaker === speaker ? " is-active" : "";
    return `<li>
      <button type="button" class="stat-chip${active}" data-filter-speaker="${escapeHtml(speaker)}">
        <span>${escapeHtml(SPEAKER_LABEL[speaker] || speaker)}</span>
        ${group.passed} of ${group.total}
      </button>
    </li>`;
  }).filter(Boolean).join("");
  node.innerHTML = `
    <p>On brand by source</p>
    <ul>${chips || "<li>No source groups yet.</li>"}</ul>`;
}

function renderCoverage(score) {
  const node = document.getElementById("coverage");
  if (!node) return;
  const chips = (score.byCountry || []).map((group) => {
    const name = group.country === "Worldwide" ? "Worldwide site" : group.country;
    const active = filters.country === group.country ? " is-active" : "";
    return `<li>
      <button type="button" class="stat-chip${active}" data-filter-country="${escapeHtml(group.country)}">
        <span>${escapeHtml(name)}</span>
        ${group.passed} of ${group.total}
      </button>
    </li>`;
  }).join("");
  node.innerHTML = `
    <p>On brand by country</p>
    <ul>${chips || "<li>No countries yet.</li>"}</ul>`;
}

function renderVerdictFilters() {
  const node = document.getElementById("verdict-filters");
  if (!node) return;
  const options = [
    { id: "mismatch", label: "Mismatch" },
    { id: "review", label: "Review" },
    { id: "on-brand", label: "On brand" }
  ];
  const chips = options.map((option) => {
    const active = filters.verdict === option.id ? " is-active" : "";
    return `<li>
      <button type="button" class="stat-chip${active}" data-filter-verdict="${escapeHtml(option.id)}">
        <span>${escapeHtml(option.label)}</span>
      </button>
    </li>`;
  }).join("");
  node.innerHTML = `<p>Verdict</p><ul>${chips}</ul>`;
}

function renderBrandActiveFilters(allReports, visible) {
  const node = document.getElementById("brand-active-filters");
  if (!node) return;
  const parts = activeBrandFilterParts();
  if (!parts.length) {
    node.innerHTML = "";
    return;
  }
  const alfaTotal = allReports.filter((report) => !isCompetitorBrand(report.page)).length;
  node.innerHTML = `
    <p class="active-filters-label">Active</p>
    <span class="queue-filter">${escapeHtml(parts.join(" · "))} · ${visible.length} of ${alfaTotal}
      <button type="button" data-filter-clear>Clear</button>
    </span>`;
}

function activeBrandFilterParts() {
  const parts = [];
  if (filters.speaker) parts.push(SPEAKER_LABEL[filters.speaker] || filters.speaker);
  if (filters.country) parts.push(filters.country === "Worldwide" ? "Worldwide site" : filters.country);
  if (filters.checkId) parts.push(filters.checkId);
  if (filters.verdict) parts.push(VERDICT_LABEL[filters.verdict] || filters.verdict);
  return parts;
}

function renderSocialComparison(score) {
  const node = document.getElementById("competitors");
  if (!node) return;
  const rollup = score.competitors;
  if (!rollup?.brands?.length) {
    node.innerHTML = "<p class=\"competitors-note\">No social comparison posts in this run.</p>";
    return;
  }

  const dimensionTabs = DIMENSIONS.map((id) => {
    const active = socialDimension === id ? " is-active" : "";
    const label = id === "tone" ? "Tone" : id === "engagement" ? "Engagement" : "Topics";
    return `<button type="button" class="dimension-tab${active}" data-social-dimension="${id}">${label}</button>`;
  }).join("");

  const cards = rollup.brands.map((brand) => renderSocialBrandCard(brand)).join("");
  const overlap = (rollup.topicOverlap || []).length
    ? `Shared themes with Alfa: ${(rollup.topicOverlap || []).map(escapeHtml).join(" · ")}`
    : "No shared topic labels with Alfa Laval social in this run.";

  node.innerHTML = `
    <div class="competitors-head">
      <div>
        <p class="competitors-label">Social comparison</p>
        <p class="competitors-note">${escapeHtml(rollup.note || "")}</p>
      </div>
      <div class="dimension-tabs" role="tablist" aria-label="Comparison dimension">${dimensionTabs}</div>
    </div>
    <div class="competitors-cards">${cards}</div>
    <p class="competitors-overlap">${overlap}</p>`;
}

function renderSocialBrandCard(brand) {
  const isAlfa = brand.brand === "alfa-laval";
  const toneOnly = isAlfa ? "" : `<span class="competitor-badge">Tone only</span>`;
  const primaryClass = isAlfa ? " competitor-card-alfa" : "";

  if (socialDimension === "engagement") {
    return `
      <article class="competitor-card${primaryClass}">
        <p class="competitor-name">${escapeHtml(brand.label)} ${toneOnly}</p>
        <strong>${brand.posts}</strong>
        <span class="competitor-metric">posts</span>
        <span class="competitor-metric">${brand.likes} likes · ${brand.comments} comments</span>
      </article>`;
  }

  if (socialDimension === "topics") {
    const topics = (brand.topics || []).slice(0, 4)
      .map((topic) => `<li>${escapeHtml(topic.label)} <em>${topic.count}</em></li>`)
      .join("") || "<li>No themes</li>";
    return `
      <article class="competitor-card${primaryClass}">
        <p class="competitor-name">${escapeHtml(brand.label)} ${toneOnly}</p>
        <strong>${(brand.topics || []).length}</strong>
        <span class="competitor-metric">top themes</span>
        <ul class="competitor-topic-list">${topics}</ul>
      </article>`;
  }

  const toneLabel = isAlfa ? "Language pass" : "Tone pass";
  return `
    <article class="competitor-card${primaryClass}">
      <p class="competitor-name">${escapeHtml(brand.label)} ${toneOnly}</p>
      <strong>${brand.toneShare}%</strong>
      <span class="competitor-tone">${escapeHtml(toneLabel)} (${brand.tonePassed}/${brand.toneTotal})</span>
      <span class="competitor-metric muted">${brand.posts} posts</span>
    </article>`;
}

function renderSocialFilters(reports) {
  const social = socialReports(reports);
  renderChipSection(
    document.getElementById("social-brand-filters"),
    "Brand",
    SOCIAL_BRAND_ORDER.map((brand) => ({
      id: brand,
      label: BRAND_LABEL[brand],
      count: social.filter((report) => brandOf(report.page) === brand).length
    })).filter((item) => item.count),
    "data-filter-social-brand",
    filters.socialBrand
  );

  const platforms = countLabels(social.map((report) => platformOf(report.page)));
  renderChipSection(
    document.getElementById("social-platform-filters"),
    "Platform",
    platforms.slice(0, 8),
    "data-filter-platform",
    filters.platform
  );

  const topics = countLabels(social.flatMap((report) => splitTopics(report.page?.topic)));
  renderChipSection(
    document.getElementById("social-topic-filters"),
    "Topic",
    topics.slice(0, 8),
    "data-filter-topic",
    filters.topic
  );

  renderChipSection(
    document.getElementById("social-tone-filters"),
    "Tone",
    [
      { id: "pass", label: "Tone / language pass", count: social.filter((r) => isToneOk(r)).length },
      { id: "flag", label: "Tone / language flag", count: social.filter((r) => !isToneOk(r)).length }
    ].filter((item) => item.count),
    "data-filter-tone",
    filters.tone
  );
}

function renderChipSection(node, title, items, attr, activeValue) {
  if (!node) return;
  if (!items.length) {
    node.innerHTML = "";
    return;
  }
  const chips = items.map((item) => {
    const active = activeValue === item.id ? " is-active" : "";
    const count = typeof item.count === "number" ? ` ${item.count}` : "";
    return `<li>
      <button type="button" class="stat-chip${active}" ${attr}="${escapeHtml(item.id)}">
        <span>${escapeHtml(item.label)}</span>${count}
      </button>
    </li>`;
  }).join("");
  node.innerHTML = `<p>${escapeHtml(title)}</p><ul>${chips}</ul>`;
}

function renderSocialActiveFilters(allReports, visible) {
  const node = document.getElementById("social-active-filters");
  if (!node) return;
  const parts = activeSocialFilterParts();
  if (!parts.length) {
    node.innerHTML = "";
    return;
  }
  const total = socialReports(allReports).length;
  node.innerHTML = `
    <p class="active-filters-label">Active</p>
    <span class="queue-filter">${escapeHtml(parts.join(" · "))} · ${visible.length} of ${total}
      <button type="button" data-filter-clear>Clear</button>
    </span>`;
}

function activeSocialFilterParts() {
  const parts = [];
  if (filters.socialBrand) parts.push(BRAND_LABEL[filters.socialBrand] || filters.socialBrand);
  if (filters.platform) parts.push(filters.platform);
  if (filters.topic) parts.push(filters.topic);
  if (filters.tone === "pass") parts.push("Tone pass");
  if (filters.tone === "flag") parts.push("Tone flag");
  return parts;
}

function renderQueueTitle(allReports, visible) {
  const title = document.getElementById("queue-title");
  if (!title) return;
  if (activeView === "brand") {
    title.textContent = "Alfa Laval pages";
    return;
  }
  title.textContent = `Social posts · ${visible.length}`;
}

function filterReports(reports) {
  if (activeView === "brand") {
    return reports.filter((report) => {
      if (isCompetitorBrand(report.page)) return false;
      if (filters.speaker && speakerOf(report.page) !== filters.speaker) return false;
      if (filters.country && (report.page.country || "Country not recorded") !== filters.country) {
        return false;
      }
      if (filters.verdict && report.verdict !== filters.verdict) return false;
      if (filters.checkId) {
        const check = (report.checks || []).find((item) => item.id === filters.checkId);
        if (!check || check.applicable === false || !(check.flags || []).length) return false;
      }
      return true;
    });
  }

  return socialReports(reports).filter((report) => {
    if (filters.socialBrand && brandOf(report.page) !== filters.socialBrand) return false;
    if (filters.platform && platformOf(report.page) !== filters.platform) return false;
    if (filters.topic && !splitTopics(report.page?.topic).includes(filters.topic)) return false;
    if (filters.tone === "pass" && !isToneOk(report)) return false;
    if (filters.tone === "flag" && isToneOk(report)) return false;
    return true;
  });
}

function socialReports(reports) {
  return reports.filter((report) => isCompareSocial(report.page));
}

function isCompareSocial(page) {
  if (!page) return false;
  if (isCompetitorBrand(page)) return true;
  return speakerOf(page) === "social" && brandOf(page) === "alfa-laval";
}

function isToneOk(report) {
  if (isCompetitorBrand(report.page)) return report.verdict === "tone-pass";
  return report.verdict === "on-brand";
}

function isPassingVerdict(verdict) {
  return verdict === "on-brand" || verdict === "tone-pass";
}

function sortBrandFirst(reports) {
  return [...reports].sort((a, b) => {
    const rank = (VERDICT_RANK[a.verdict] ?? 9) - (VERDICT_RANK[b.verdict] ?? 9);
    if (rank) return rank;
    const flags = (b.flags?.length || 0) - (a.flags?.length || 0);
    if (flags) return flags;
    return String(a.page?.title || "").localeCompare(String(b.page?.title || ""));
  });
}

function loadSeen() {
  try {
    const saved = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function syncSeenFromFindings(reports) {
  for (const report of reports) {
    const opened = report.finding?.opened_at;
    if (opened && report.page?.id) seenIds.add(report.page.id);
  }
}

function markSeen(id, dataSource) {
  if (!id || seenIds.has(id)) return;
  seenIds.add(id);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seenIds]));
  } catch {
    // This browser blocked storage. The mark still clears until reload.
  }
  if (dataSource === "databricks") {
    openFinding(id).catch(() => {
      // Offline: browser mark still applies until reload.
    });
  }
}

function renderQueue(reports) {
  if (!reports.length) {
    document.getElementById("queue").innerHTML = activeView === "social"
      ? "<p>No social posts match this filter.</p>"
      : "<p>No pages match this brand filter.</p>";
    return;
  }
  const rows = reports.map((report) => {
    const selected = report.page.id === selectedId ? " is-selected" : "";
    const isNew = !seenIds.has(report.page.id);
    const fresh = isNew ? " is-new" : "";
    const mark = isNew ? `<span class="new-mark">New</span>` : "";
    return `
      <div class="queue-row${selected}${fresh}" data-id="${escapeHtml(report.page.id)}">
        <span class="queue-title">${mark}${escapeHtml(report.page.title)}<span class="queue-where">${whereLineHtml(report.page)}</span></span>
        <span class="queue-type">${brandBadge(report.page)}${escapeHtml(sourceLine(report.page))}</span>
        <span class="pill pill-${report.verdict}">${escapeHtml(verdictLabel(report))}</span>
        <span class="queue-count">${flagCount(report.flags.length)}</span>
      </div>`;
  }).join("");
  document.getElementById("queue").innerHTML = rows;
}

function verdictLabel(report) {
  if (isCompetitorBrand(report.page)) {
    return report.verdict === "tone-flag" ? "Tone flag" : "Tone pass";
  }
  return VERDICT_LABEL[report.verdict] || report.verdict;
}

function brandBadge(page) {
  const brand = brandOf(page);
  const label = BRAND_LABEL[brand] || brand;
  const kind = COMPETITOR_BRANDS.has(brand) ? "competitor" : "alfa";
  return `<span class="brand-badge brand-badge-${kind}">${escapeHtml(label)}</span>`;
}

function renderCase(report, hub) {
  if (!report) {
    document.getElementById("case").innerHTML = "<p>Select a collected page.</p>";
    return;
  }

  if (isCompetitorBrand(report.page)) {
    renderCompetitorCase(report);
    return;
  }

  const page = report.page;
  const product = report.products[0];
  const theirWords = product
    ? excerpt(product.words || product.blurb, 520)
    : "No product from the Brand Hub was named, so there is no Brand Hub text to put beside this.";
  const productLine = report.products.length
    ? report.products.map((item) => item.name).join(", ")
    : "None named";
  const agent = report.judgment;

  document.getElementById("case").innerHTML = `
    <header class="case-head">
      <div>
        <p class="eyebrow">${escapeHtml(agent.label)} · ${escapeHtml(page.sourceType)}</p>
        <h2>${escapeHtml(page.title)}</h2>
        <p class="case-meta">${brandBadge(page)} ${whereLineHtml(page)}</p>
        <p class="case-meta">Product match: ${escapeHtml(productLine)}</p>
      </div>
      <span class="pill pill-${report.verdict}">${escapeHtml(verdictLabel(report))}</span>
    </header>
    <p class="flag-total">${escapeHtml(flagCount(report.flags.length))}</p>
    <ul class="checks">
      ${renderChecks(report.checks)}
    </ul>
    ${renderLogoCompare(page, report.checks)}
    <div class="compare">
      <section>
        <h3>What we found</h3>
        <p>${escapeHtml(page.text)}</p>
        ${openLink(page)}
      </section>
      <section>
        <h3>What the Brand Hub holds</h3>
        <p class="hub-note">${escapeHtml(hub.note)}</p>
        <p>${escapeHtml(theirWords)}</p>
        ${product ? `<a href="${escapeHtml(product.url)}" target="_blank" rel="noreferrer">Catalogue page for ${escapeHtml(product.name)}</a>` : ""}
      </section>
    </div>`;
}

function renderCompetitorCase(report) {
  const page = report.page;
  const engagement = page.engagement || {};
  const topics = splitTopics(page.topic).join(" · ") || "No topic labels";
  const language = (report.checks || []).find((check) => check.id === "language");
  const toneChecks = language ? [language] : [];

  document.getElementById("case").innerHTML = `
    <header class="case-head">
      <div>
        <p class="eyebrow">Competitor tone · ${escapeHtml(page.sourceType || "Social")}</p>
        <h2>${escapeHtml(page.title)}</h2>
        <p class="case-meta">${brandBadge(page)} ${whereLineHtml(page)}</p>
        <p class="case-meta">Platform: ${escapeHtml(platformOf(page))} · Topics: ${escapeHtml(topics)}</p>
        <p class="case-meta">${Number(engagement.likes) || 0} likes · ${Number(engagement.comments) || 0} comments</p>
      </div>
      <span class="pill pill-${report.verdict}">${escapeHtml(verdictLabel(report))}</span>
    </header>
    <p class="flag-total">${escapeHtml(flagCount(report.flags.length))} · Tone only — not scored against the Alfa Brand Hub</p>
    <ul class="checks">
      ${renderChecks(toneChecks)}
    </ul>
    <div class="compare compare-single">
      <section>
        <h3>Post text</h3>
        <p>${escapeHtml(page.text)}</p>
        ${openLink(page)}
      </section>
    </div>`;
}

function kpi(label, value, note, accent) {
  const tone = accent ? " kpi-accent" : "";
  return `<article class="kpi${tone}"><p>${escapeHtml(label)}</p><strong>${escapeHtml(String(value))}</strong><span>${escapeHtml(note)}</span></article>`;
}

function speakerOf(page) {
  if (page.channel === "social") return "social";
  return page.speaker || "website";
}

function isCompetitorBrand(page) {
  return COMPETITOR_BRANDS.has(String(page?.brand || "").toLowerCase());
}

function brandOf(page) {
  const brand = String(page?.brand || "").toLowerCase();
  if (COMPETITOR_BRANDS.has(brand)) return brand;
  if (brand === "alfa-laval") return "alfa-laval";
  return "alfa-laval";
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

function countLabels(values) {
  const counts = new Map();
  for (const value of values) {
    const key = String(value || "").trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, count]) => ({ id: label, label, count }));
}

function sourceLine(page) {
  const speaker = speakerOf(page);
  const label = SPEAKER_ROW[speaker] || "Website";
  if (isCompetitorBrand(page)) return page.sourceType || "Social";
  if (speaker === "social") return page.sourceType || label;
  if (speaker === "website") return `${label} · ${page.sourceType}`;
  return label;
}

function liveUrl(page) {
  const url = page.url || "";
  if (!/^https?:\/\//i.test(url)) return "";
  if (url.includes("example.com")) return "";
  return url;
}

function whereLineHtml(page) {
  const country = escapeHtml(page.country || "Country not recorded");
  const site = escapeHtml(page.site || "Site not recorded");
  const url = liveUrl(page);
  const siteHtml = url
    ? `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${site}</a>`
    : site;
  return `${country} · ${siteHtml}`;
}

function openLink(page) {
  const url = liveUrl(page);
  if (url) return `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">Open this page</a>`;
  return `<p class="sample-note">Written example. No live page to open.</p>`;
}

function renderLogoCompare(page, checks) {
  const logoCheck = checks.find((check) => check.id === "logo");
  const image = page.logo && page.logo.image;
  if (!logoCheck || !logoCheck.flags.length || !isAssetPath(image)) return "";
  const foundLabel = page.logo.imageLabel || "The Alfa Laval logo on this page.";
  const sample = page.origin === "seeded"
    ? `<p class="sample-note">Written example. This is the mark we recorded, not a photo of a live page.</p>`
    : "";
  return `
    <div class="logo-compare">
      <figure>
        <figcaption>On this page</figcaption>
        <div class="logo-frame">
          <img src="${escapeHtml(image)}" alt="${escapeHtml(foundLabel)}">
        </div>
        <p>${escapeHtml(foundLabel)}</p>
        ${sample}
      </figure>
      <figure>
        <figcaption>Brand Hub logo</figcaption>
        <div class="logo-frame logo-frame-current">
          <img src="/assets/alfa-laval-logo.svg" alt="Brand Hub logo">
        </div>
        <p>What the Brand Agent compares against.</p>
      </figure>
    </div>`;
}

function isAssetPath(value) {
  return typeof value === "string"
    && (value.startsWith("assets/") || value.startsWith("/assets/"))
    && !value.includes("..");
}

function flagCount(count) {
  if (count === 0) return "0 flags";
  if (count === 1) return "1 flag";
  return `${count} flags`;
}

function renderChecks(checks) {
  let number = 1;
  return checks.map((check) => {
    const html = renderCheck(check, number);
    number += check.flags.length;
    return html;
  }).join("");
}

function renderCheck(check, start) {
  if (!check.flags.length) {
    return `<li class="check check-pass"><strong>${escapeHtml(check.label)}</strong><span>${escapeHtml(check.pass || "Matches")}</span></li>`;
  }
  const details = check.flags.map((flag, index) => {
    const ground = flag.productName && flag.hubSnippet
      ? ` <i class="flag-ground">Hub (${escapeHtml(flag.productName)}): ${escapeHtml(flag.hubSnippet)}</i>`
      : "";
    return `<span><b>${start + index}.</b> ${escapeHtml(flag.detail)}${ground}</span>`;
  }).join("");
  return `<li class="check check-flag"><strong>${escapeHtml(check.label)}</strong><div>${details}</div></li>`;
}

function excerpt(text, max) {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/\s+\S*$/, "") + "…";
}

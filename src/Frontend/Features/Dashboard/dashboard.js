/**
 * Dashboard
 * ---------
 * Draws one screen: brand guideline health, the score, the connection cards,
 * the queue, and the open case. Wilmer: do not put a new brand rule in this
 * file. The Brand Agent already decided. This file only presents verdict,
 * reasons, and the pass share from ScoringService.
 *
 * The cards say Stand-in or Waiting on purpose. Brand Hub, Brand Agent,
 * and a live social feed are not connected.
 *
 * "On brand by source" is a count, not a new check. The groups are:
 *   alfa-laval   Alfa Laval's own site
 *   distributor  a distributor page
 *   partner      a company that works with Alfa Laval. Still checked.
 *                Harbour Hygienic is Review, so Partners is 0 of 1.
 *   website      any other site, such as a spare-parts listing
 *   social       a post. Seeded rows are samples. Live rows need Kim's feed.
 * The chip is "passed of total" for that group. Review does not pass.
 * The screen says "On brand by source". The field in sources.json is
 * still page.speaker.
 * Wilmer: set page.speaker in data/sources.json. This file only reads it.
 * A real http address is a link Kim can open. example.com is a written
 * sample and is not linked. Put the live URL in page.url when you have it.
 * When the logo check fails and page.logo.image points at a file under
 * assets/, the case shows that image beside the Brand Hub logo.
 * This file only displays it. It does not decide the mismatch.
 * A flag is one specific problem. The queue count is report.flags.length.
 * The open case numbers those same flags 1, 2, 3 so the count can be
 * matched to a line. Do not merge two problems into one sentence.
 * A row is New until Kim clicks it. The click is stored in this browser
 * under "brand-check-seen". A page he has not opened stays shaded, bold,
 * and labeled New. Opening the case on load does not clear New. Urgent
 * and In progress wait until Kim asks for them. On Databricks, store
 * seen on the finding as opened_at. alerts.js uses that column to stop
 * the alert and to decide reminders. A click that only writes this
 * browser key does not stop a Databricks alert.
 *
 * renderDashboard(reports, context) paints the current reports.
 * context.hub is the Brand Hub. context.score is the pass share.
 * bindDashboard() connects the Scan button and the queue.
 * Judgment stays on the Backend; this feature only presents API results.
 */

import { escapeHtml } from "@/Frontend/Components/escapeHtml";
import { openFinding } from "@/Frontend/Api/findingsApi";

const VERDICT_LABEL = {
  "on-brand": "On brand",
  "review": "Review",
  "mismatch": "Mismatch"
};

const VERDICT_RANK = {
  mismatch: 0,
  review: 1,
  "on-brand": 2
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

let selectedId = "";
const SEEN_KEY = "brand-check-seen";
let seenIds = loadSeen();
let filters = { speaker: "", country: "", checkId: "", brandScope: "alfa" };
let bound = false;

const COMPETITOR_BRANDS = new Set(["danfoss", "gea"]);

export function renderDashboard(reports, context) {
  syncSeenFromFindings(reports);
  if (!reports.length) {
    document.getElementById("kpis").innerHTML = "";
    const guidelines = document.getElementById("guidelines");
    if (guidelines) guidelines.innerHTML = "";
    const competitors = document.getElementById("competitors");
    if (competitors) competitors.innerHTML = "";
    document.getElementById("queue").innerHTML = "<p>No findings yet.</p>";
    return;
  }

  const alfaReports = reports.filter((report) => !isCompetitorBrand(report.page));
  const visible = sortBrandFirst(filterReports(reports));
  if (!selectedId || !visible.some((report) => report.page.id === selectedId)) {
    const firstProblem = visible.find((report) => report.verdict !== "on-brand")
      || alfaReports.find((report) => report.verdict !== "on-brand");
    selectedId = (firstProblem || visible[0] || alfaReports[0] || reports[0]).page.id;
  }

  renderCounts(alfaReports, context.score);
  renderGuidelines(context.score);
  renderLinks(alfaReports, context.hub);
  renderCompetitors(context.score);
  renderSpeakers(context.score);
  renderCoverage(context.score);
  renderFilterBar(reports, visible);
  renderQueue(visible);
  renderCase(reports.find((report) => report.page.id === selectedId), context.hub);
}

/**
 * Scan is a replay of the analysis so the room can see the engine run.
 * The pages are already collected. The button re-reads them and redraws.
 */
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
    const clear = event.target.closest("[data-filter-clear]");
    if (clear) {
      filters = { speaker: "", country: "", checkId: "", brandScope: "alfa" };
      renderDashboard(reports, context);
      return;
    }

    const scope = event.target.closest("[data-filter-brand-scope]");
    if (scope) {
      const value = scope.getAttribute("data-filter-brand-scope") || "alfa";
      filters.brandScope = filters.brandScope === value ? "alfa" : value;
      if (filters.brandScope === "competitors") {
        filters.speaker = "social";
      }
      renderDashboard(reports, context);
      return;
    }

    const chip = event.target.closest("[data-filter-speaker], [data-filter-country], [data-filter-check]");
    if (!chip) return;

    if (chip.hasAttribute("data-filter-speaker")) {
      const value = chip.getAttribute("data-filter-speaker") || "";
      filters.speaker = filters.speaker === value ? "" : value;
    } else if (chip.hasAttribute("data-filter-country")) {
      const value = chip.getAttribute("data-filter-country") || "";
      filters.country = filters.country === value ? "" : value;
    } else if (chip.hasAttribute("data-filter-check")) {
      const value = chip.getAttribute("data-filter-check") || "";
      filters.checkId = filters.checkId === value ? "" : value;
    }
    renderDashboard(reports, context);
  });
}

export function setScanning(isScanning) {
  const button = document.getElementById("scan");
  button.disabled = isScanning;
  button.textContent = isScanning ? "Scanning…" : "Scan collected pages";
  document.body.classList.toggle("is-scanning", isScanning);
}

function renderCounts(reports, score) {
  const review = reports.filter((report) => report.verdict === "review").length;
  const mismatch = reports.filter((report) => report.verdict === "mismatch").length;
  const owned = score.owned;
  const ownedNote = owned && owned.total
    ? `Owned/partner ${owned.share}% · All ${score.share}%`
    : `${score.passed} of ${score.total} passed`;
  document.getElementById("kpis").innerHTML = `
    ${kpi("Collected", score.total, "Pages in this run")}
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

function renderLinks(reports, hub) {
  const socialReports = reports.filter((report) => speakerOf(report.page) === "social");
  const socialLive = socialReports.some((report) => report.page.origin === "live");
  const socialState = socialReports.length === 0
    ? "Waiting"
    : socialLive
      ? `${socialReports.length} posts`
      : `${socialReports.length} samples`;
  const socialNote = socialReports.length === 0
    ? "Social waits for an approved feed."
    : socialLive
      ? "From the approved feed."
      : "Examples only. Not a live scrape.";
  document.getElementById("links").innerHTML = `
    ${linkCard("Brand Hub", "Stand-in", hub.note, "brand-book-open")}
    ${linkCard("Brand Agent", "Stand-in", "Returns On brand, Review, or Mismatch, with the reason.")}
    ${linkCard("Social feed", socialState, socialNote)}`;
}

function linkCard(title, state, note, openId) {
  const body = `<p>${escapeHtml(title)}</p><strong>${escapeHtml(state)}</strong><span>${escapeHtml(note)}</span>`;
  if (openId) {
    return `<button type="button" class="link-card" id="${escapeHtml(openId)}" aria-haspopup="dialog" aria-controls="brand-book-dialog">${body}</button>`;
  }
  return `<article class="link-card">${body}</article>`;
}

function kpi(label, value, note, accent) {
  const tone = accent ? " kpi-accent" : "";
  return `<article class="kpi${tone}"><p>${escapeHtml(label)}</p><strong>${escapeHtml(String(value))}</strong><span>${escapeHtml(note)}</span></article>`;
}

function renderCompetitors(score) {
  const node = document.getElementById("competitors");
  if (!node) return;
  const rollup = score.competitors;
  if (!rollup?.brands?.length) {
    node.innerHTML = "";
    return;
  }

  const cards = rollup.brands.map((brand) => {
    const topics = (brand.topics || []).slice(0, 3).map((topic) => topic.label).join(" · ") || "No themes";
    const platforms = (brand.platforms || []).slice(0, 3).map((item) => item.label).join(", ") || "—";
    const toneLabel = brand.brand === "alfa-laval" ? "On brand" : "Tone pass";
    return `
      <article class="competitor-card">
        <p class="competitor-name">${escapeHtml(brand.label)}</p>
        <strong>${brand.posts}</strong>
        <span class="competitor-metric">posts · ${brand.likes} likes · ${brand.comments} comments</span>
        <span class="competitor-tone"><b>${brand.toneShare}%</b> ${escapeHtml(toneLabel)} (${brand.tonePassed}/${brand.toneTotal})</span>
        <span class="competitor-topics">${escapeHtml(topics)}</span>
        <span class="competitor-platforms">${escapeHtml(platforms)}</span>
      </article>`;
  }).join("");

  const overlap = (rollup.topicOverlap || []).length
    ? `Topic overlap with Alfa: ${(rollup.topicOverlap || []).map(escapeHtml).join(" · ")}`
    : "No shared topic labels with Alfa Laval social in this run.";
  const competitorsActive = filters.brandScope === "competitors" ? " is-active" : "";

  node.innerHTML = `
    <div class="competitors-head">
      <div>
        <p class="competitors-label">Competitor social</p>
        <p class="competitors-note">${escapeHtml(rollup.note || "")}</p>
      </div>
      <button type="button" class="stat-chip${competitorsActive}" data-filter-brand-scope="competitors">
        <span>Show competitors in queue</span>
      </button>
    </div>
    <div class="competitors-cards">${cards}</div>
    <p class="competitors-overlap">${overlap}</p>`;
}

function speakerOf(page) {
  if (page.channel === "social") return "social";
  return page.speaker || "website";
}

function isCompetitorBrand(page) {
  return COMPETITOR_BRANDS.has(String(page?.brand || "").toLowerCase());
}

function sourceLine(page) {
  const speaker = speakerOf(page);
  const label = SPEAKER_ROW[speaker] || "Website";
  if (isCompetitorBrand(page)) {
    const brand = String(page.brand || "competitor");
    const brandLabel = brand.charAt(0).toUpperCase() + brand.slice(1);
    return `${brandLabel} · ${page.sourceType}`;
  }
  if (speaker === "social") return `${label} · ${page.sourceType}`;
  if (speaker === "website") return `${label} · ${page.sourceType}`;
  return label;
}

function renderCoverage(score) {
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
  document.getElementById("coverage").innerHTML = `
    <p>On brand by country</p>
    <ul>${chips}</ul>`;
}

function renderFilterBar(allReports, visible) {
  const scoped = filters.brandScope === "competitors"
    ? allReports.filter((report) => isCompetitorBrand(report.page))
    : allReports.filter((report) => !isCompetitorBrand(report.page));
  const active = filters.speaker || filters.country || filters.checkId || filters.brandScope === "competitors";
  const wrap = document.querySelector(".queue-wrap h2");
  if (!wrap) return;
  if (!active) {
    wrap.innerHTML = "Collected pages";
    return;
  }
  const parts = [];
  if (filters.brandScope === "competitors") parts.push("Competitors");
  if (filters.speaker) parts.push(SPEAKER_LABEL[filters.speaker] || filters.speaker);
  if (filters.country) parts.push(filters.country === "Worldwide" ? "Worldwide site" : filters.country);
  if (filters.checkId) parts.push(filters.checkId);
  wrap.innerHTML = `Collected pages <span class="queue-filter">${escapeHtml(parts.join(" · "))} · ${visible.length} of ${scoped.length} <button type="button" data-filter-clear>Clear</button></span>`;
}

function filterReports(reports) {
  return reports.filter((report) => {
    const competitor = isCompetitorBrand(report.page);
    if (filters.brandScope === "competitors") {
      if (!competitor) return false;
    } else if (competitor) {
      return false;
    }
    if (filters.speaker && speakerOf(report.page) !== filters.speaker) return false;
    if (filters.country && (report.page.country || "Country not recorded") !== filters.country) {
      return false;
    }
    if (filters.checkId) {
      const check = (report.checks || []).find((item) => item.id === filters.checkId);
      if (!check || check.applicable === false || !(check.flags || []).length) return false;
    }
    return true;
  });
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
    document.getElementById("queue").innerHTML = "<p>No pages match this brand filter.</p>";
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
        <span class="queue-type">${escapeHtml(sourceLine(report.page))}</span>
        <span class="pill pill-${report.verdict}">${VERDICT_LABEL[report.verdict]}</span>
        <span class="queue-count">${flagCount(report.flags.length)}</span>
      </div>`;
  }).join("");
  document.getElementById("queue").innerHTML = rows;
}

function renderCase(report, hub) {
  if (!report) {
    document.getElementById("case").innerHTML = "<p>Select a collected page.</p>";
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
        <p class="case-meta">${whereLineHtml(page)}</p>
        <p class="case-meta">Product match: ${escapeHtml(productLine)}</p>
      </div>
      <span class="pill pill-${report.verdict}">${VERDICT_LABEL[report.verdict]}</span>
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

/**
 * Stand-in Brand Agent checks. When the real agent returns a verdict and
 * reasons, BrandAgentService stops calling analyzePage(). Leave this until
 * that answer matches these checks.
 *
 * Rules come from the Brand Hub brand book (data/brand-book.json), not BrandRules.
 */

import { findMentions, normalize } from "@/Backend/Domain/CatalogueMatching";

/**
 * @param {object} page
 * @param {Array} catalogue
 * @param {object} book Brand book from BrandHubService
 * @returns {object} report { page, products, checks, flags, verdict }
 */
export function analyzePage(page, catalogue, book) {
  if (isCompetitorBrand(page)) {
    return analyzeCompetitorPage(page, book);
  }

  const products = findMentions(page.text, catalogue);
  const authentic = products.map((product) => normalize(
    `${product.words || ""} ${product.blurb || ""} ${product.headline || ""}`
  )).join(" \n ");

  const checks = [
    checkClaims(page, products, authentic, book),
    checkLogo(page, book),
    checkColors(page, book),
    checkLanguage(page, authentic, book)
  ];

  const flags = checks.flatMap((check) => check.flags);
  return {
    page,
    products,
    checks,
    flags,
    verdict: verdictFor(flags)
  };
}

/**
 * Competitor social is tone-only: language hype words as a proxy.
 * Claims, logo, and colour are not judged against the Alfa Brand Hub.
 * Verdicts are tone-pass / tone-flag — never On brand, Review, or Mismatch.
 */
function analyzeCompetitorPage(page, book) {
  const language = checkLanguage(page, "", book);
  const checks = [
    {
      id: "claims",
      label: "Claims",
      applicable: false,
      flags: [],
      pass: "Brand Agent: competitor posts are not checked against the Alfa Laval product catalogue."
    },
    {
      id: "logo",
      label: "Logo",
      applicable: false,
      flags: [],
      pass: "Brand Agent: competitor social is not checked for the Alfa Laval logo."
    },
    {
      id: "color",
      label: "Color",
      applicable: false,
      flags: [],
      pass: "Brand Agent: competitor social is not checked for Alfa Laval colour."
    },
    language
  ];
  const flags = checks.flatMap((check) => check.flags);
  return {
    page,
    products: [],
    checks,
    flags,
    verdict: flags.length ? "tone-flag" : "tone-pass"
  };
}

function verdictFor(flags) {
  if (flags.some((flag) => flag.severity === "high")) return "mismatch";
  if (flags.length) return "review";
  return "on-brand";
}

function checkClaims(page, products, authentic, book) {
  const flags = [];
  if (!products.length) {
    if (isSocial(page)) {
      return {
        id: "claims",
        label: "Claims",
        applicable: false,
        flags,
        pass: "Brand Agent: no product from the Brand Hub was named. On social, only language is checked until a product is named."
      };
    }
    flags.push({
      severity: "high",
      checkId: "claims",
      detail: "Brand Agent: this page does not name a product the Brand Hub holds."
    });
    return { id: "claims", label: "Claims", applicable: true, flags };
  }

  for (const claim of claimsIn(page.text, book)) {
    const claimNorm = normalize(claim);
    if (authentic.includes(claimNorm)) continue;

    const grounded = groundClaim(claimNorm, products);
    flags.push({
      severity: "high",
      checkId: "claims",
      productId: grounded.productId,
      productName: grounded.productName,
      hubSnippet: grounded.hubSnippet,
      claim,
      detail: `Brand Agent: “${claim}” is not in the Brand Hub entry for ${grounded.productName}.`
    });
  }

  return { id: "claims", label: "Claims", applicable: true, flags };
}

/**
 * Prefer the product whose hub copy is closest to the claim context;
 * fall back to the first matched product.
 */
function groundClaim(claimNorm, products) {
  let best = products[0];
  let bestScore = -1;

  for (const product of products) {
    const snippet = normalize(
      `${product.words || ""} ${product.blurb || ""} ${product.headline || ""}`
    );
    const score = claimOverlapScore(claimNorm, snippet);
    if (score > bestScore) {
      bestScore = score;
      best = product;
    }
  }

  const hubSnippet = excerpt(
    best.words || best.blurb || best.headline || "",
    160
  );

  return {
    productId: best.id || best.url || best.name,
    productName: best.name,
    hubSnippet
  };
}

function claimOverlapScore(claimNorm, snippet) {
  const tokens = claimNorm.split(/\s+/).filter(Boolean);
  if (!tokens.length) return 0;
  let hits = 0;
  for (const token of tokens) {
    if (snippet.includes(token)) hits += 1;
  }
  return hits;
}

function claimsIn(text, book) {
  const found = [];
  const numbers = text.matchAll(/\b\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:%|percent|times|bar)\b/gi);
  for (const match of numbers) found.push(match[0].replace(/\s+/g, " ").trim());

  const lower = text.toLowerCase();
  for (const phrase of book.claims?.phrases || []) {
    if (lower.includes(phrase)) found.push(phrase);
  }
  return [...new Set(found)];
}

function checkLogo(page, book) {
  if (isSocial(page)) {
    return {
      id: "logo",
      label: "Logo",
      applicable: false,
      flags: [],
      pass: "Brand Agent: social text is not checked for logo. Logo facts are not collected from Reddit."
    };
  }

  const logo = page.logo || {};
  const flags = [];
  const wordmarkShown = Boolean(logo.present) && logo.lockup !== "missing";
  const tolerance = book.colorTolerance;
  const logoColors = book.logo?.colors || [];
  const groundColor = book.logo?.ground || "#0B1128";
  const brandBlue = book.logo?.brandBlue || "#0068FF";
  let pass = "Matches";

  if (!wordmarkShown) {
    if (isAlfaLaval(page)) {
      flags.push({
        severity: "high",
        checkId: "logo",
        detail: "Brand Agent: the Brand Hub logo is missing from this Alfa Laval page."
      });
    } else {
      pass = "Brand Agent: no Alfa Laval logo on this page. Their own logo is fine. The logo is checked only when the page shows it.";
    }
  } else {
    if (logo.stretched) {
      flags.push({
        severity: "high",
        checkId: "logo",
        detail: "Brand Agent: this logo is stretched. The Brand Hub logo keeps its real proportions."
      });
    }
    if (logo.lockup === "old-wordmark") {
      flags.push({
        severity: "high",
        checkId: "logo",
        detail: "Brand Agent: this is an old Alfa Laval logo. The Brand Hub logo is the ALFA LAVAL mark in navy, or in white on a dark ground."
      });
    }
    if (logo.lockup === "recolored") {
      flags.push({
        severity: "high",
        checkId: "logo",
        detail: `Brand Agent: this logo has been recolored. The Brand Hub logo is navy ${groundColor}, or white on a dark ground.`
      });
    } else if (logo.color && !nearPalette(logo.color, logoColors, tolerance)) {
      flags.push({
        severity: "high",
        checkId: "logo",
        detail: `Brand Agent: this logo color ${logo.color} is not the Brand Hub navy or white.`
      });
    }
    if (logo.ground && !nearPalette(logo.ground, [groundColor], tolerance)) {
      const ground = String(logo.ground).toUpperCase();
      const away = Math.round(distance(hexToRgb(ground), hexToRgb(groundColor)));
      flags.push({
        severity: "high",
        checkId: "logo",
        detail: `Brand Agent: the letters match the logo in the Brand Hub, and the letters are white. The blue behind them is ${ground}. The Brand Hub logo is navy ${groundColor}. Two blues count as the same within a distance of ${tolerance}. This blue is ${away} away from navy, and it is not the brand blue ${brandBlue}.`
      });
    }
  }

  return { id: "logo", label: "Logo", applicable: true, flags, pass };
}

function checkColors(page, book) {
  const flags = [];
  let pass = "Matches";
  if (isSocial(page)) {
    return {
      id: "color",
      label: "Color",
      applicable: false,
      flags,
      pass: "Brand Agent: social text is not checked for colour. Colour is checked on Alfa Laval pages and on the logo when shown."
    };
  }
  if (!isAlfaLaval(page)) {
    pass = "Brand Agent: their own site colors are not checked. Color is checked against the Brand Hub, and on the Alfa Laval logo when a page shows it.";
    return { id: "color", label: "Color", applicable: false, flags, pass };
  }
  const palette = (book.palette || []).map((swatch) => swatch.hex);
  const tolerance = book.colorTolerance;
  const navy = book.logo?.ground || "#0B1128";
  const brandBlue = book.logo?.brandBlue || "#0068FF";
  for (const hex of page.colors || []) {
    if (!nearPalette(hex, palette, tolerance)) {
      flags.push({
        severity: "high",
        checkId: "color",
        detail: `Brand Agent: ${hex.toUpperCase()} is not a color in the Brand Hub. The brand blue is ${brandBlue} and the navy is ${navy}.`
      });
    }
  }
  return { id: "color", label: "Color", applicable: true, flags, pass };
}

function isAlfaLaval(page) {
  return page.speaker === "alfa-laval";
}

function isSocial(page) {
  return page.speaker === "social" || page.channel === "social";
}

const COMPETITOR_BRANDS = new Set(["danfoss", "gea"]);

function isCompetitorBrand(page) {
  return COMPETITOR_BRANDS.has(String(page?.brand || "").toLowerCase());
}

function checkLanguage(page, authentic, book) {
  const flags = [];
  const lower = normalize(page.text);
  const voice = book.voice || {};

  for (const word of voice.hypeWords || []) {
    if (lower.includes(word) && !authentic.includes(word)) {
      flags.push({
        severity: "low",
        checkId: "language",
        detail: `Brand Agent: “${word}” is not how the Brand Hub writes about this product.`
      });
    }
  }

  for (const pattern of voice.forbiddenPatterns || []) {
    const needle = normalize(pattern);
    if (!needle) continue;
    if (lower.includes(needle) && !authentic.includes(needle)) {
      flags.push({
        severity: "low",
        checkId: "language",
        detail: `Brand Agent: “${pattern}” breaks the Brand Hub voice. Prefer concrete terms about ${themeHint(voice)}.`
      });
    }
  }

  return { id: "language", label: "Language", applicable: true, flags };
}

function themeHint(voice) {
  const themes = voice.themes || [];
  if (!themes.length) return "efficiency, reliability, and uptime";
  if (themes.length === 1) return themes[0];
  if (themes.length === 2) return `${themes[0]} and ${themes[1]}`;
  return `${themes.slice(0, -1).join(", ")}, and ${themes[themes.length - 1]}`;
}

function excerpt(text, max) {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/\s+\S*$/, "") + "…";
}

function nearPalette(hex, allowed, tolerance) {
  const found = hexToRgb(hex);
  if (!found) return false;
  return allowed.some((swatch) => distance(found, hexToRgb(swatch)) <= tolerance);
}

function hexToRgb(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!match) return null;
  const value = match[1];
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16)
  ];
}

function distance(a, b) {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

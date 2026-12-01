/**
 * Brand book panel. Draws hub.book from the scan payload.
 * Voice/claims from brand-book.json; palette from data/al.json via the hub.
 * This feature only shows them.
 */

import { escapeHtml as esc } from "@/Frontend/Components/escapeHtml";

let book = null;
let dialog;
let catalogueCount = 0;

export function mountBrandBook(hub) {
  book = hub?.book || null;
  catalogueCount = hub?.catalogueCount || 0;
  if (!dialog) dialog = buildDialog();
  const links = document.getElementById("links");
  if (links && !links.dataset.brandBookBound) {
    links.dataset.brandBookBound = "1";
    links.addEventListener("click", (event) => {
      if (event.target.closest("#brand-book-open")) openDialog();
    });
  }
  document.addEventListener("keydown", onKey);
  paint();
}

export function refreshBrandBook(hub) {
  book = hub?.book || null;
  catalogueCount = hub?.catalogueCount || 0;
  paint();
}

function onKey(event) {
  if (event.key === "Escape") closeDialog();
}

function buildDialog() {
  const node = document.createElement("div");
  node.className = "brand-book-layer";
  node.id = "brand-book-dialog";
  node.hidden = true;
  node.innerHTML = `
    <div class="brand-book-backdrop" data-close="1"></div>
    <section class="brand-book-panel" role="dialog" aria-modal="true" aria-labelledby="brand-book-title">
      <header class="brand-book-head">
        <div>
          <p class="eyebrow">Brand Hub</p>
          <h2 id="brand-book-title">Brand book</h2>
        </div>
        <button type="button" class="brand-book-close" data-close="1" aria-label="Close">Close</button>
      </header>
      <div id="brand-book-body"></div>
    </section>
  `;
  document.body.appendChild(node);
  node.addEventListener("click", (event) => {
    if (event.target.closest("[data-close]")) closeDialog();
  });
  return node;
}

function openDialog() {
  if (!dialog) return;
  paint();
  dialog.hidden = false;
}

function closeDialog() {
  if (dialog) dialog.hidden = true;
}

function paint() {
  if (!dialog) return;
  const body = dialog.querySelector("#brand-book-body");
  const title = dialog.querySelector("#brand-book-title");
  if (!book) {
    title.textContent = "Brand book";
    body.innerHTML = `<p class="brand-book-lead">No brand book is loaded.</p>`;
    return;
  }

  title.textContent = book.title || "Brand book";
  const swatches = (book.palette || []).map((swatch) => `
    <li>
      <span class="swatch" style="background:${esc(swatch.hex)}" aria-hidden="true"></span>
      <span class="swatch-meta"><strong>${esc(swatch.name)}</strong><code>${esc(swatch.hex)}</code></span>
    </li>
  `).join("");

  const hype = (book.voice?.hypeWords || []).map((word) => `<li>${esc(word)}</li>`).join("");
  const phrases = (book.claims?.phrases || []).map((phrase) => `<li>${esc(phrase)}</li>`).join("");
  const sections = (book.sections || []).map((section) => `
    <article class="brand-book-section">
      <h3>${esc(section.title)}</h3>
      <p><span class="brand-book-do">Do.</span> ${esc(section.do)}</p>
      <p><span class="brand-book-dont">Don’t.</span> ${esc(section.dont)}</p>
    </article>
  `).join("");

  const logoColors = (book.logo?.colors || []).map((hex) => `<code>${esc(hex)}</code>`).join(" · ");

  body.innerHTML = `
    <p class="brand-book-demo">${esc(book.note || "Stand-in.")}</p>
    <p class="brand-book-lead">${esc(book.logo?.summary || "")}</p>
    <p class="brand-book-lead">Colour match tolerance: ${esc(String(book.colorTolerance))} (RGB distance). Catalogue: ${catalogueCount} product pages.</p>

    <h3>Palette</h3>
    <ul class="brand-book-swatches">${swatches}</ul>

    <h3>Logo</h3>
    <p class="brand-book-lead">Allowed ink: ${logoColors}. Ground: <code>${esc(book.logo?.ground || "")}</code>.</p>

    <h3>Voice</h3>
    <p class="brand-book-lead">${esc(book.voice?.summary || "")}</p>
    <p class="brand-book-kicker">Words the Brand Hub does not use</p>
    <ul class="brand-book-list">${hype}</ul>

    <h3>Claims that need proof</h3>
    <p class="brand-book-lead">${esc(book.claims?.summary || "")}</p>
    <ul class="brand-book-list">${phrases}</ul>

    <h3>Guidelines</h3>
    <div class="brand-book-sections">${sections}</div>
  `;
}

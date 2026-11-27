/**
 * One-shot Reddit collect for Round Two.
 * Writes data/reddit-live.json. Does not touch sources.json.
 * Tries public Reddit search.json (no API keys). If Reddit blocks that,
 * falls back to the public Pullpush archive of Reddit submissions.
 *
 * Usage: npm run collect:reddit
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");
const outPath = path.join(root, "data", "reddit-live.json");

const QUERY = '"Alfa Laval"';
const LIMIT = 25;
const TEXT_MAX = 2000;
const USER_AGENT = "brand-check/1.0 (Round Two demo; https://github.com/epsalgado/brand-check)";
const REDDIT_URL =
  `https://www.reddit.com/search.json?q=${encodeURIComponent(QUERY)}&sort=new&t=year&limit=${LIMIT}`;
const PULLPUSH_URL =
  `https://api.pullpush.io/reddit/search/submission/?q=${encodeURIComponent(QUERY)}&size=${LIMIT}&sort=desc&sort_type=created_utc`;

async function main() {
  const { posts, source, sourceNote } = await fetchPosts();
  const fetchedAt = new Date().toISOString().slice(0, 10);
  const pages = [];
  const seen = new Set();

  for (const post of posts) {
    const title = String(post.title || "").trim();
    if (!title) continue;
    const rawId = post.id || post.name;
    if (!rawId) continue;
    const id = `reddit-${String(rawId).replace(/^t3_/, "")}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const selftext = String(post.selftext || "").trim();
    let text = selftext && selftext !== "[removed]" && selftext !== "[deleted]"
      ? `${title}\n\n${selftext}`
      : title;
    if (text.length > TEXT_MAX) {
      text = text.slice(0, TEXT_MAX).replace(/\s+\S*$/, "") + "…";
    }

    const permalink = String(post.permalink || "");
    pages.push({
      id,
      origin: "live",
      channel: "social",
      sourceType: "Reddit post",
      speaker: "social",
      country: "Worldwide",
      site: "reddit.com",
      title,
      url: permalink
        ? (permalink.startsWith("http") ? permalink : `https://www.reddit.com${permalink}`)
        : `https://www.reddit.com/`,
      fetchedAt,
      text,
      colors: [],
      logo: { present: false, stretched: false, color: "", lockup: "missing" }
    });
  }

  const out = {
    fetchedAt,
    query: QUERY,
    source,
    note: `Live Reddit posts for Round Two (${sourceNote}). Approved social feed for the demo. Re-run npm run collect:reddit to refresh.`,
    pages
  };

  await writeFile(outPath, `${JSON.stringify(out, null, 2)}\n`, "utf8");
  console.log(`Wrote ${pages.length} Reddit posts to data/reddit-live.json (${source})`);
}

async function fetchPosts() {
  try {
    const posts = await fetchRedditListing(REDDIT_URL);
    return {
      posts,
      source: "reddit-search.json",
      sourceNote: "from public Reddit search.json"
    };
  } catch (redditError) {
    console.warn(`Reddit public JSON failed: ${redditError.message}`);
    console.warn("Falling back to Pullpush archive (still Reddit submissions, no API key).");
    const posts = await fetchPullpush();
    return {
      posts,
      source: "pullpush",
      sourceNote: "Reddit blocked public search.json; posts loaded from Pullpush archive"
    };
  }
}

async function fetchRedditListing(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json"
    }
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `status ${response.status}. Body: ${body.slice(0, 160)}`
    );
  }
  const payload = await response.json();
  const children = payload?.data?.children;
  if (!Array.isArray(children)) {
    throw new Error("Reddit search returned no post list.");
  }
  return children.map((child) => child?.data).filter(Boolean);
}

async function fetchPullpush() {
  const response = await fetch(PULLPUSH_URL, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json"
    }
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Pullpush failed (${response.status}). ${body.slice(0, 200)}`
    );
  }
  const payload = await response.json();
  const rows = Array.isArray(payload) ? payload : payload?.data;
  if (!Array.isArray(rows)) {
    throw new Error("Pullpush returned no post list.");
  }
  return rows;
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});

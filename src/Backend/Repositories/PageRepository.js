import { readJsonData } from "@/Backend/Persistence/JsonFileStore";

/**
 * Collected pages: seeded/live rows from sources.json, plus optional live
 * feeds when present:
 * - reddit-live.json (npm run collect:reddit)
 * - social-live.json (npm run import:social from the xlsx handoff)
 * - competitors-live.json (npm run import:competitors — Danfoss / GEA)
 */
export async function getAllPages() {
  const data = await readJsonData("sources.json");
  const sources = Array.isArray(data.pages) ? data.pages : [];
  const reddit = await loadOptionalPages("reddit-live.json");
  const social = await loadOptionalPages("social-live.json");
  const competitors = await loadOptionalPages("competitors-live.json");
  return mergeById(sources, reddit, social, competitors);
}

async function loadOptionalPages(fileName) {
  try {
    const data = await readJsonData(fileName);
    return Array.isArray(data.pages) ? data.pages : [];
  } catch (error) {
    if (error && (error.code === "ENOENT" || /ENOENT|no such file/i.test(String(error.message)))) {
      return [];
    }
    throw error;
  }
}

function mergeById(primary, ...extras) {
  const byId = new Map();
  for (const page of primary) {
    if (page?.id) byId.set(page.id, page);
  }
  for (const extra of extras) {
    for (const page of extra) {
      if (page?.id) byId.set(page.id, page);
    }
  }
  return [...byId.values()];
}

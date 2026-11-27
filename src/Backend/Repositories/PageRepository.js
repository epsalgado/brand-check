import { readJsonData } from "@/Backend/Persistence/JsonFileStore";

/**
 * Collected pages: seeded/live rows from sources.json, plus live Reddit
 * posts from reddit-live.json when that file exists (npm run collect:reddit).
 */
export async function getAllPages() {
  const data = await readJsonData("sources.json");
  const sources = Array.isArray(data.pages) ? data.pages : [];
  const reddit = await loadRedditPages();
  return mergeById(sources, reddit);
}

async function loadRedditPages() {
  try {
    const data = await readJsonData("reddit-live.json");
    return Array.isArray(data.pages) ? data.pages : [];
  } catch (error) {
    if (error && (error.code === "ENOENT" || /ENOENT|no such file/i.test(String(error.message)))) {
      return [];
    }
    throw error;
  }
}

function mergeById(primary, extra) {
  const byId = new Map();
  for (const page of primary) {
    if (page?.id) byId.set(page.id, page);
  }
  for (const page of extra) {
    if (page?.id) byId.set(page.id, page);
  }
  return [...byId.values()];
}

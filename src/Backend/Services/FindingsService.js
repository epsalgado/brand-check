import { markFindingOpened } from "@/Backend/Repositories/FindingsRepository";

export async function openFinding(pageId) {
  return markFindingOpened(pageId);
}

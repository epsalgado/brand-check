import { openFinding as openFindingService } from "@/Backend/Services/FindingsService";
import { jsonOk, jsonError } from "@/Backend/Middleware/httpError";

export async function openFinding(body) {
  try {
    const pageId = String(body?.pageId || body?.page_id || "").trim();
    if (!pageId) {
      return jsonError(new Error("pageId is required"), 400);
    }
    const result = await openFindingService(pageId);
    return jsonOk(result);
  } catch (error) {
    return jsonError(error);
  }
}

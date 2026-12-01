import { runScan } from "@/Backend/Services/ScanService";
import { askGenie, isLiveGenie } from "@/Backend/Services/GenieQueryService";
import { loadDownloads } from "@/Backend/Services/DownloadsService";
import { toGenieRequest, toGenieResponse } from "@/Backend/Dto/ScanDto";
import { jsonOk, jsonError } from "@/Backend/Middleware/httpError";

export async function postGenie(request) {
  try {
    const body = await request.json();
    const { question, reports: clientReports, conversationId } = toGenieRequest(body);
    if (!question) {
      return jsonError(new Error("question is required"), 400);
    }

    if (isLiveGenie()) {
      const answer = await askGenie(question, { conversationId });
      return jsonOk(toGenieResponse(answer));
    }

    let reports = clientReports;
    if (!reports) {
      const scan = await runScan();
      reports = scan.reports;
    }

    const downloads = await loadDownloads();
    const answer = await askGenie(question, { reports, downloads, conversationId });
    return jsonOk(toGenieResponse(answer));
  } catch (error) {
    return jsonError(error);
  }
}

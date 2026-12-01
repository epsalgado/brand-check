/**
 * API boundary shapes. Controllers map Service results through these.
 * Domain stays free of Next.js / HTTP types.
 */

export function toScanResponse({ hub, reports, score, dataSource }) {
  return {
    hub: toHubResponse(hub),
    reports,
    score,
    dataSource: dataSource || "json"
  };
}

export function toGenieRequest(body) {
  return {
    question: String(body?.question || "").trim(),
    reports: Array.isArray(body?.reports) ? body.reports : null,
    conversationId: body?.conversationId ? String(body.conversationId) : null
  };
}

export function toGenieResponse(answer) {
  return {
    text: answer.text || "",
    columns: answer.columns || null,
    rows: answer.rows || null,
    note: answer.note || null,
    conversationId: answer.conversationId || null,
    source: answer.source || "standin"
  };
}

export function toHubResponse(hub) {
  return {
    id: hub.id,
    status: hub.status,
    label: hub.label,
    note: hub.note,
    catalogueCount: hub.catalogue.length,
    book: hub.book
  };
}

export function toDownloadsResponse(rows) {
  return { rows };
}

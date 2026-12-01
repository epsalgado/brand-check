export async function openFinding(pageId) {
  const response = await fetch("/api/findings/open", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pageId })
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || `Open finding failed (${response.status})`);
  }
  return response.json();
}

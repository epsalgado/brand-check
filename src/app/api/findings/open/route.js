import { openFinding } from "@/Backend/Controllers/FindingsController";

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  return openFinding(body);
}

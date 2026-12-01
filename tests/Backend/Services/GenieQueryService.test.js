import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/Backend/Repositories/GenieRepository", () => ({
  genieIsConfigured: vi.fn(),
  askGenieSpace: vi.fn()
}));

import { askGenie, isLiveGenie } from "@/Backend/Services/GenieQueryService";
import {
  genieIsConfigured,
  askGenieSpace
} from "@/Backend/Repositories/GenieRepository";

describe("GenieQueryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it("routes to Databricks Genie when configured", async () => {
    genieIsConfigured.mockReturnValue(true);
    askGenieSpace.mockResolvedValue({
      text: "2 mismatches in Sweden",
      columns: null,
      rows: null,
      note: "from genie",
      conversationId: "conv-1",
      source: "databricks"
    });

    const answer = await askGenie("Which countries have mismatches?", {
      conversationId: null
    });

    expect(isLiveGenie()).toBe(true);
    expect(askGenieSpace).toHaveBeenCalledWith(
      "Which countries have mismatches?",
      null
    );
    expect(answer.source).toBe("databricks");
    expect(answer.conversationId).toBe("conv-1");
  });

  it("uses stand-in when Genie is not configured", async () => {
    genieIsConfigured.mockReturnValue(false);
    const reports = [
      {
        verdict: "mismatch",
        page: { country: "Sweden", speaker: "distributor" },
        products: []
      },
      {
        verdict: "on-brand",
        page: { country: "Sweden", speaker: "alfa-laval" },
        products: []
      }
    ];

    const answer = await askGenie("Which countries have mismatches?", {
      reports,
      downloads: []
    });

    expect(askGenieSpace).not.toHaveBeenCalled();
    expect(answer.source).toBe("standin");
    expect(answer.text).toMatch(/1 pages are a Mismatch/);
    expect(answer.rows?.[0]).toEqual(
      expect.objectContaining({ label: "Sweden", count: 1 })
    );
  });
});

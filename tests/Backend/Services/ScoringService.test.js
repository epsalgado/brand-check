import { describe, it, expect } from "vitest";
import { scoreRun } from "@/Backend/Services/ScoringService";

function report(verdict, page, checks = []) {
  return { verdict, page, checks, flags: checks.flatMap((check) => check.flags || []) };
}

describe("ScoringService", () => {
  it("counts only on-brand as passed", () => {
    const reports = [
      report("on-brand", { country: "Sweden", speaker: "alfa-laval" }),
      report("review", { country: "Sweden", speaker: "partner" }),
      report("mismatch", { country: "United States", speaker: "distributor" })
    ];
    const score = scoreRun(reports);
    expect(score.passed).toBe(1);
    expect(score.total).toBe(3);
    expect(score.share).toBe(33);
    expect(score.byCountry).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ country: "Sweden", passed: 1, total: 2 }),
        expect.objectContaining({ country: "United States", passed: 0, total: 1 })
      ])
    );
  });

  it("rolls up guideline pillars from applicable checks only", () => {
    const reports = [
      report("mismatch", { country: "Sweden", speaker: "distributor" }, [
        { id: "claims", label: "Claims", applicable: true, flags: [{ severity: "high" }] },
        { id: "logo", label: "Logo", applicable: true, flags: [] },
        { id: "color", label: "Color", applicable: false, flags: [] },
        { id: "language", label: "Language", applicable: true, flags: [] }
      ]),
      report("on-brand", { country: "Sweden", speaker: "social", channel: "social" }, [
        { id: "claims", label: "Claims", applicable: false, flags: [] },
        { id: "logo", label: "Logo", applicable: false, flags: [] },
        { id: "color", label: "Color", applicable: false, flags: [] },
        { id: "language", label: "Language", applicable: true, flags: [] }
      ])
    ];
    const score = scoreRun(reports);
    const claims = score.byCheck.find((item) => item.id === "claims");
    const logo = score.byCheck.find((item) => item.id === "logo");
    const color = score.byCheck.find((item) => item.id === "color");
    const language = score.byCheck.find((item) => item.id === "language");

    expect(claims).toEqual(expect.objectContaining({
      passed: 0, total: 1, flagCount: 1, share: 0
    }));
    expect(logo).toEqual(expect.objectContaining({
      passed: 1, total: 1, flagCount: 0, share: 100
    }));
    expect(color).toEqual(expect.objectContaining({
      passed: 0, total: 0, flagCount: 0, share: 0
    }));
    expect(language).toEqual(expect.objectContaining({
      passed: 2, total: 2, flagCount: 0, share: 100
    }));
  });

  it("splits by speaker with review and mismatch counts", () => {
    const reports = [
      report("on-brand", { country: "Sweden", speaker: "alfa-laval" }),
      report("review", { country: "Sweden", speaker: "partner" }),
      report("mismatch", { country: "United States", speaker: "distributor" }),
      report("on-brand", { country: "Worldwide", speaker: "social", channel: "social" })
    ];
    const score = scoreRun(reports);
    expect(score.bySpeaker).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ speaker: "alfa-laval", passed: 1, total: 1, review: 0, mismatch: 0 }),
        expect.objectContaining({ speaker: "partner", passed: 0, total: 1, review: 1, mismatch: 0 }),
        expect.objectContaining({ speaker: "distributor", passed: 0, total: 1, review: 0, mismatch: 1 }),
        expect.objectContaining({ speaker: "social", passed: 1, total: 1 })
      ])
    );
  });

  it("weights review softer than mismatch and reports owned share without social", () => {
    const reports = [
      report("on-brand", { country: "Sweden", speaker: "alfa-laval" }),
      report("review", { country: "Sweden", speaker: "partner" }),
      report("mismatch", { country: "United States", speaker: "distributor" }),
      report("on-brand", { country: "Worldwide", speaker: "social", channel: "social" })
    ];
    const score = scoreRun(reports);
    // weights: 1 + 0.5 + 0 + 1 = 2.5 / 4 = 62.5 → 63
    expect(score.weightedShare).toBe(63);
    expect(score.share).toBe(50);
    expect(score.owned).toEqual({ passed: 1, total: 3, share: 33 });
  });

  it("excludes competitor brands from main KPIs and rolls up competitor social", () => {
    const reports = [
      report("on-brand", {
        country: "Worldwide",
        speaker: "social",
        channel: "social",
        brand: "alfa-laval",
        sourceType: "LinkedIn post",
        topic: "Energy efficiency; Dairy",
        engagement: { likes: 10, comments: 2 }
      }),
      report("tone-flag", {
        country: "Worldwide",
        speaker: "social",
        channel: "social",
        brand: "danfoss",
        sourceType: "Facebook post",
        topic: "Energy efficiency",
        engagement: { likes: 26, comments: 1 }
      }),
      report("tone-pass", {
        country: "Worldwide",
        speaker: "social",
        channel: "social",
        brand: "gea",
        sourceType: "LinkedIn post",
        topic: "Dairy farming",
        engagement: { likes: 50, comments: 0 }
      }),
      report("mismatch", { country: "Sweden", speaker: "distributor" })
    ];
    const score = scoreRun(reports);
    expect(score.total).toBe(2);
    expect(score.passed).toBe(1);
    expect(score.share).toBe(50);

    const alfa = score.competitors.brands.find((item) => item.brand === "alfa-laval");
    const danfoss = score.competitors.brands.find((item) => item.brand === "danfoss");
    const gea = score.competitors.brands.find((item) => item.brand === "gea");
    expect(alfa).toEqual(expect.objectContaining({
      posts: 1, likes: 10, comments: 2, tonePassed: 1, toneShare: 100
    }));
    expect(danfoss).toEqual(expect.objectContaining({
      posts: 1, likes: 26, comments: 1, tonePassed: 0, toneShare: 0
    }));
    expect(gea).toEqual(expect.objectContaining({
      posts: 1, likes: 50, comments: 0, tonePassed: 1, toneShare: 100
    }));
    expect(score.competitors.topicOverlap).toEqual(
      expect.arrayContaining(["Energy efficiency"])
    );
  });
});

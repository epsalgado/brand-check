import { describe, it, expect } from "vitest";
import { analyzePage } from "@/Backend/Services/PageAnalysisService";
import book from "../../../data/brand-book.json";

const catalogue = [
  {
    name: "Compabloc",
    words: "compact heat exchanger 60 bar",
    blurb: "Compabloc",
    headline: "Compabloc"
  }
];

describe("PageAnalysisService", () => {
  it("returns on-brand when claims and logo pass for a reseller without Alfa Laval logo", () => {
    const report = analyzePage({
      speaker: "distributor",
      text: "We offer the Compabloc heat exchanger at 60 bar.",
      colors: ["#E87722"],
      logo: { present: false }
    }, catalogue, book);
    expect(report.verdict).toBe("on-brand");
    expect(report.products[0].name).toBe("Compabloc");
  });

  it("flags language as review (low severity only)", () => {
    const report = analyzePage({
      speaker: "distributor",
      text: "Compabloc is a game-changer at 60 bar.",
      colors: [],
      logo: { present: false }
    }, catalogue, book);
    expect(report.verdict).toBe("review");
    expect(report.flags.every((f) => f.severity === "low")).toBe(true);
    expect(report.flags.every((f) => f.checkId === "language")).toBe(true);
  });

  it("flags forbidden voice patterns as review", () => {
    const report = analyzePage({
      speaker: "distributor",
      text: "Compabloc at 60 bar is the world's best heat exchanger.",
      colors: [],
      logo: { present: false }
    }, catalogue, book);
    expect(report.verdict).toBe("review");
    expect(report.checks.find((c) => c.id === "language").flags.length).toBeGreaterThan(0);
    expect(report.flags[0].detail).toMatch(/world's best/i);
  });

  it("grounds claim flags to a matched product and hub snippet", () => {
    const multi = [
      {
        id: "compabloc",
        name: "Compabloc",
        words: "compact heat exchanger 60 bar",
        blurb: "Compabloc",
        headline: "Compabloc"
      },
      {
        id: "frontline",
        name: "FrontLine",
        words: "gasketed plate heat exchanger",
        blurb: "FrontLine",
        headline: "FrontLine"
      }
    ];
    const report = analyzePage({
      speaker: "distributor",
      text: "We sell Compabloc and FrontLine. Compabloc is food-grade certified.",
      colors: [],
      logo: { present: false }
    }, multi, book);
    expect(report.verdict).toBe("mismatch");
    const claimFlag = report.checks.find((c) => c.id === "claims").flags[0];
    expect(claimFlag.checkId).toBe("claims");
    expect(claimFlag.productName).toBeTruthy();
    expect(claimFlag.productId).toBeTruthy();
    expect(claimFlag.hubSnippet).toBeTruthy();
    expect(claimFlag.claim).toMatch(/food[- ]grade/i);
  });

  it("marks skipped logo and color checks as not applicable on social", () => {
    const report = analyzePage({
      speaker: "social",
      channel: "social",
      text: "Anyone here work with Alfa Laval equipment in dairy plants?",
      colors: [],
      logo: { present: false, lockup: "missing" }
    }, catalogue, book);
    expect(report.checks.find((c) => c.id === "logo").applicable).toBe(false);
    expect(report.checks.find((c) => c.id === "color").applicable).toBe(false);
    expect(report.checks.find((c) => c.id === "claims").applicable).toBe(false);
    expect(report.checks.find((c) => c.id === "language").applicable).toBe(true);
  });

  it("flags Element-style logo ground as mismatch", () => {
    const report = analyzePage({
      speaker: "distributor",
      text: "Compabloc at 60 bar.",
      colors: [],
      logo: {
        present: true,
        stretched: false,
        lockup: "official-wordmark",
        color: "#FFFFFF",
        ground: "#11387F"
      }
    }, catalogue, book);
    expect(report.verdict).toBe("mismatch");
    expect(report.checks.find((c) => c.id === "logo").flags.length).toBeGreaterThan(0);
  });

  it("does not check reseller site colors", () => {
    const report = analyzePage({
      speaker: "distributor",
      text: "Compabloc at 60 bar.",
      colors: ["#FF00FF"],
      logo: { present: false }
    }, catalogue, book);
    expect(report.checks.find((c) => c.id === "color").flags).toEqual([]);
  });

  it("treats social with no product as on-brand (language only)", () => {
    const report = analyzePage({
      speaker: "social",
      channel: "social",
      text: "Anyone here work with Alfa Laval equipment in dairy plants?",
      colors: [],
      logo: { present: false, lockup: "missing" }
    }, catalogue, book);
    expect(report.verdict).toBe("on-brand");
    expect(report.checks.find((c) => c.id === "claims").flags).toEqual([]);
    expect(report.checks.find((c) => c.id === "logo").flags).toEqual([]);
  });

  it("flags social hype as review without requiring a product", () => {
    const report = analyzePage({
      speaker: "social",
      channel: "social",
      text: "Alfa Laval is a game-changer for our plant.",
      colors: [],
      logo: { present: false, lockup: "missing" }
    }, catalogue, book);
    expect(report.verdict).toBe("review");
    expect(report.flags.every((f) => f.severity === "low")).toBe(true);
  });

  it("flags social product claims that are not in the hub", () => {
    const report = analyzePage({
      speaker: "social",
      channel: "social",
      text: "The Compabloc is food-grade certified for any dairy plant.",
      colors: [],
      logo: { present: false, lockup: "missing" }
    }, catalogue, book);
    expect(report.verdict).toBe("mismatch");
    expect(report.checks.find((c) => c.id === "claims").flags.length).toBeGreaterThan(0);
  });

  it("does not flag missing logo on social", () => {
    const report = analyzePage({
      speaker: "social",
      channel: "social",
      text: "Compabloc at 60 bar.",
      colors: [],
      logo: { present: false, lockup: "missing" }
    }, catalogue, book);
    expect(report.checks.find((c) => c.id === "logo").flags).toEqual([]);
    expect(report.checks.find((c) => c.id === "color").flags).toEqual([]);
  });

  it("tone-checks competitor social without Alfa catalogue claims", () => {
    const clean = analyzePage({
      brand: "danfoss",
      speaker: "social",
      channel: "social",
      text: "Electrification improves energy efficiency in maritime transport.",
      colors: ["#FF00FF"],
      logo: { present: false, lockup: "missing" }
    }, catalogue, book);
    expect(clean.verdict).toBe("tone-pass");
    expect(clean.products).toEqual([]);
    expect(clean.checks.find((c) => c.id === "claims").applicable).toBe(false);
    expect(clean.checks.find((c) => c.id === "logo").applicable).toBe(false);
    expect(clean.checks.find((c) => c.id === "color").applicable).toBe(false);

    const hype = analyzePage({
      brand: "gea",
      speaker: "social",
      channel: "social",
      text: "GEA CattleEye is a game-changer for dairy farms.",
      colors: [],
      logo: { present: false, lockup: "missing" }
    }, catalogue, book);
    expect(hype.verdict).toBe("tone-flag");
    expect(["on-brand", "review", "mismatch"]).not.toContain(hype.verdict);
    expect(hype.flags.every((flag) => flag.checkId === "language")).toBe(true);
  });
});

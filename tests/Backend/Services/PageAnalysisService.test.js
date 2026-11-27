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
});

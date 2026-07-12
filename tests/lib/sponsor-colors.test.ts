import { describe, it, expect } from "vitest";
import {
  TIER_COLORS,
  DEFAULT_TIER_COLOR,
  getTierBadgeClass,
  type TierColorId,
} from "@/lib/sponsor-colors";

describe("TIER_COLORS", () => {
  it("has a unique id for every entry", () => {
    const ids = TIER_COLORS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("includes the default tier color as a valid id", () => {
    const ids: string[] = TIER_COLORS.map((c) => c.id);
    expect(ids).toContain(DEFAULT_TIER_COLOR);
  });

  it("every entry has non-empty label, badge, and swatch strings", () => {
    for (const c of TIER_COLORS) {
      expect(c.label.length).toBeGreaterThan(0);
      expect(c.badge.length).toBeGreaterThan(0);
      expect(c.swatch.length).toBeGreaterThan(0);
    }
  });
});

describe("getTierBadgeClass", () => {
  it("returns the badge class for a known tier color", () => {
    const gold = TIER_COLORS.find((c) => c.id === "gold")!;
    expect(getTierBadgeClass("gold")).toBe(gold.badge);
  });

  it("returns the badge class for every known tier color id", () => {
    for (const c of TIER_COLORS) {
      expect(getTierBadgeClass(c.id)).toBe(c.badge);
    }
  });

  it("falls back to the silver-like default for an unknown color id", () => {
    expect(getTierBadgeClass("not-a-real-color")).toBe(
      "text-slate-300 border-slate-400/40 bg-slate-400/10"
    );
  });

  it("falls back to the default for an empty string", () => {
    expect(getTierBadgeClass("")).toBe(
      "text-slate-300 border-slate-400/40 bg-slate-400/10"
    );
  });

  it("TierColorId type covers every TIER_COLORS id", () => {
    const ids: TierColorId[] = TIER_COLORS.map((c) => c.id);
    expect(ids.length).toBe(TIER_COLORS.length);
  });
});

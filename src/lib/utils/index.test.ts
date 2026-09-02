import { describe, expect, it } from "vitest";
import {
  calculatePercentageChange,
  formatCurrency,
  generateSaleNumber,
  getInitials,
  slugify,
  truncate,
} from "./index";
import { DEFAULT_CURRENCY } from "@/lib/constants";

describe("formatCurrency", () => {
  it("formats to two decimal places", () => {
    expect(formatCurrency(1234.5)).toContain("1,234.50");
  });

  it("falls back to the default currency when none is given", () => {
    // Several call sites pass `business?.currency`, which is undefined
    // before the business has loaded.
    expect(formatCurrency(10, undefined)).toEqual(formatCurrency(10, DEFAULT_CURRENCY));
  });

  it("falls back when the currency is null", () => {
    expect(formatCurrency(10, null)).toEqual(formatCurrency(10, DEFAULT_CURRENCY));
  });

  it("honours an explicit currency", () => {
    expect(formatCurrency(10, "USD", "en-US")).toBe("$10.00");
  });

  it("handles zero and negative amounts", () => {
    expect(formatCurrency(0, "USD", "en-US")).toBe("$0.00");
    expect(formatCurrency(-5, "USD", "en-US")).toContain("5.00");
  });
});

describe("calculatePercentageChange", () => {
  it("computes an ordinary increase", () => {
    expect(calculatePercentageChange(150, 100)).toBe(50);
  });

  it("computes a decrease", () => {
    expect(calculatePercentageChange(50, 100)).toBe(-50);
  });

  it("reports 100% when growing from nothing", () => {
    expect(calculatePercentageChange(10, 0)).toBe(100);
  });

  it("reports 0% when both periods are empty", () => {
    expect(calculatePercentageChange(0, 0)).toBe(0);
  });
});

describe("generateSaleNumber", () => {
  it("matches the INV-<base36>-<suffix> shape", () => {
    expect(generateSaleNumber()).toMatch(/^INV-[0-9A-Z]+-[0-9A-Z]{1,3}$/);
  });

  it("does not repeat across a tight loop", () => {
    const seen = new Set(Array.from({ length: 200 }, () => generateSaleNumber()));
    expect(seen.size).toBe(200);
  });
});

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Acme Trading Co")).toBe("acme-trading-co");
  });

  it("strips punctuation", () => {
    expect(slugify("Bob's Shop & Co.")).toBe("bobs-shop-co");
  });

  it("trims leading and trailing separators", () => {
    expect(slugify("  --Hello--  ")).toBe("hello");
  });
});

describe("truncate", () => {
  it("leaves short strings alone", () => {
    expect(truncate("abc", 5)).toBe("abc");
  });

  it("appends an ellipsis when cutting", () => {
    expect(truncate("abcdefgh", 3)).toBe("abc...");
  });
});

describe("getInitials", () => {
  it("takes the first letter of the first two words", () => {
    expect(getInitials("Ada Lovelace")).toBe("AL");
  });

  it("caps at two characters", () => {
    expect(getInitials("Jean Baptiste Emmanuel Zorg")).toBe("JB");
  });
});

import { describe, expect, it } from "vitest";
import { rangeTrendDays, rangeWindow, type DashboardRange } from "./dashboard-range";

const ALL: DashboardRange[] = ["today", "7d", "30d", "month"];

describe("rangeWindow", () => {
  it.each(ALL)("returns an ordered current window for %s", (range) => {
    const { curStart, curEnd } = rangeWindow(range);
    expect(curStart.getTime()).toBeLessThanOrEqual(curEnd.getTime());
  });

  it.each(ALL)("returns an ordered comparison window for %s", (range) => {
    const { prevStart, prevEnd } = rangeWindow(range);
    expect(prevStart.getTime()).toBeLessThanOrEqual(prevEnd.getTime());
  });

  it.each(ALL)("places the comparison window before the current one for %s", (range) => {
    const { curStart, prevEnd } = rangeWindow(range);
    expect(prevEnd.getTime()).toBeLessThanOrEqual(curStart.getTime());
  });

  it("uses midnight today as the start of the today range", () => {
    const { curStart } = rangeWindow("today");
    expect(curStart.getHours()).toBe(0);
    expect(curStart.getMinutes()).toBe(0);
    expect(curStart.getSeconds()).toBe(0);
  });

  it("spans seven days for the 7d range", () => {
    const { curStart, curEnd } = rangeWindow("7d");
    const days = (curEnd.getTime() - curStart.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7, 5);
  });

  it("starts the month range on the first of the month", () => {
    const { curStart } = rangeWindow("month");
    expect(curStart.getDate()).toBe(1);
  });

  it("falls back to the month window for an unknown range", () => {
    const unknown = rangeWindow("nonsense" as DashboardRange);
    expect(unknown.curStart.getDate()).toBe(1);
  });
});

describe("rangeTrendDays", () => {
  it("uses a short trend for short ranges", () => {
    expect(rangeTrendDays("today")).toBe(7);
    expect(rangeTrendDays("7d")).toBe(7);
  });

  it("uses a month-long trend for longer ranges", () => {
    expect(rangeTrendDays("30d")).toBe(30);
    expect(rangeTrendDays("month")).toBe(30);
  });
});

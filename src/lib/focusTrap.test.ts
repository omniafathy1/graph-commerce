import { describe, expect, it } from "vitest";
import { nextFocusIndex } from "./focusTrap";

describe("nextFocusIndex", () => {
  it("moves forward", () => {
    expect(nextFocusIndex(0, 3, false)).toBe(1);
  });

  it("wraps from the last element to the first", () => {
    expect(nextFocusIndex(2, 3, false)).toBe(0);
  });

  it("moves backward", () => {
    expect(nextFocusIndex(2, 3, true)).toBe(1);
  });

  it("wraps from the first element to the last when going backward", () => {
    expect(nextFocusIndex(0, 3, true)).toBe(2);
  });

  it("enters at the start going forward when focus is outside", () => {
    expect(nextFocusIndex(-1, 3, false)).toBe(0);
  });

  it("enters at the end going backward when focus is outside", () => {
    expect(nextFocusIndex(-1, 3, true)).toBe(2);
  });

  it("returns -1 when nothing is focusable", () => {
    expect(nextFocusIndex(0, 0, false)).toBe(-1);
  });

  it("stays on a single element", () => {
    expect(nextFocusIndex(0, 1, false)).toBe(0);
    expect(nextFocusIndex(0, 1, true)).toBe(0);
  });
});
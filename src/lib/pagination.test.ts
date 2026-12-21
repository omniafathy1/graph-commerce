import { describe, expect, it } from "vitest";
import {
  cursorQueryParams,
  decodeCursor,
  encodeCursor,
  paginate,
} from "./pagination";

const row = (id: string, createdAt: number) => ({ id, createdAt });
const raw = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

describe("cursor", () => {
  it("round-trips a cursor, including ids with colons", () => {
    const cursor = { at: 1700000000000, id: "4:abc-123:5" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it("produces only URL-safe characters", () => {
    expect(encodeCursor({ at: 1, id: "???>>>:::" })).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it.each([undefined, null, ""])("treats %j as no cursor", (value) => {
    expect(decodeCursor(value)).toBeNull();
  });

  it("returns null for text that is not a cursor", () => {
    expect(decodeCursor("not-a-cursor")).toBeNull();
    expect(decodeCursor("%%%")).toBeNull();
  });

  it.each([
    ["missing at", { id: "x" }],
    ["at as a string", { at: "5", id: "x" }],
    ["negative at", { at: -1, id: "x" }],
    ["fractional at", { at: 1.5, id: "x" }],
    ["missing id", { at: 1 }],
    ["an array", []],
    ["null", null],
  ])("rejects a cursor with %s", (_name, value) => {
    expect(decodeCursor(raw(value))).toBeNull();
  });

  it("rejects an oversized id", () => {
    expect(decodeCursor(raw({ at: 1, id: "a".repeat(201) }))).toBeNull();
  });
});

describe("paginate", () => {
  it("returns everything and no cursor when there is no extra row", () => {
    const rows = [row("a", 3), row("b", 2)];
    const page = paginate(rows, 2);
    expect(page.items).toEqual(rows);
    expect(page.nextCursor).toBeNull();
  });

  it("drops the extra row and returns a cursor", () => {
    const page = paginate([row("a", 3), row("b", 2), row("c", 1)], 2);
    expect(page.items.map((r) => r.id)).toEqual(["a", "b"]);
    expect(page.nextCursor).not.toBeNull();
  });

  it("points the cursor at the last visible row", () => {
    const page = paginate([row("a", 3), row("b", 2), row("c", 1)], 2);
    expect(decodeCursor(page.nextCursor)).toEqual({ at: 2, id: "b" });
  });

  it("handles an empty result", () => {
    expect(paginate([], 20)).toEqual({ items: [], nextCursor: null });
  });
});

describe("cursorQueryParams", () => {
  it("sends neutral values when there is no cursor", () => {
    expect(cursorQueryParams(null, 20)).toEqual({
      hasCursor: false,
      at: 0,
      id: "",
      limit: 21,
    });
  });

  it("passes the cursor values through", () => {
    expect(cursorQueryParams({ at: 5, id: "x" }, 10)).toEqual({
      hasCursor: true,
      at: 5,
      id: "x",
      limit: 11,
    });
  });

  it("always asks for one extra row", () => {
    expect(cursorQueryParams(null, 1).limit).toBe(2);
  });
});
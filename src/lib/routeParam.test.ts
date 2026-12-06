import { describe, expect, it } from "vitest";
import { decodeRouteParam } from "./routeParam";

describe("decodeRouteParam", () => {
  it("decodes an encoded Neo4j-style element id", () => {
    expect(decodeRouteParam("%3Aabc-123%3A5%")).toBe("4:abc-123:5"); // (حسب شكل الـ ID عندك)
  });
  it("leaves a plain numeric id unchanged", () => {
    expect(decodeRouteParam("189")).toBe("189");
  });
});
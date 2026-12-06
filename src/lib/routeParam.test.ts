import { describe, expect, it } from "vitest";
import { decodeRouteParam } from "./routeParam";

describe("decodeRouteParam", () => {
  it("decodes an encoded Neo4j-style element id", () => {
    expect(decodeRouteParam("4%3Aabc-123%3A5")).toBe("4:abc-123:5");
  });

  it("leaves a plain numeric id unchanged", () => {
    expect(decodeRouteParam("189")).toBe("189");
  });

  it("leaves an already decoded id unchanged", () => {
    expect(decodeRouteParam("4:abc-123:5")).toBe("4:abc-123:5");
  });

  it("does not throw on a malformed escape sequence", () => {
    expect(decodeRouteParam("%E0%A4%A")).toBe("%E0%A4%A");
  });
});
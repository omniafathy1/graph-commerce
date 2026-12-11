import { describe, expect, it } from "vitest";
import { isSameOrigin, isSameOriginRequest } from "./csrf";

describe("isSameOrigin", () => {
  it("allows requests without an Origin header", () => {
    expect(isSameOrigin(null, "shop.example")).toBe(true);
  });

  it("allows an Origin whose host matches", () => {
    expect(isSameOrigin("https://shop.example", "shop.example")).toBe(true);
    expect(isSameOrigin("http://localhost:3000", "localhost:3000")).toBe(true);
  });

  it("rejects another site", () => {
    expect(isSameOrigin("https://evil.example", "shop.example")).toBe(false);
  });

  it("rejects a look-alike host", () => {
    expect(isSameOrigin("https://shop.example.evil.test", "shop.example")).toBe(false);
  });

  it("rejects the same host on another port", () => {
    expect(isSameOrigin("http://localhost:3001", "localhost:3000")).toBe(false);
  });

  it("rejects the opaque null origin", () => {
    expect(isSameOrigin("null", "shop.example")).toBe(false);
  });

  it("rejects a malformed Origin", () => {
    expect(isSameOrigin("not a url", "shop.example")).toBe(false);
  });

  it("rejects an Origin when the host is unknown", () => {
    expect(isSameOrigin("https://shop.example", null)).toBe(false);
  });
});

describe("isSameOriginRequest", () => {
  it("prefers x-forwarded-host over host", () => {
    const headers = new Headers({
      origin: "https://shop.example",
      "x-forwarded-host": "shop.example",
      host: "internal:3000",
    });
    expect(isSameOriginRequest(headers)).toBe(true);
  });

  it("falls back to host", () => {
    const headers = new Headers({
      origin: "http://localhost:3000",
      host: "localhost:3000",
    });
    expect(isSameOriginRequest(headers)).toBe(true);
  });
});
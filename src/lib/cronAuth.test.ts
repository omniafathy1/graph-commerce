import { describe, expect, it } from "vitest";
import { isAuthorizedCron } from "./cronAuth";

describe("isAuthorizedCron", () => {
  it("accepts the matching bearer token", () => {
    expect(isAuthorizedCron("Bearer s3cret", "s3cret")).toBe(true);
  });

  it("rejects everything when no secret is configured", () => {
    expect(isAuthorizedCron("Bearer undefined", undefined)).toBe(false);
    expect(isAuthorizedCron("Bearer ", "")).toBe(false);
  });

  it("rejects a missing header", () => {
    expect(isAuthorizedCron(null, "s3cret")).toBe(false);
  });

  it("rejects another authorization scheme", () => {
    expect(isAuthorizedCron("Basic s3cret", "s3cret")).toBe(false);
  });

  it("rejects a wrong token of the same length", () => {
    expect(isAuthorizedCron("Bearer s3creX", "s3cret")).toBe(false);
  });

  it("rejects a token of a different length without throwing", () => {
    expect(isAuthorizedCron("Bearer short", "a-much-longer-secret")).toBe(false);
  });
});
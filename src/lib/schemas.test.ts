import { describe, expect, it } from "vitest";
import { parseLogin, parseProductIdBody, parseSignup } from "./schemas";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

const validSignup = { name: "Sara", email: "Sara@Example.com", password: "secret1" };

describe("parseSignup", () => {
  it("accepts valid input and normalizes the email", () => {
    expect(parseSignup(form(validSignup))).toEqual({
      ok: true,
      data: { name: "Sara", email: "sara@example.com", password: "secret1" },
    });
  });

  it("trims the name", () => {
    const result = parseSignup(form({ ...validSignup, name: "  Sara  " }));
    expect(result.ok && result.data.name).toBe("Sara");
  });

  it("rejects a missing name", () => {
    expect(parseSignup(form({ ...validSignup, name: "  " })).ok).toBe(false);
  });

  it.each(["", "not-an-email", "a@b", "a b@c.com"])("rejects the email %j", (email) => {
    expect(parseSignup(form({ ...validSignup, email })).ok).toBe(false);
  });

  it("rejects a short password", () => {
    expect(parseSignup(form({ ...validSignup, password: "12345" })).ok).toBe(false);
  });

  it("accepts 72 bytes and rejects 73", () => {
    expect(parseSignup(form({ ...validSignup, password: "a".repeat(72) })).ok).toBe(true);
    expect(parseSignup(form({ ...validSignup, password: "a".repeat(73) })).ok).toBe(false);
  });

  it("counts bytes, not characters", () => {
    // Each Arabic character uses two bytes: 36 characters equal the 72-byte limit
    expect(parseSignup(form({ ...validSignup, password: "ا".repeat(36) })).ok).toBe(true);
    expect(parseSignup(form({ ...validSignup, password: "ا".repeat(37) })).ok).toBe(false);
  });

  it("does not alter the password", () => {
    const result = parseSignup(form({ ...validSignup, password: " secret1 " }));
    expect(result.ok && result.data.password).toBe(" secret1 ");
  });

  it("reports the first problem in field order", () => {
    const result = parseSignup(form({ name: "", email: "bad", password: "1" }));
    expect(result).toEqual({ ok: false, error: "الاسم مطلوب" });
  });
});

describe("parseLogin", () => {
  it("accepts valid input", () => {
    const result = parseLogin(form({ email: "A@B.com", password: "x" }));
    expect(result).toEqual({ ok: true, data: { email: "a@b.com", password: "x" } });
  });

  it("rejects an empty password", () => {
    expect(parseLogin(form({ email: "a@b.com", password: "" })).ok).toBe(false);
  });

  it("rejects an invalid email", () => {
    expect(parseLogin(form({ email: "nope", password: "x" })).ok).toBe(false);
  });
});

describe("parseProductIdBody", () => {
  it("accepts a product id, including Neo4j-style ids", () => {
    expect(parseProductIdBody({ productId: "4:abc-1:5" })).toEqual({
      ok: true,
      data: { productId: "4:abc-1:5" },
    });
  });

  it.each([
    ["an empty object", {}],
    ["a number", { productId: 5 }],
    ["null", null],
    ["an array", []],
    ["an empty id", { productId: "" }],
    ["an oversized id", { productId: "a".repeat(201) }],
  ])("rejects %s", (_name, body) => {
    expect(parseProductIdBody(body).ok).toBe(false);
  });

  it("drops unknown fields", () => {
    const result = parseProductIdBody({ productId: "x", role: "admin" });
    expect(result).toEqual({ ok: true, data: { productId: "x" } });
  });
});
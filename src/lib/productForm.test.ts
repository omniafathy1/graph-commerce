import { describe, expect, it } from "vitest";
import { parseProductForm } from "./productForm";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

const valid = {
  name: "Phone",
  description: "Good camera",
  category: "Electronics",
  price: "500",
};

describe("parseProductForm", () => {
  it("accepts a valid product", () => {
    const result = parseProductForm(form(valid));
    expect(result).toEqual({
      ok: true,
      data: { name: "Phone", description: "Good camera", category: "Electronics", price: 500 , stock: null,},
    });
  });

  it("trims whitespace from text fields", () => {
    const result = parseProductForm(form({ ...valid, name: "  Phone  " }));
    expect(result.ok && result.data.name).toBe("Phone");
  });

  it("allows an empty description", () => {
    expect(parseProductForm(form({ ...valid, description: "" })).ok).toBe(true);
  });

  it("rejects a missing or blank name", () => {
    expect(parseProductForm(form({ ...valid, name: "" })).ok).toBe(false);
    expect(parseProductForm(form({ ...valid, name: "   " })).ok).toBe(false);
  });

  it("rejects a name longer than 100 characters", () => {
    expect(parseProductForm(form({ ...valid, name: "a".repeat(101) })).ok).toBe(false);
    expect(parseProductForm(form({ ...valid, name: "a".repeat(100) })).ok).toBe(true);
  });

  it("rejects a description longer than 1000 characters", () => {
    expect(parseProductForm(form({ ...valid, description: "a".repeat(1001) })).ok).toBe(false);
  });

  it.each(["0", "-5", "12.5", "abc", ""])("rejects invalid price %j", (price) => {
    expect(parseProductForm(form({ ...valid, price })).ok).toBe(false);
  });

  it("rejects a missing category", () => {
    expect(parseProductForm(form({ ...valid, category: "" })).ok).toBe(false);
  });

  it("returns the submitted values on error so the form can refill", () => {
    const result = parseProductForm(form({ ...valid, price: "-1" }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.values).toMatchObject({ name: "Phone", price: "-1" });
    }
  });
    it("treats an empty stock as unlimited (null)", () => {
    const result = parseProductForm(form({ ...valid, stock: "" }));
    expect(result.ok && result.data.stock).toBeNull();
  });

  it.each(["-1", "2.5", "abc"])("rejects invalid stock %j", (stock) => {
    expect(parseProductForm(form({ ...valid, stock })).ok).toBe(false);
  });

  it("accepts zero stock", () => {
    const result = parseProductForm(form({ ...valid, stock: "0" }));
    expect(result.ok && result.data.stock).toBe(0);
  });

    it("rejects exponent notation in the price", () => {
    expect(parseProductForm(form({ ...valid, price: "1e3" })).ok).toBe(false);
  });

  it("trims the price", () => {
    const result = parseProductForm(form({ ...valid, price: " 500 " }));
    expect(result.ok && result.data.price).toBe(500);
  });

  it("rejects a price that cannot be stored exactly", () => {
    expect(parseProductForm(form({ ...valid, price: "99999999999999999999" })).ok).toBe(false);
  });

  it("rejects a stock written with a sign", () => {
    expect(parseProductForm(form({ ...valid, stock: "+5" })).ok).toBe(false);
  });
});

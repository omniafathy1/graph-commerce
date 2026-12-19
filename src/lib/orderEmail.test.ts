import { describe, expect, it } from "vitest";
import { renderOrderStatusEmail } from "./orderEmail";
import { statusLabel } from "./orderStatus";

describe("renderOrderStatusEmail", () => {
  it("names the new status in the subject", () => {
    const { subject } = renderOrderStatusEmail({ name: "Sara", toStatus: "shipped" });
    expect(subject).toContain(statusLabel("shipped"));
  });

  it("greets the customer by name", () => {
    const { text } = renderOrderStatusEmail({ name: "Sara", toStatus: "paid" });
    expect(text.startsWith("أهلًا Sara")).toBe(true);
  });

  it.each(["paid", "shipped", "delivered", "cancelled"])(
    "has a specific sentence for %s",
    (toStatus) => {
      const { text } = renderOrderStatusEmail({ name: "Sara", toStatus });
      expect(text).not.toContain("حالة طلبك الآن");
    }
  );

  it("falls back to a generic sentence for an unknown status", () => {
    const { text } = renderOrderStatusEmail({ name: "Sara", toStatus: "weird" });
    expect(text).toContain("حالة طلبك الآن: weird");
  });

  it("keeps line breaks in the name out of the message and the subject", () => {
    const { subject, text } = renderOrderStatusEmail({
      name: "Sara\r\nBcc: attacker@example.com",
      toStatus: "paid",
    });
    expect(text.split("\n")[0]).toBe("أهلًا Sara Bcc: attacker@example.com،");
    expect(subject).not.toContain("Sara");
  });

  it("limits the length of the name", () => {
    const { text } = renderOrderStatusEmail({ name: "a".repeat(500), toStatus: "paid" });
    expect(text.split("\n")[0].length).toBeLessThan(120);
  });

  it("uses a neutral greeting when the name is empty", () => {
    const { text } = renderOrderStatusEmail({ name: "  ", toStatus: "paid" });
    expect(text.startsWith("أهلًا عميلنا العزيز")).toBe(true);
  });
});
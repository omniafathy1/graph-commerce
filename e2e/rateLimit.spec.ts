import { consumeAttempt } from "../src/lib/rateLimit";
import { expect, test } from "@playwright/test";


test("concurrent attempts cannot exceed the limit", async () => {
  const key = `limit:e2e-${crypto.randomUUID()}@test.local`;

  const results = await Promise.all(
    Array.from({ length: 20 }, () => consumeAttempt(key, 5))
  );

  expect(results.filter((r) => r.allowed)).toHaveLength(5);
  expect(results.filter((r) => !r.allowed)).toHaveLength(15);
});
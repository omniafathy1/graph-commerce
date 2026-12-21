import { test, expect , type Page } from "@playwright/test";
import { cleanup, createTestProduct, getOutboxMessages, createProbeMessages, getProbeMessages, getStock, makeAdmin, markPendingOrdersPaid, resetLocalSignupLimit } from "./db";
import { addToCart, checkout, signup, uniqueEmail , login} from "./helpers";
import AxeBuilder from "@axe-core/playwright";


test.afterAll(async () => {
  await cleanup();
});

test("a customer can sign up, add to cart and check out", async ({ page }) => {
  const productId = await createTestProduct(null); // Create a product with unlimited stock
  await signup(page, uniqueEmail());

  await addToCart(page, productId);
  await page.goto("/cart");
  await expect(page.getByText("E2E Product")).toBeVisible();

  await page.getByRole("button", { name: "إتمام الطلب" }).click();
  await expect(page).toHaveURL(/order-confirmation/);
  await expect(page.getByRole('heading', { name: /تم الطلب بنجاح/ })).toBeVisible();
  await page.goto("/cart");
  await expect(page.getByText("العربة فاضية")).toBeVisible();
});

test("checkout is rejected when stock is not enough", async ({ page }) => {
  const productId = await createTestProduct(1);
  await signup(page, uniqueEmail());
  await addToCart(page, productId, 2);

  const { status } = await checkout(page);
  expect(status).toBe(409);
  expect(await getStock(productId)).toBe(1);
});

test("two buyers cannot oversell: stock never goes negative", async ({ browser }) => {
  const productId = await createTestProduct(3);

  // Separate browser contexts isolate each buyer's cookies
  const ctxA = await browser.newContext({ baseURL: "http://localhost:3000" });
  const ctxB = await browser.newContext({ baseURL: "http://localhost:3000" });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  await signup(pageA, uniqueEmail());
  await signup(pageB, uniqueEmail());
  await addToCart(pageA, productId, 2);
  await addToCart(pageB, productId, 2);

  const [a, b] = await Promise.all([checkout(pageA), checkout(pageB)]);

  const statuses = [a.status, b.status].sort();
  expect(statuses).toEqual([200, 409]);
  expect(await getStock(productId)).toBe(1);

  await ctxA.close();
  await ctxB.close();
});

test("logging out revokes the session even if the token was copied", async ({ browser }) => {
  const baseURL = "http://localhost:3000";
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await signup(page, uniqueEmail());

  const tokenCookie = (await ctx.cookies()).find((c) => c.name === "token");
  expect(tokenCookie).toBeTruthy();

  // An empty-cart checkout returns 400 for an authenticated user and 401 otherwise
  const probe = (request: { post: typeof page.request.post }) =>
    request.post("/api/checkout", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
    });

  expect((await probe(page.request)).status()).toBe(400);

  await page.getByRole("button", { name: "خروج" }).click();
  await expect
    .poll(async () => (await ctx.cookies()).some((c) => c.name === "token"))
    .toBe(false);

  const stolen = await browser.newContext({ baseURL });
  await stolen.addCookies([tokenCookie!]);
  expect((await probe(stolen.request)).status()).toBe(401);

  await ctx.close();
  await stolen.close();
});

test("logging out of other devices ends only the other sessions", async ({ browser }) => {
  const baseURL = "http://localhost:3000";
  const email = uniqueEmail();

  const ctxA = await browser.newContext({ baseURL });
  const pageA = await ctxA.newPage();
  await signup(pageA, email);

  const ctxB = await browser.newContext({ baseURL });
  const pageB = await ctxB.newPage();
  await login(pageB, email);

  // An empty-cart checkout returns 400 for an authenticated user and 401 otherwise
  const probe = (page: Page) =>
    page.request.post("/api/checkout", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
    });

  expect((await probe(pageA)).status()).toBe(400);
  expect((await probe(pageB)).status()).toBe(400);

  await pageA.goto("/account");
  await pageA.getByRole("button", { name: "تسجيل الخروج من الأجهزة الأخرى" }).click();
  await expect(pageA.getByText("الأجهزة المسجّلة (1)")).toBeVisible();

  await expect.poll(async () => (await probe(pageB)).status()).toBe(401);
  expect((await probe(pageA)).status()).toBe(400);

  await ctxA.close();
  await ctxB.close();
});

test("production serves the security headers and a hardened session cookie", async ({
  page,
  context,
}) => {
  test.skip(!process.env.CI, "headers and cookie flags differ in the dev server");

  const response = await page.goto("/");
  expect(response).not.toBeNull();
  const headers = response!.headers();

  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).not.toContain("unsafe-eval");
  expect(headers["content-security-policy-report-only"]).toBeUndefined();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");

  await signup(page, uniqueEmail());
  const token = (await context.cookies()).find((c) => c.name === "token");
  expect(token).toBeTruthy();
  expect(token?.httpOnly).toBe(true);
  expect(token?.secure).toBe(true);
  expect(token?.sameSite).toBe("Lax");
});

test("an admin can cancel an order and its stock is restored", async ({ page }) => {
  const productId = await createTestProduct(3);
  const email = uniqueEmail();
  await signup(page, email);
  await addToCart(page, productId, 2);

  const { status, body } = await checkout(page);
  expect(status).toBe(200);
  expect(await getStock(productId)).toBe(1);

  await makeAdmin(email);
  await page.goto("/admin/orders");

  const row = page.getByRole("row").filter({ hasText: email });
  
  await row.getByRole("button", { name: "إلغاء الطلب" }).click();

  await expect(row.getByText("ملغي")).toBeVisible();
  await expect.poll(() => getStock(productId)).toBe(3);

  const historyLink = row.getByRole("link", { name: "السجل" });
  const orderUrl = await historyLink.getAttribute("href");
  await page.goto(orderUrl!);

  await expect(page.getByRole("heading", { name: "سجل الطلب" })).toBeVisible();
  await expect(page.getByText("قيد الانتظار ← ملغي")).toBeVisible();
  await expect(page.locator("ol").getByText(email)).toBeVisible();

  const expectedStatus = process.env.OUTBOX_DELIVERY === "on" ? "sent" : "pending";
  await expect
    .poll(async () => (await getOutboxMessages(body.orderId))[0]?.status)
    .toBe(expectedStatus);

  const messages = await getOutboxMessages(body.orderId);
  expect(messages).toHaveLength(1);
  expect(JSON.parse(messages[0].payload)).toMatchObject({
    fromStatus: "pending", toStatus: "cancelled", actor: "admin",
  });
});

test("cancelling the same order twice at once restores stock only once", async ({ browser }) => {
  const baseURL = "http://localhost:3000";
  const productId = await createTestProduct(3);
  const email = uniqueEmail();

  const ctxA = await browser.newContext({ baseURL });
  const pageA = await ctxA.newPage();
  await signup(pageA, email);
  await addToCart(pageA, productId, 2);
  const { status, body } = await checkout(pageA);
  expect(status).toBe(200);
  expect(await getStock(productId)).toBe(1);

  await makeAdmin(email);

  // Use a separate session for the same account
  const ctxB = await browser.newContext({ baseURL });
  const pageB = await ctxB.newPage();
  await login(pageB, email);

  await pageA.goto("/admin/orders");
  await pageB.goto("/admin/orders");

  const cancel = (page: Page) =>
    page
      .getByRole("row")
      .filter({ hasText: email })
      .getByRole("button", { name: "إلغاء الطلب" })
      .click();

  await Promise.all([cancel(pageA), cancel(pageB)]);

  await expect.poll(() => getStock(productId)).toBe(3);
  // Allow the other concurrent request to finish before checking stock again
  await pageA.waitForTimeout(1500);
  expect(await getOutboxMessages(body.orderId)).toHaveLength(1);
  expect(await getStock(productId)).toBe(3);

  await ctxA.close();
  await ctxB.close();
});

test("the order history page opens from an encoded id", async ({ page }) => {
  const productId = await createTestProduct(null);
  const email = uniqueEmail();
  await signup(page, email);
  await addToCart(page, productId, 1);

  const { status, body } = await checkout(page);
  expect(status).toBe(200);
  await makeAdmin(email);

  await page.goto(`/admin/orders/${encodeURIComponent(body.orderId)}`);
  await expect(page.getByRole("heading", { name: "سجل الطلب" })).toBeVisible();
});

async function openFirstProductDialog(page: Page) {
  await page.goto("/");
  // Use the first card because the cached listing may contain unrelated products
  const card = page.locator('a[href^="/product/"]').first();
  await expect(card).toBeVisible();
  await card.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return { card, dialog };
}

const focusIsInsideDialog = (page: Page) =>
  page.evaluate(
    () => document.activeElement?.closest('[role="dialog"]') !== null
  );

test("the quick-view dialog traps focus and restores it on Escape", async ({ page }) => {
  await createTestProduct(null);
  const { card, dialog } = await openFirstProductDialog(page);

  await expect(dialog).toBeFocused();

  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    expect(await focusIsInsideDialog(page)).toBe(true);
  }
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Shift+Tab");
    expect(await focusIsInsideDialog(page)).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(card).toBeFocused();
});

test("the quick-view dialog has no detectable accessibility violations", async ({ page }) => {
  await createTestProduct(null);
  await openFirstProductDialog(page);

  const results = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

test("state-changing API routes reject cross-origin requests", async ({ page }) => {
  const productId = await createTestProduct(null);
  await signup(page, uniqueEmail());

  // Browsers set Origin when a request comes from another site
  const forgedRoutes = [
    ["post", "/api/cart/add"],
    ["delete", "/api/cart/delete"],
    ["post", "/api/checkout"],
  ] as const;

  for (const [method, url] of forgedRoutes) {
    const res = await page.request[method](url, {
      headers: {
        Origin: "https://evil.example",
        "Idempotency-Key": crypto.randomUUID(),
      },
      data: { productId },
    });
    expect(res.status(), `${method.toUpperCase()} ${url}`).toBe(403);
  }

  const cart = await (await page.request.get("/api/cart")).json();
  expect(cart.items ?? []).toHaveLength(0);

  expect((await page.request.post("/api/cart/add", { data: { productId } })).ok()).toBe(true);
});

test("a customer can cancel a pending order but not one that is already paid", async ({ page }) => {
  const productId = await createTestProduct(3);
  const email = uniqueEmail();
  await signup(page, email);
  await addToCart(page, productId, 2);
  expect((await checkout(page)).status).toBe(200);
  expect(await getStock(productId)).toBe(1);

  await page.goto("/orders");
  await page.getByRole("button", { name: "إلغاء الطلب" }).click();
  await expect.poll(() => getStock(productId)).toBe(3);
  await expect(page.getByText("ملغي")).toBeVisible();
  await expect(page.getByRole("button", { name: "إلغاء الطلب" })).toHaveCount(0);

  await addToCart(page, productId, 1);
  expect((await checkout(page)).status).toBe(200);
  await markPendingOrdersPaid(email);
  await page.goto("/orders");
  await expect(page.getByRole("button", { name: "إلغاء الطلب" })).toHaveCount(0);
});

test("a customer's orders are paginated and the older ones are reachable", async ({ page }) => {
  const productId = await createTestProduct(null);
  await signup(page, uniqueEmail());

  for (let i = 0; i < 11; i++) {
    await addToCart(page, productId);
    expect((await checkout(page)).status).toBe(200);
  }

  // All orders are pending, so count their cancellation buttons to verify pagination
  const cancelButtons = page.getByRole("button", { name: "إلغاء الطلب" });

  await page.goto("/orders");
  await expect(cancelButtons).toHaveCount(10);

  await page.getByRole("link", { name: "الطلبات الأقدم" }).click();
  await expect(page.getByRole("link", { name: "الصفحة الأولى" })).toBeVisible();
  await expect(cancelButtons).toHaveCount(1);
});

test("an outbox sweep needs the cron secret", async ({ request }) => {
  expect((await request.get("/api/outbox/process")).status()).toBe(401);
  const wrong = await request.get("/api/outbox/process", {
    headers: { authorization: "Bearer not-the-secret" },
  });
  expect(wrong.status()).toBe(401);
});

test("two concurrent sweeps never process the same message twice", async ({ request }) => {
  test.skip(
    process.env.OUTBOX_DELIVERY !== "on" || !process.env.CRON_SECRET,
    "the outbox only runs where it is switched on"
  );

  const ids = await createProbeMessages(6);
  const sweep = async () => {
    const res = await request.get("/api/outbox/process", {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    expect(res.status()).toBe(200);
  };
  await Promise.all([sweep(), sweep()]);

  const messages = await getProbeMessages(ids);
  expect(messages).toHaveLength(6);
  for (const message of messages) {
    expect(message.status).toBe("failed"); // an unknown type fails permanently
    expect(message.attempts).toBe(1); // claimed once, not once per sweep
  }
});

test.beforeEach(async () => {
  await resetLocalSignupLimit();
});


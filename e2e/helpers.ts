import { expect, type Page } from "@playwright/test";

export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@test.local`;
}

export async function signup(page: Page, email: string) {
  await page.goto("/signup");
  await page.getByPlaceholder("الاسم").fill("E2E User");
  await page.getByPlaceholder("الإيميل").fill(email);
  await page.getByPlaceholder("الباسورد (6 حروف على الأقل)").fill("123456");
  
// Wait for navigation and click simultaneously to prevent request cancellation
   await Promise.all([
    page.waitForURL("/", { timeout: 15000 }),
    page.getByRole("button", { name: "إنشاء حساب" }).click(),
  ]);
}

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByPlaceholder("الإيميل").fill(email);
  await page.getByPlaceholder("الباسورد").fill("123456");
  
  await Promise.all([
    page.waitForURL("/", { timeout: 15000 }),
    page.getByRole("button", { name: "دخول", exact: true }).click(),
  ]);
}

/** Add a product to the cart through the API instead of the UI */
export async function addToCart(page: Page, productId: string, times = 1) {
  for (let i = 0; i < times; i++) {
    const res = await page.request.post("/api/cart/add", {
      data: { productId },
    });
    expect(res.ok()).toBeTruthy();
  }
}

/** Submit checkout and return the response status and body */
export async function checkout(page: Page) {
  const res = await page.request.post("/api/checkout", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
  });
  return { status: res.status(), body: await res.json() };
}
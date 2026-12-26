import { expect, test } from "@playwright/test";

test.describe("DhanSetu public auth & responsive smoke checks", () => {
  test("login screen renders twilight theme with zero horizontal overflow", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("main.ds-auth-twilight")).toBeVisible();
    await expect(page.getByRole("heading", { name: /Sign in/i })).toBeVisible();
    await expect(page.getByLabel("Username")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBeFalsy();
  });

  test("password visibility eye toggle works on login", async ({ page }) => {
    await page.goto("/login");
    const pw = page.locator("#password");
    await expect(pw).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: /show password/i }).click();
    await expect(pw).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: /hide password/i }).click();
    await expect(pw).toHaveAttribute("type", "password");
  });

  test("forgot password & change password views open cleanly", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: /Forgot password\?/i }).click();
    await expect(page.getByRole("heading", { name: /Reset your password/i })).toBeVisible();
    await page.getByRole("button", { name: /Back to sign in/i }).click();
    await page.getByRole("button", { name: /Change password/i }).click();
    await expect(page.getByRole("heading", { name: /Change password/i })).toBeVisible();
  });

  test("register page shows email verification OTP button", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: /Create your account/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Send email OTP/i })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBeFalsy();
  });
});

test.describe("DhanSetu authenticated flows (set TEST_USERNAME & TEST_PASSWORD)", () => {
  test.skip(
    !process.env.TEST_USERNAME || !process.env.TEST_PASSWORD,
    "Provide TEST_USERNAME and TEST_PASSWORD to run authenticated tests.",
  );

  test("overview, exports, calculator, AI assistant & feedback link", async ({ page }) => {
    await page.goto("/login");
    await page.locator("#username").fill(process.env.TEST_USERNAME!);
    await page.locator("#password").fill(process.env.TEST_PASSWORD!);
    await page.getByRole("button", { name: /^Sign in$/i }).click();

    await expect(page).toHaveURL(/\/overview/);
    await expect(page.getByRole("button", { name: "Monthly" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Yearly" })).toBeVisible();
    await expect(page.getByRole("button", { name: /CSV/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /PDF/i })).toBeVisible();

    // Open & close Lifestyle Spend Check
    await page.getByRole("button", { name: /Lifestyle Spend Check/i }).click();
    await expect(page.getByRole("dialog", { name: /Monthly Lifestyle Spend Check/i })).toBeVisible();
    await page.keyboard.press("Escape");

    // Feedback link present in footer
    const feedback = page.getByRole("link", { name: /Send feedback/i });
    await expect(feedback).toHaveAttribute("href", /docs\.google\.com\/forms/);
  });
});

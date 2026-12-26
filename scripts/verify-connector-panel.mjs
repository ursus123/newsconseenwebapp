import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const base = new URL(
  process.env.ACCEPTANCE_BASE_URL || "https://staging.news-con-seen.com",
);
const password = process.env.ACCEPTANCE_PASSWORD;
if (!password)
  throw Error("Set ACCEPTANCE_PASSWORD for the administrator test account.");
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const page = await browser.newPage();
  const writes = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (
      r.method() === "POST" &&
      (/\/connectors\//.test(path) || path.endsWith("/etl_assets"))
    )
      writes.push(path);
  });
  await page.goto(new URL("/ETL", base).href, {
    waitUntil: "domcontentloaded",
  });
  await page.locator("input[type=email]").waitFor();
  assert.equal(new URL(page.url()).origin, base.origin);
  await page
    .locator("input[type=email]")
    .fill(process.env.ACCEPTANCE_EMAIL || "acceptance-admin@news-con-seen.com");
  await page.locator("input[type=password]").fill(password);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL((url) => !url.pathname.includes("login"));
  await page.goto(new URL("/ETL", base).href, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("button", { name: /Start with Connector/ }).click();
  await page.locator(".flow-card").first().click();
  const panel = page.locator(".cp-panel");
  const button = (name) =>
    panel.getByRole("button", { name, exact: true }).click();
  const select = async (provider) => {
    await panel.getByLabel("Search connectors").fill(provider);
    await panel.locator(".cp-cards button").first().click();
  };
  await select("PostgreSQL");
  await panel.locator('input[type="password"]').first().waitFor();
  await button("Expand panel");
  await button("Collapse panel");
  await button("Back to connector catalog");
  await select("Google Sheets");
  await button("Synced table");
  await panel.locator("select").selectOption("products");
  await button("Use table");
  await page
    .locator(".flow-card")
    .filter({ hasText: "Google Sheets" })
    .waitFor();
  await button("Back to connector catalog");
  await select("CSV Import");
  await panel
    .locator("input[type=file]")
    .setInputFiles({
      name: "test.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("name,price\nExample,25\n"),
    });
  await button("Transform sample locally");
  await button("Preview this step");
  await page.getByRole("cell", { name: "Example" }).waitFor();
  assert.equal(await page.locator(".flow-card").count(), 3);
  assert.equal(await page.locator(".react-flow__edge").count(), 2);
  assert.deepEqual(writes, []);
  console.log("Connector panel and local sample preview passed");
} finally {
  await browser.close();
}

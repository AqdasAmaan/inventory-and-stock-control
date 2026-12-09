import { chromium, type Page } from "playwright-core";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";

async function main() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Browser check requires local PostgreSQL.",
  );
  const admin = new Pool({ connectionString: url.href }),
    name = "stock_browser_" + randomUUID().replaceAll("-", "");
  const port = Number(process.env.BROWSER_TEST_PORT || 3108),
    base = "http://127.0.0.1:" + port;
  await admin.query("create database " + name);
  url.pathname = "/" + name;
  const env = {
    ...process.env,
    DATABASE_URL: url.href,
    AUTH_MODE: "local",
    DEMO_MANAGER_PASSWORD: randomUUID(),
    DEMO_STAFF_PASSWORD: randomUUID(),
  };
  let server: ReturnType<typeof spawn> | undefined,
    browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    execFileSync(process.execPath, ["--import", "tsx", "scripts/setup.ts"], {
      env,
      stdio: "inherit",
    });
    server = spawn(
      process.execPath,
      [
        "node_modules/next/dist/bin/next",
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        String(port),
      ],
      { env, stdio: "inherit", windowsHide: true },
    );
    for (let tries = 0; tries < 60; tries++) {
      if (server.exitCode !== null) throw Error("Test server exited.");
      if (
        await fetch(base + "/login")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await new Promise((r) => setTimeout(r, 250));
    }
    const executable =
      process.env.BROWSER_EXECUTABLE ||
      [
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
        "/usr/bin/chromium",
        "/usr/bin/google-chrome",
      ].find(existsSync);
    browser = await chromium.launch({
      executablePath: executable,
      headless: true,
    });
    const page = await browser.newPage();
    async function signIn(p: Page, role: "manager" | "staff") {
      await p.goto(base + "/login");
      await p.getByLabel("Email").fill(role + "@stockroom.example");
      await p
        .getByLabel("Password")
        .fill(
          role === "manager"
            ? env.DEMO_MANAGER_PASSWORD
            : env.DEMO_STAFF_PASSWORD,
        );
      await p.getByRole("button", { name: "Sign in" }).click();
      await p.getByRole("heading", { name: "Overview", exact: true }).waitFor();
    }
    await signIn(page, "manager");
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("heading", { name: "Staff assignments" }).waitFor();
    await page.getByRole("link", { name: "Inventory", exact: true }).click();
    await page.getByText("Create item", { exact: true }).first().click();
    const form = page
      .locator("form")
      .filter({ has: page.getByRole("button", { name: "Create item" }) });
    await form.getByLabel("SKU").fill("WEB-101");
    await form.getByLabel("Item name").fill("Browser fixture");
    await form.getByLabel("Unit of measure").fill("each");
    await form.getByLabel("Reorder level").fill("5");
    await form.getByLabel("Category").selectOption({ label: "Packaging" });
    await form.getByRole("button").click();
    await form.getByRole("link", { name: "Open item" }).click();
    await page.waitForURL(/\/items\/\d+$/);
    const itemUrl = page.url();
    await page.getByRole("heading", { name: "Browser fixture" }).waitFor();
    await page.goto(base + "/settings");
    await page.getByText("Packaging", { exact: true }).click();
    const rename = page.locator("details[open] form");
    await rename.getByLabel("Name").fill("Shipping supplies");
    await rename.getByRole("button", { name: "Rename" }).click();
    await page.getByText("Shipping supplies", { exact: true }).waitFor();
    const staff = await browser.newPage();
    await signIn(staff, "staff");
    await staff.goto(itemUrl);
    await staff
      .getByText("Category renamed from “Packaging” to “Shipping supplies”")
      .waitFor();
    const movement = staff
      .locator("form")
      .filter({ has: staff.getByRole("button", { name: "Record movement" }) });
    await movement.getByLabel("Quantity").fill("10");
    await movement.getByRole("button").click();
    await staff.getByText("10 each on hand", { exact: true }).waitFor();
    // A failed issue must never switch back to a receipt on retry.
    await staff.setViewportSize({ width: 390, height: 844 });
    const kind = movement.getByLabel("Movement type");
    const quantity = movement.getByLabel("Quantity");
    await kind.selectOption("issue");
    await movement
      .getByLabel("Issue from")
      .selectOption({ label: "Retail floor" });
    await quantity.fill("11");
    await movement.getByRole("button").click();
    await movement
      .getByRole("alert")
      .filter({ hasText: "Insufficient stock" })
      .waitFor();
    await movement.locator("input[aria-invalid=true]:focus").waitFor();
    assert.equal(await kind.inputValue(), "issue");
    assert.equal(await quantity.inputValue(), "11");
    assert.equal(
      await movement
        .locator("select[name=location_id] option:checked")
        .innerText(),
      "Retail floor",
    );
    assert.ok(
      await staff.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await staff
      .getByLabel("Note", { exact: true })
      .fill("Count verified on shelf");
    await staff.getByRole("button", { name: "Add note" }).click();
    await staff.getByText("Count verified on shelf", { exact: true }).waitFor();
    assert.equal((await staff.goto(base + "/settings"))?.status(), 404);
    const rejected = await staff.request.post(base + "/api/import", {
      multipart: {
        kind: "items",
        file: {
          name: "items.csv",
          mimeType: "text/csv",
          buffer: Buffer.from("sku"),
        },
      },
    });
    assert.equal(rejected.status(), 403);
    await page.goto(base + "/files");
    const upload = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Import receipts" }) });
    await upload.getByLabel("CSV file").setInputFiles({
      name: "receipts.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "sku,location,quantity\nWEB-101,Main warehouse,1\nBAD,Main warehouse,3\nWEB-101,Retail floor,2",
      ),
    });
    await upload.getByRole("button", { name: "Import CSV" }).click();
    await upload.getByText("2 of 3 rows imported").waitFor();
    await upload.getByText("2 accepted", { exact: true }).waitFor();
    await upload.getByText("1 rejected", { exact: true }).waitFor();
    await upload
      .getByRole("row")
      .filter({ hasText: "Row 3" })
      .getByText("Unknown SKU: BAD")
      .waitFor();
    const exported = await page.request.get(base + "/api/export");
    assert.equal(exported.status(), 200);
    assert.match(await exported.text(), /WEB-101/);
    await staff.goto(base + "/items");
    const initialCount = Number(await staff.locator("nav b").innerText());
    assert.ok(initialCount > 0);
    await page.getByRole("link", { name: /Low stock/ }).click();
    await page.getByRole("button", { name: "Dismiss" }).first().click();
    const remaining = initialCount - 1;
    const badgeText = new RegExp("^" + remaining + "$");
    await page.locator("nav b").filter({ hasText: badgeText }).waitFor();
    await staff.getByRole("link", { name: /Low stock/ }).click();
    await staff.getByText(remaining + " open", { exact: true }).waitFor();
    await staff
      .locator("nav b")
      .filter({ hasText: badgeText })
      .waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login");
    assert.equal(
      (await page.request.get(base + "/api/alerts/count")).status(),
      401,
    );
    assert.equal((await page.request.get(base + "/api/export")).status(), 401);
    console.log(
      "Browser checks passed for manager and staff, item creation, movement, audit note, permissions, mixed CSV import, export, alerts and logout.",
    );
  } finally {
    await browser?.close();
    if (server && server.exitCode === null) {
      const closed = once(server, "exit");
      server.kill();
      await closed;
    }
    await admin.query("drop database " + name + " with (force)");
    await admin.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

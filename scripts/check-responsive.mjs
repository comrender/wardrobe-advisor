import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const baseUrl = process.argv[2] ?? "http://localhost:8787";
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
});
try {
  for (const [width, height] of [[320, 690], [390, 844], [768, 1024], [1440, 900]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1000 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(baseUrl);
    await page.locator(".outfit-card").first().waitFor();
    const layoutWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(layoutWidth <= width + 1, `Page exceeds ${width}px viewport by ${layoutWidth - width}px`);
    const add = page.getByRole("button", { name: /add one item/i });
    await add.click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.ok(await add.evaluate(el => el === document.activeElement), "Dialog must restore focus");
    const story = page.locator(".maya-correction");
    await story.getByRole("button", { name: /too warm.*blazer/i }).click();
    await story.locator(".maya-correction__plan").waitFor();
    const pieces = await story.locator(".maya-correction__pieces").innerText();
    assert.match(pieces, /sage overshirt/i);
    assert.doesNotMatch(pieces, /blazer/i);
    for (const unchanged of ["Ivory camp shirt", "Navy wide trousers", "Black soft loafers"]) {
      assert.ok(pieces.includes(unchanged));
    }
    const laundryAction = page.getByRole("button", { name: /mark .* in laundry/i }).first();
    const item = (await laundryAction.getAttribute("aria-label")).slice(5, -11);
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith("/api/recommend") && response.ok()),
      laundryAction.click(),
    ]);
    await page.reload();
    await page.locator(".outfit-card").first().waitFor();
    assert.ok(!(await page.locator(".outfit-card .outfit-piece strong").allTextContents()).includes(item));
    await page.getByRole("button", { name: "Undo last wardrobe change" }).click();
    await page.getByRole("button", { name: `Mark ${item} in laundry` }).waitFor();
    if (width === 390) {
      await add.click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("input[type=file]").setInputFiles({
        name: "Smoke test shirt.png",
        mimeType: "image/png",
        buffer: await readFile(new URL("../data/demo-garments/ivory-linen-camp-shirt.png", import.meta.url)),
      });
      await dialog.getByRole("button", { name: "Enter tags manually" }).click();
      await dialog.getByLabel("Color", { exact: true }).fill("ivory");
      await dialog.getByLabel("Subtype").fill("Camp shirt");
      await dialog.getByLabel("Seasons").fill("summer");
      await dialog.getByLabel("Description").fill("Light summer shirt");
      await dialog.getByRole("button", { name: "Add to wardrobe" }).click();
      await dialog.waitFor({ state: "hidden" });
      await page.reload();
      const photo = page.locator("#wardrobe button").filter({ hasText: /smoke test shirt/i }).locator("img");
      await photo.waitFor();
      await photo.evaluate(img => img.decode());
      assert.ok(await photo.evaluate(img => img.naturalWidth > 0 && img.src.startsWith("blob:")));
    }
    assert.deepEqual(errors, []);
    console.log(`${width}×${height}: layout, dialog, blazer correction, laundry, refresh and undo passed`);
    await context.close();
  }
} finally {
  await browser.close();
}

#!/usr/bin/env node
// Run against a local no-key instance. This uses real route/HTTP assertions,
// not a model or the public site. Touch mode injects a native DOM range;
// device long-press handle behavior still needs a real iOS/Android check.
import assert from "node:assert/strict";
import { chromium, devices } from "playwright";

const base = process.env.SOURCE_EXCERPT_TEST_URL || "http://localhost:8080";
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname));
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : {}),
  headless: true,
});
try {
  for (const [name, options] of [["desktop", {}], ["touch", devices["Pixel 7"]]]) {
    const page = await browser.newPage(options);
    await page.goto(new URL("/sources/k8s-incident", base).href);
    page.on("pageerror", (error) => console.error(`Browser ${name}: ${error.message}`));
    await page.waitForLoadState("networkidle");
    const article = page.locator("article");
    await article.waitFor();
    const selected = await article.evaluate((node) => {
      const text = node.firstChild;
      const r = document.createRange();
      r.setStart(text, 0);
      r.setEnd(text, 32);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(r);
      return r.toString();
    });
    const askSelection = page.getByRole("button", { name: "Ask about this selection" });
    await askSelection.waitFor();
    if (name === "touch") await askSelection.tap();
    else await askSelection.click();
    assert.equal(await page.locator("blockquote").textContent(), selected);
    const prompt = page.getByRole("textbox", { name: "Your question about this excerpt" });
    assert.match(await prompt.inputValue(), /plain language/);
    if (name === "touch") await prompt.tap();
    await prompt.fill("What does the selected line tell me?");
    const receipt = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/query");
    const ask = page.getByRole("button", { name: "Ask IntelliRAG" });
    if (name === "touch") await ask.tap();
    else await ask.click();
    const response = await receipt;
    const result = await response.json();
    assert.equal(response.status(), 200);
    assert.equal(result.kind, "excerpt");
    assert.equal(result.citation.text, selected);
    const sent = response.request().postDataJSON();
    assert.equal(sent.question, "What does the selected line tell me?");
    assert.equal(typeof sent.sourceExcerpt.documentId, "string");
    assert.deepEqual(sent.sourceExcerpt, { slug: "k8s-incident", documentId: sent.sourceExcerpt.documentId, version: result.citation.version, start: 0, end: 32 });
    assert.equal(new URL(page.url()).search, "");
    await page.getByText("A model is not configured here.", { exact: false }).waitFor();
    const stale = await page.request.post(new URL("/api/query", base).href, { data: { ...sent, sourceExcerpt: { ...sent.sourceExcerpt, version: result.citation.version + 1 } } });
    assert.equal(stale.status(), 409);
    await page.getByRole("button", { name: "Clear excerpt" }).click();
    assert.equal(await page.locator("blockquote").count(), 0);
    console.log(`PASS ${name}: source selection, editable question, cited no-model fallback, stale version refusal`);
    await page.close();
  }
} finally {
  await browser.close();
}

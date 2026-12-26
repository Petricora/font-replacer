// SPDX-License-Identifier: GPL-3.0-or-later
// `npm run test:browser`: installs the built extension in headless Firefox and
// uses the real popup to change the fonts of a real page.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { after, before, test } from "node:test";
import { styleElementId } from "../../src/css.ts";
import { type Firefox, startFirefox } from "./firefox.ts";

const extensionId = JSON.parse(readFileSync("extension/manifest.json", "utf8"))
  .browser_specific_settings.gecko.id;
// Firefox normally picks a random UUID; fixing it lets the test open the popup.
const uuid = "7d0f1a52-5c1e-4a39-9d7e-0f6f3c1b2a90";
const popupUrl = `moz-extension://${uuid}/popup/popup.html`;

let server: Server;
let firefox: Firefox;
let site: string;
let otherSite: string;
let page: string;

before(async () => {
  const fixture = readFileSync("test/browser/fixture.html");
  server = createServer((_request, response) => {
    // Forbid web fonts, to prove that bundled fonts work regardless.
    response.setHeader("Content-Security-Policy", "font-src 'none'");
    response.setHeader("Content-Type", "text/html");
    response.end(fixture);
  });
  await new Promise<void>((done) => server.listen(0, done));
  const { port } = server.address() as AddressInfo;
  site = `http://127.0.0.1:${port}/`;
  otherSite = `http://localhost:${port}/`;

  firefox = await startFirefox({
    "extensions.webextensions.uuids": JSON.stringify({ [extensionId]: uuid }),
  });
  await firefox.send("webExtension.install", {
    extensionData: { type: "path", path: resolve("extension") },
  });
  page = (await firefox.send("browsingContext.getTree", {})).contexts[0].context;
  await navigate(page, site);
});

after(async () => {
  await firefox?.close();
  server?.close();
});

async function navigate(context: string, url: string): Promise<void> {
  await firefox.send("browsingContext.navigate", { context, url, wait: "complete" });
}

async function waitFor(context: string, expression: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await firefox.evaluate(context, expression)) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail(`Timed out waiting for: ${expression}`);
}

/**
 * Opens the popup in a background tab, so that the page stays the active tab,
 * runs `use`, then closes it again.
 */
async function withPopup(use: (popup: string) => Promise<void>): Promise<void> {
  const { context } = await firefox.send("browsingContext.create", { type: "tab", background: true });
  try {
    await navigate(context, popupUrl);
    await waitFor(context, `[...document.querySelectorAll("main > :not(h1)")].some((el) => !el.hidden)`);
    await use(context);
  } finally {
    await firefox.send("browsingContext.close", { context });
  }
}

/** Types `font` in the popup, applies it and returns the status line's class. */
async function applyFont(font: string): Promise<string> {
  let result = "";
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `(() => {
      document.getElementById("status").textContent = "";
      document.getElementById("font").value = ${JSON.stringify(font)};
      document.querySelector("[type=submit]").click();
    })()`);
    await waitFor(popup, `document.getElementById("status").textContent !== ""`);
    result = await firefox.evaluate(popup, `document.getElementById("status").className`);
  });
  return result;
}

/** Checks every data-body element of the fixture for `font`, or for no change at all. */
async function assertPageFont(font: string | null): Promise<void> {
  const elements: { name: string; expected: string; family: string }[] = await firefox.evaluate(
    page,
    `[...document.querySelectorAll("[data-body]")].map((el) => ({
      name: el.outerHTML.slice(0, 60),
      expected: el.dataset.body,
      family: getComputedStyle(el).fontFamily,
    }))`,
  );
  assert.ok(elements.length > 0);
  for (const { name, expected, family } of elements) {
    const replaced = font !== null && family.replaceAll('"', "").startsWith(font);
    assert.equal(replaced, font !== null && expected === "replaced", `${name}: ${family}`);
  }
  const styles = await firefox.evaluate(page, `document.querySelectorAll("#${styleElementId}").length`);
  assert.equal(styles, font === null ? 0 : 1);
}

test("a page without a stored font is untouched", async () => {
  await assertPageFont(null);
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("font-form").hidden`), false);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("site").textContent`), "127.0.0.1");
  });
});

test("applying a font changes body text at once and survives a reload", async () => {
  assert.equal(await applyFont("Lexend"), "ok");
  await assertPageFont("Lexend");
  await navigate(page, site);
  await waitFor(page, `document.getElementById("${styleElementId}")`);
  await assertPageFont("Lexend");
});

test("a bundled font really renders, even when the page forbids web fonts", async () => {
  const width = (family: string) => `(() => {
    const span = document.createElement("span");
    span.textContent = "mmmmiiiiWWWW@@@@";
    span.style.cssText = "position: absolute; font: 72px " + ${JSON.stringify(family)};
    document.body.append(span);
    const { width } = span.getBoundingClientRect();
    span.remove();
    return width;
  })()`;
  await waitFor(page, `[...document.fonts].some((face) => face.family.includes("Font Replacer Lexend"))`);
  await waitFor(page, `[...document.fonts].every((face) => face.status === "loaded")`);
  assert.notEqual(
    await firefox.evaluate(page, width("'Font Replacer Lexend', monospace")),
    await firefox.evaluate(page, width("monospace")),
  );
});

test("the popup shows the stored font", async () => {
  await withPopup(async (popup) => {
    assert.deepEqual(
      await firefox.evaluate(popup, `["font", "bundled"].map((id) => document.getElementById(id).value)`),
      ["Lexend", "Lexend"],
    );
    mkdirSync("out", { recursive: true });
    const { data } = await firefox.send("browsingContext.captureScreenshot", { context: popup });
    writeFileSync("out/popup.png", Buffer.from(data, "base64"));
  });
});

test("picking an included font applies it straight away", async () => {
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `(() => {
      const select = document.getElementById("bundled");
      select.value = "Literata";
      select.dispatchEvent(new Event("change"));
    })()`);
    await waitFor(popup, `document.getElementById("status").textContent.includes("Literata")`);
  });
  await assertPageFont("Literata");
});

test("other sites are unaffected", async () => {
  await navigate(page, otherSite);
  await assertPageFont(null);
  await navigate(page, site);
  await waitFor(page, `document.getElementById("${styleElementId}")`);
});

test("a font that doesn't exist shows a warning", async () => {
  assert.equal(await applyFont("No Such Font 123"), "warn");
});

test("a malicious font name can't inject CSS", async () => {
  assert.equal(await applyFont('x" } body{display:none'), "warn");
  assert.equal(await firefox.evaluate(page, `getComputedStyle(document.body).display`), "block");
  // The whole input ends up as one (nonexistent) family name.
  await assertPageFont("x\\ } body{display:none");
});

test("resetting the site restores its own fonts", async () => {
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `document.getElementById("reset").click()`);
    await waitFor(popup, `document.getElementById("status").textContent.includes("own font")`);
  });
  await assertPageFont(null);
});

test("the popup explains when a page can't be changed", async () => {
  await navigate(page, "about:blank");
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("unavailable").hidden`), false);
  });
});

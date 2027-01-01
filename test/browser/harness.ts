// SPDX-License-Identifier: GPL-3.0-or-later
// Shared by the browser tests. Each test file gets its own Firefox with the
// built extension, so `npm run test:browser` runs the files at the same time.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { after, before } from "node:test";
import { styleElementId } from "../../src/css.ts";
import { type BodyScope, type Fonts, type Role, fontNames, roles } from "../../src/roles.ts";
import { type Firefox, startFirefox } from "./firefox.ts";

const extensionId = JSON.parse(readFileSync("extension/manifest.json", "utf8"))
  .browser_specific_settings.gecko.id;
// Firefox normally picks a random UUID; fixing it lets the tests open the popup.
const uuid = "7d0f1a52-5c1e-4a39-9d7e-0f6f3c1b2a90";
const popupUrl = `moz-extension://${uuid}/popup/popup.html`;
export const settingsUrl = `moz-extension://${uuid}/settings/settings.html`;

const isLinux = process.platform === "linux";
// Installed fonts that Firefox also allows in private windows.
export const siteFont = isLinux ? "Liberation Serif" : "Georgia";
export const otherFont = isLinux ? "DejaVu Sans" : "Verdana";

let server: Server;
export let firefox: Firefox;
export let site: string;
export let otherSite: string;
/** The tab that the helpers below look at. */
export let page: string;

export function setPage(context: string): void {
  page = context;
}

before(async () => {
  const fixture = readFileSync("test/browser/fixture.html", "utf8").replaceAll("SITE_FONT", siteFont);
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
    "moz:allowPrivateBrowsing": true,
  });
  page = await openFirstTab();
  await navigate(page, site);
});

/**
 * Firefox accepts commands before its window is ready, and may still replace its
 * own first tab. So this opens a separate one, and tries again until that works.
 */
async function openFirstTab(): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await firefox.send("browsingContext.create", { type: "tab" })).context;
    } catch (error) {
      if (attempt === 50) throw error;
      await new Promise((done) => setTimeout(done, 200));
    }
  }
}

after(async () => {
  await firefox?.close();
  server?.close();
});

export async function navigate(context: string, url: string): Promise<void> {
  await firefox.send("browsingContext.navigate", { context, url, wait: "complete" });
}

export async function waitFor(context: string, expression: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await firefox.evaluate(context, expression)) return;
    await new Promise((done) => setTimeout(done, 50));
  }
  assert.fail(`Timed out waiting for: ${expression}`);
}

/** Saves a picture of an extension page, laid out `width` pixels wide, in out/ for people to look at. */
export async function takeScreenshot(tab: string, name: string, width: number): Promise<void> {
  // Firefox doesn't let tests resize the window of an extension page.
  const height = await firefox.evaluate(tab, `(() => {
    document.documentElement.style.width = "${width}px";
    return document.documentElement.offsetHeight;
  })()`);
  const { data } = await firefox.send("browsingContext.captureScreenshot", {
    context: tab,
    clip: { type: "box", x: 0, y: 0, width, height },
  });
  await firefox.evaluate(tab, `void (document.documentElement.style.width = "")`);
  mkdirSync("out", { recursive: true });
  writeFileSync(`out/${name}.png`, Buffer.from(data, "base64"));
}

/** Opens `url` in a background tab of the same window, runs `use`, then closes it. */
export async function withTab(url: string, use: (tab: string) => Promise<void>): Promise<void> {
  const { context } = await firefox.send("browsingContext.create", {
    type: "tab",
    background: true,
    referenceContext: page,
  });
  try {
    await navigate(context, url);
    await use(context);
  } finally {
    await firefox.send("browsingContext.close", { context });
  }
}

/** Opens the popup for `page`, which stays the active tab. */
export function withPopup(use: (popup: string) => Promise<void>): Promise<void> {
  return withTab(popupUrl, async (popup) => {
    await waitFor(popup, `[...document.querySelectorAll("main > *")].some((el) => !el.hidden)`);
    await use(popup);
  });
}

/** Runs `script`, which chooses a font, and waits until the popup is done with it. */
export async function runAndWait(popup: string, script: string): Promise<void> {
  await firefox.evaluate(popup, `(() => { ${script} })()`);
  await waitFor(popup, `document.getElementById("fields").ariaBusy === "false"`);
}

/** Chooses `font` for `role` in the popup, typing its name if it isn't listed. */
export function chooseFont(popup: string, role: Role, font: string | undefined): Promise<void> {
  return runAndWait(popup, `
    const select = document.getElementById("${role}-font");
    const font = ${JSON.stringify(font ?? "")};
    const listed = [...select.options].slice(0, -1).find((option) => option.value === font);
    (listed ?? [...select.options].at(-1)).selected = true;
    select.dispatchEvent(new Event("change"));
    if (listed) return;
    const form = select.parentElement.querySelector("form");
    form.querySelector("input").value = font;
    form.requestSubmit();
  `);
}

/** Chooses what the body font applies to; by default paragraphs and lists. */
export function chooseScope(popup: string, scope: BodyScope | undefined): Promise<void> {
  return runAndWait(popup, `
    const select = document.getElementById("body-scope");
    select.value = "${scope ?? ""}";
    select.dispatchEvent(new Event("change"));
  `);
}

/** Sets all three roles through the popup and returns whether the page can show every font. */
export async function applyFonts(fonts: Fonts): Promise<"ok" | "warn"> {
  let warned = false;
  await withPopup(async (popup) => {
    for (const role of roles) await chooseFont(popup, role, fonts[role]);
    if (fonts.body) await chooseScope(popup, fonts.bodyScope);
    warned = (await warnings(popup)).some(Boolean);
  });
  return warned ? "warn" : "ok";
}

/** The warnings under the three fields. */
export function warnings(popup: string): Promise<string[]> {
  return firefox.evaluate(popup, `[...document.querySelectorAll(".warning")].map((el) => el.textContent)`);
}

/** Checks that every data-role element of the fixture shows its role's font, or the site's own. */
export async function assertPageFonts(fonts: Fonts): Promise<void> {
  const elements: { name: string; role: string; scope?: BodyScope; family: string }[] = await firefox.evaluate(
    page,
    `[...document.querySelectorAll("[data-role]")].map((el) => ({
      name: el.outerHTML.slice(0, 60),
      role: el.dataset.role,
      scope: el.dataset.scope,
      family: getComputedStyle(el).fontFamily.replaceAll('"', "").split(",")[0],
    }))`,
  );
  assert.ok(elements.length > 0);
  for (const { name, role, scope, family } of elements) {
    const isInScope = scope && (fonts.bodyScope === scope || fonts.bodyScope === "page");
    const own = fonts[role as Role] ?? (isInScope ? fonts.body : undefined);
    if (own) assert.equal(family, own, name);
    else assert.ok(!fontNames(fonts).includes(family), `${name}: ${family}`);
  }
  const styles = await firefox.evaluate(page, `document.querySelectorAll("style#${styleElementId}").length`);
  assert.equal(styles, fontNames(fonts).length > 0 ? 1 : 0);
}

/** Loads the test site and waits for our <style>, which arrives a moment later. */
export async function reloadWithFonts(): Promise<void> {
  await navigate(page, site);
  await waitFor(page, `document.querySelector("style#${styleElementId}")`);
}

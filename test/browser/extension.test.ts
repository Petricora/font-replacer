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
import { type Fonts, roles } from "../../src/roles.ts";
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

/** Fills in the popup's fields, applies them and returns whether every font was found. */
async function applyFonts(fonts: Fonts): Promise<"ok" | "warn"> {
  let warned = false;
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `(() => {
      const fonts = ${JSON.stringify(fonts)};
      for (const role of ${JSON.stringify(roles)}) {
        document.getElementById(role + "-font").value = fonts[role] ?? "";
      }
      for (const line of document.querySelectorAll("[role=status]")) line.textContent = "";
      document.querySelector("[type=submit]").click();
    })()`);
    await waitFor(popup, `[...document.querySelectorAll("[role=status]")].some((line) => line.textContent)`);
    warned = await firefox.evaluate(popup, `[...document.querySelectorAll(".warning")].some((line) => line.textContent)`);
  });
  return warned ? "warn" : "ok";
}

/** Checks that every data-role element of the fixture shows its role's font, or the site's own. */
async function assertPageFonts(fonts: Fonts): Promise<void> {
  const elements: { name: string; role: string; family: string }[] = await firefox.evaluate(
    page,
    `[...document.querySelectorAll("[data-role]")].map((el) => ({
      name: el.outerHTML.slice(0, 60),
      role: el.dataset.role,
      family: getComputedStyle(el).fontFamily.replaceAll('"', ""),
    }))`,
  );
  assert.ok(elements.length > 0);
  for (const { name, role, family } of elements) {
    const own = fonts[role as keyof Fonts];
    if (own) assert.ok(family.startsWith(own), `${name}: ${family}`);
    else for (const font of Object.values(fonts)) assert.ok(!family.startsWith(font), `${name}: ${family}`);
  }
  const styles = await firefox.evaluate(page, `document.querySelectorAll("#${styleElementId}").length`);
  assert.equal(styles, Object.keys(fonts).length > 0 ? 1 : 0);
}

test("a page without a stored font is untouched", async () => {
  await assertPageFonts({});
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("font-form").hidden`), false);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("site").textContent`), "127.0.0.1");
  });
});

test("applying a font changes body text at once and survives a reload", async () => {
  assert.equal(await applyFonts({ body: "Lexend" }), "ok");
  await assertPageFonts({ body: "Lexend" });
  await navigate(page, site);
  await waitFor(page, `document.getElementById("${styleElementId}")`);
  await assertPageFonts({ body: "Lexend" });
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
      await firefox.evaluate(popup, `["body-font", "body-suggestions", "headings-font", "code-font"].map((id) => document.getElementById(id).value)`),
      ["Lexend", "Lexend", "", ""],
    );
  });
});

test("picking an included font fills the field, and Apply uses it", async () => {
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `(() => {
      const select = document.getElementById("headings-suggestions");
      select.value = "Literata";
      select.dispatchEvent(new Event("change"));
    })()`);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("headings-font").value`), "Literata");
    assert.match(await firefox.evaluate(popup, `document.getElementById("status").textContent`), /Press Apply/);
    await assertPageFonts({ body: "Lexend" });
    await firefox.evaluate(popup, `document.querySelector("[type=submit]").click()`);
    await waitFor(popup, `document.getElementById("status").className === "ok"`);
  });
  await assertPageFonts({ body: "Lexend", headings: "Literata" });
});

test("each role has its own font, and works without the others", async () => {
  const all = { body: "Lexend", headings: "Literata", code: "OpenDyslexic" };
  assert.equal(await applyFonts(all), "ok");
  await assertPageFonts(all);
  for (const role of roles) {
    assert.equal(await applyFonts({ [role]: "Lexend" }), "ok");
    await assertPageFonts({ [role]: "Lexend" });
  }
});

test("code gets monospaced included fonts, and other text the rest", async () => {
  await withPopup(async (popup) => {
    const listed = await firefox.evaluate(popup, `["body", "headings", "code"].map((role) =>
      [...document.querySelectorAll("#" + role + "-suggestions [label='Included fonts'] option")].map((option) => option.value))`);
    const others = ["OpenDyslexic", "Atkinson Hyperlegible", "Lexend", "Literata"];
    assert.deepEqual(listed, [others, others, ["Atkinson Hyperlegible Mono"]]);
  });
  // An included font typed into a field that doesn't list it still works.
  assert.equal(await applyFonts({ body: "Atkinson Hyperlegible Mono", code: "Lexend" }), "ok");
  await withPopup(async (popup) => {
    assert.deepEqual(
      await firefox.evaluate(popup, `["body", "code"].map((role) =>
        document.getElementById(role + "-suggestions").selectedOptions[0]?.textContent)`),
      ["Pick…", "Pick…"],
    );
  });
  assert.equal(await applyFonts({ code: "Atkinson Hyperlegible Mono" }), "ok");
  await assertPageFonts({ code: "Atkinson Hyperlegible Mono" });
  const widths = await firefox.evaluate(page, `(() => {
    const context = document.createElement("canvas").getContext("2d");
    return ["Font Replacer Atkinson Hyperlegible Mono", "Font Replacer Lexend"].map((family) => {
      context.font = "72px '" + family + "'";
      return context.measureText("iiii").width === context.measureText("WWWW").width;
    });
  })()`);
  assert.deepEqual(widths, [true, false]);
});

test("the browser's default fonts work without changing the text size", async () => {
  const sizes = `[...document.querySelectorAll(".sized")].map((el) => getComputedStyle(el).fontSize)`;
  await applyFonts({});
  const before = await firefox.evaluate(page, sizes);
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `(() => {
      for (const [role, font] of [["body", "serif"], ["code", "monospace"]]) {
        const select = document.getElementById(role + "-suggestions");
        select.value = font;
        select.dispatchEvent(new Event("change"));
      }
      document.querySelector("[type=submit]").click();
    })()`);
    await waitFor(popup, `document.getElementById("status").className === "ok"`);
  });
  await assertPageFonts({ body: "serif", code: "monospace" });
  assert.deepEqual(await firefox.evaluate(page, sizes), before);
});

test("the clear button empties one field, and Apply uses it", async () => {
  const fonts = { body: "Lexend", headings: "Literata" };
  await applyFonts(fonts);
  await withPopup(async (popup) => {
    const shown = `[...document.querySelectorAll(".clear")].map((el) => el.checkVisibility())`;
    assert.deepEqual(await firefox.evaluate(popup, shown), [true, true, false]);
    await firefox.evaluate(popup, `document.getElementById("headings-clear").click()`);
    assert.deepEqual(await firefox.evaluate(popup, shown), [true, false, false]);
    await assertPageFonts(fonts);
    await firefox.evaluate(popup, `document.querySelector("[type=submit]").click()`);
    await waitFor(popup, `document.getElementById("status").className === "ok"`);
  });
  await assertPageFonts({ body: "Lexend" });
});

test("other sites are unaffected", async () => {
  await navigate(page, otherSite);
  await assertPageFonts({});
  await navigate(page, site);
  await waitFor(page, `document.getElementById("${styleElementId}")`);
});

test("a font that doesn't exist shows a warning", async () => {
  assert.equal(await applyFonts({ body: "Lexend", code: "No Such Font 123" }), "warn");
  await withPopup(async (popup) => {
    assert.deepEqual(
      await firefox.evaluate(popup, `[...document.querySelectorAll(".warning")].map((el) => el.textContent)`),
      ["", "", "“No Such Font 123” isn't installed. Check the spelling, or pick a font from the list."],
    );
    await firefox.send("browsingContext.setViewport", { context: popup, viewport: { width: 320, height: 520 } });
    mkdirSync("out", { recursive: true });
    const { data } = await firefox.send("browsingContext.captureScreenshot", { context: popup });
    writeFileSync("out/popup.png", Buffer.from(data, "base64"));
  });
});

test("a malicious font name can't inject CSS", async () => {
  assert.equal(await applyFonts({ body: 'x" } body{display:none' }), "warn");
  assert.equal(await firefox.evaluate(page, `getComputedStyle(document.body).display`), "block");
  // The whole input ends up as one (nonexistent) family name.
  await assertPageFonts({ body: "x\\ } body{display:none" });
});

test("resetting the site restores its own fonts", async () => {
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `document.getElementById("reset").click()`);
    await waitFor(popup, `document.getElementById("status").textContent.includes("own fonts")`);
  });
  await assertPageFonts({});
});

test("applying blank fields also restores the site's own fonts", async () => {
  await applyFonts({ headings: "Lexend" });
  await applyFonts({});
  await assertPageFonts({});
});

test("the theme changes at once, is remembered, and isn't reset with the fonts", async () => {
  const look = `({
    theme: document.getElementById("theme").value,
    background: getComputedStyle(document.body).backgroundColor,
  })`;
  const light = { theme: "light", background: "rgb(255, 255, 255)" };
  const dark = { theme: "dark", background: "rgb(43, 42, 51)" };
  await withPopup(async (popup) => {
    assert.equal((await firefox.evaluate(popup, look)).theme, "system");
    for (const expected of [light, dark]) {
      await firefox.evaluate(popup, `(() => {
        const select = document.getElementById("theme");
        select.value = "${expected.theme}";
        select.dispatchEvent(new Event("change"));
      })()`);
      assert.deepEqual(await firefox.evaluate(popup, look), expected);
    }
    await firefox.evaluate(popup, `document.getElementById("reset").click()`);
    await waitFor(popup, `document.getElementById("status").textContent.includes("own fonts")`);
    // Firefox may clear localStorage; the setting must survive that.
    await firefox.evaluate(popup, `localStorage.clear()`);
  });
  await withPopup(async (popup) => {
    await waitFor(popup, `document.getElementById("theme").value === "dark"`);
    assert.deepEqual(await firefox.evaluate(popup, look), dark);
  });
});

test("the popup explains when a page can't be changed", async () => {
  await navigate(page, "about:blank");
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("unavailable").hidden`), false);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("theme").checkVisibility()`), true);
  });
});

// SPDX-License-Identifier: GPL-3.0-or-later
// Uses the settings page: the theme and the list of sites.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyFonts, assertPageFonts, firefox, navigate, otherFont, otherSite, page, settingsUrl, site, takeScreenshot, waitFor,
  withPopup, withTab,
} from "./harness.ts";

const sites = `[...document.querySelectorAll("#sites li div")].map((el) => [...el.children].map((part) => part.textContent))`;

test("the theme changes at once, everywhere, and is remembered", async () => {
  const background = `getComputedStyle(document.body).backgroundColor`;
  const colors = { light: "rgb(255, 255, 255)", dark: "rgb(43, 42, 51)" };
  await withTab(settingsUrl, async (settings) => {
    assert.equal(await firefox.evaluate(settings, `document.getElementById("theme").value`), "system");
    for (const [theme, color] of Object.entries(colors)) {
      await firefox.evaluate(settings, `(() => {
        const select = document.getElementById("theme");
        select.value = "${theme}";
        select.dispatchEvent(new Event("change"));
      })()`);
      assert.equal(await firefox.evaluate(settings, background), color);
    }
    // Firefox may clear localStorage; the setting must survive that.
    await firefox.evaluate(settings, `localStorage.clear()`);
  });
  await withPopup((popup) => waitFor(popup, `${background} === "${colors.dark}"`));
});

test("the gear opens the settings", async () => {
  await withPopup(async (popup) => {
    await firefox.evaluate(popup, `document.getElementById("settings-button").click()`);
    const isOpen = `browser.tabs.query({ url: "${settingsUrl}" }).then((tabs) => tabs.length > 0)`;
    // The popup closes itself, so look from a page that stays open.
    await withTab(settingsUrl.replace("settings.html", "settings.html?test"), (tab) => waitFor(tab, isOpen));
  }).catch((error: Error) => {
    if (!/no such frame/.test(error.message)) throw error;
  });
  const { contexts } = await firefox.send("browsingContext.getTree", {});
  for (const { context, url } of contexts) {
    if (url === settingsUrl) await firefox.send("browsingContext.close", { context });
  }
});

test("sites are listed with their fonts and can be removed", async () => {
  await applyFonts({ body: "OpenDyslexic", code: "monospace", bodyScope: "page" });
  await navigate(page, otherSite);
  await applyFonts({ headings: otherFont });
  await withTab(settingsUrl, async (settings) => {
    await waitFor(settings, `document.querySelectorAll("#sites li").length === 2`);
    assert.deepEqual(await firefox.evaluate(settings, sites), [
      ["127.0.0.1", "Body text (whole page): OpenDyslexic, Code: browser default (monospace)"],
      ["localhost", `Headings: ${otherFont}`],
    ]);
    await takeScreenshot(settings, "settings", 700);

    await firefox.evaluate(settings, `document.querySelectorAll("#sites button")[1].click()`);
    await waitFor(settings, `document.getElementById("status").textContent === "✓ Removed localhost"`);
    assert.deepEqual((await firefox.evaluate(settings, sites)).map(([host]: string[]) => host), ["127.0.0.1"]);
    assert.equal(await firefox.evaluate(settings, `document.activeElement.ariaLabel`), "Remove 127.0.0.1");
  });
  await assertPageFonts({}); // Open pages change back at once.
});

test("the list follows changes made elsewhere without losing the focus", async () => {
  await withTab(settingsUrl, async (settings) => {
    await waitFor(settings, `document.querySelectorAll("#sites li").length === 1`);
    await firefox.evaluate(settings, `(() => {
      window.button = document.querySelector("#sites button");
      button.focus();
      window.dispatchEvent(new Event("focus"));
    })()`);
    await firefox.evaluate(settings, `browser.storage.local.set({ "site:a.example": { body: "serif" } })`);
    await waitFor(settings, `document.querySelectorAll("#sites li").length === 2`);
    assert.equal(await firefox.evaluate(settings, `document.activeElement.ariaLabel`), "Remove 127.0.0.1");
    await firefox.evaluate(settings, `browser.storage.local.remove("site:a.example")`);
    await waitFor(settings, `document.querySelectorAll("#sites li").length === 1`);
  });
});

test("all sites can be removed together, after confirming", async () => {
  await applyFonts({ headings: otherFont });
  await withTab(settingsUrl, async (settings) => {
    await waitFor(settings, `document.querySelectorAll("#sites li").length === 2`);
    const clickRemoveAll = (answer: boolean) =>
      firefox.evaluate(settings, `(() => {
        window.confirm = () => ${answer};
        document.getElementById("remove-all").click();
      })()`);
    await clickRemoveAll(false);
    assert.equal((await firefox.evaluate(settings, sites)).length, 2);
    await clickRemoveAll(true);
    await waitFor(settings, `!document.getElementById("no-sites").hidden`);
    assert.deepEqual(await firefox.evaluate(settings, sites), []);
  });
  await assertPageFonts({});
  await navigate(page, site);
  await assertPageFonts({});
});

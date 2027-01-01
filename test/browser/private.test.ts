// SPDX-License-Identifier: GPL-3.0-or-later
// Private windows use the saved fonts, but nothing chosen there may reach the disk.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyFonts, assertPageFonts, firefox, navigate, otherFont, page, reloadWithFonts, setPage, settingsUrl, site, waitFor,
  withPopup, withTab,
} from "./harness.ts";

/** Opens a private window on the test site and makes it the current page while `use` runs. */
async function inPrivateWindow(use: () => Promise<void>): Promise<void> {
  const tabs = async () => (await firefox.send("browsingContext.getTree", {})).contexts.map((tab: any) => tab.context);
  const chrome = (await firefox.send("browsingContext.getTree", { "moz:scope": "chrome" })).contexts[0].context;
  const before = await tabs();
  const normalPage = page;
  await waitFor(chrome, `typeof OpenBrowserWindow === "function"`);
  await firefox.evaluate(chrome, `void OpenBrowserWindow({ private: true })`);
  let opened: string | undefined;
  for (let attempt = 0; attempt < 100 && !opened; attempt++) {
    await new Promise((done) => setTimeout(done, 50));
    opened = (await tabs()).find((tab: string) => !before.includes(tab));
  }
  assert.ok(opened, "no private window opened");
  try {
    setPage(opened);
    // Navigating before the window's start page has loaded would be aborted.
    await waitFor(page, `location.href === "about:privatebrowsing" && document.readyState === "complete"`);
    await navigate(page, site);
    await use();
  } finally {
    setPage(normalPage);
    await firefox.send("browsingContext.close", { context: opened });
  }
}

/** Everything the extension has on disk. */
async function savedSettings(): Promise<object> {
  let saved = {};
  await withTab(settingsUrl, async (settings) => {
    saved = await firefox.evaluate(settings, `browser.storage.local.get()`);
  });
  return saved;
}

/** The fonts the popup lists because the user chose them somewhere. */
async function yourFonts(): Promise<string[]> {
  let fonts: string[] = [];
  await withPopup(async (popup) => {
    fonts = await firefox.evaluate(popup,
      `[...document.querySelectorAll("#body-font [label='Your fonts'] option")].map((option) => option.value)`);
  });
  return fonts;
}

test("private windows start with the saved fonts, but never save their own", async () => {
  await applyFonts({ headings: "OpenDyslexic" });
  const saved = await savedSettings();
  const normalPage = page;
  await inPrivateWindow(async () => {
    await reloadWithFonts();
    await assertPageFonts({ headings: "OpenDyslexic" });
    assert.equal(await applyFonts({ body: otherFont, bodyScope: "page" }), "ok");
    await assertPageFonts({ body: otherFont, bodyScope: "page" });
    await reloadWithFonts();
    await assertPageFonts({ body: otherFont, bodyScope: "page" });
    assert.deepEqual(await yourFonts(), [otherFont]);
    // Going back to the site's own fonts must hide the saved ones too.
    await applyFonts({});
    await assertPageFonts({});
    await applyFonts({ code: otherFont });

    const privatePage = page;
    setPage(normalPage);
    await assertPageFonts({ headings: "OpenDyslexic" });
    assert.deepEqual(await yourFonts(), [], "normal windows don't show private choices");
    setPage(privatePage);
  });
  assert.deepEqual(await savedSettings(), saved);
});

test("closing the last private window forgets its fonts", async () => {
  await inPrivateWindow(async () => {
    await reloadWithFonts();
    await assertPageFonts({ headings: "OpenDyslexic" });
    assert.deepEqual(await yourFonts(), []);
  });
});

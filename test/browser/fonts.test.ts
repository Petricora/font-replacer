// SPDX-License-Identifier: GPL-3.0-or-later
// Changes the fonts of a real page through the real popup.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { type Role, roles } from "../../src/roles.ts";
import {
  applyFonts, assertPageFonts, chooseFont, firefox, navigate, otherSite, page, reloadWithFonts, runAndWait, site,
  waitFor, warnings, withPopup,
} from "./harness.ts";

test("a page without stored fonts is untouched", async () => {
  await assertPageFonts({});
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("fonts").hidden`), false);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("site").textContent`), "127.0.0.1");
  });
});

test("choosing a font changes body text at once and survives a reload", async () => {
  assert.equal(await applyFonts({ body: "OpenDyslexic" }), "ok");
  await assertPageFonts({ body: "OpenDyslexic" });
  await reloadWithFonts();
  await assertPageFonts({ body: "OpenDyslexic" });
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
  await waitFor(page, `[...document.fonts].some((face) => face.family.includes("Font Replacer OpenDyslexic"))`);
  await waitFor(page, `[...document.fonts].every((face) => face.status === "loaded")`);
  assert.notEqual(
    await firefox.evaluate(page, width("'Font Replacer OpenDyslexic', monospace")),
    await firefox.evaluate(page, width("monospace")),
  );
});

/** The text of `role`'s options, by group. */
function listedFonts(popup: string, role: Role): Promise<Record<string, string[]>> {
  return firefox.evaluate(popup, `Object.fromEntries([...document.querySelectorAll("#${role}-font optgroup")]
    .map((group) => [group.label, [...group.children].map((option) => option.textContent)]))`);
}

test("the popup shows the chosen font, and offers the site's own", async () => {
  await withPopup(async (popup) => {
    const shown = await firefox.evaluate(popup, `[...document.querySelectorAll("select")]
      .map((select) => select.selectedOptions[0].textContent)`);
    assert.equal(shown[0], "OpenDyslexic");
    assert.match(shown[1], /^Site's own/);
    assert.match(shown[2], /^Site's own/);
    // Even while the page shows another font, the list knows the site's own.
    assert.equal(
      await firefox.evaluate(popup, `document.getElementById("body-font").options[0].textContent`),
      "Site's own: Georgia",
    );
  });
});

test("each role has its own font, and works without the others", async () => {
  const all = { body: "OpenDyslexic", headings: "Atkinson Hyperlegible", code: "Atkinson Hyperlegible Mono" };
  assert.equal(await applyFonts(all), "ok");
  await assertPageFonts(all);
  for (const role of roles) {
    assert.equal(await applyFonts({ [role]: "OpenDyslexic" }), "ok");
    await assertPageFonts({ [role]: "OpenDyslexic" });
  }
});

test("code gets the monospaced included font, and other text the rest", async () => {
  await withPopup(async (popup) => {
    for (const role of roles) {
      assert.deepEqual(
        (await listedFonts(popup, role)).Included,
        role === "code" ? ["Atkinson Hyperlegible Mono"] : ["OpenDyslexic", "Atkinson Hyperlegible"],
      );
    }
  });
  assert.equal(await applyFonts({ code: "Atkinson Hyperlegible Mono" }), "ok");
  const widths = await firefox.evaluate(page, `(() => {
    const context = document.createElement("canvas").getContext("2d");
    return ["Font Replacer Atkinson Hyperlegible Mono", "Font Replacer OpenDyslexic"].map((family) => {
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
  assert.equal(await applyFonts({ body: "serif", code: "monospace" }), "ok");
  await assertPageFonts({ body: "serif", code: "monospace" });
  assert.deepEqual(await firefox.evaluate(page, sizes), before);
});

test("the text field for other fonts changes nothing until it is submitted", async () => {
  await withPopup(async (popup) => {
    const formIsHidden = `document.querySelector("form").hidden`;
    assert.equal(await firefox.evaluate(popup, formIsHidden), true);
    await firefox.evaluate(popup, `(() => {
      const select = document.getElementById("body-font");
      select.lastElementChild.selected = true;
      select.dispatchEvent(new Event("change"));
    })()`);
    assert.equal(await firefox.evaluate(popup, formIsHidden), false);
    assert.equal(await firefox.evaluate(popup, `document.activeElement.localName`), "input");
    await assertPageFonts({ body: "serif", code: "monospace" });
    await chooseFont(popup, "body", "  opendyslexic ");
    assert.equal(await firefox.evaluate(popup, formIsHidden), true);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("body-font").value`), "OpenDyslexic");
  });
  await assertPageFonts({ body: "OpenDyslexic", code: "monospace" });
});

test("typed fonts are offered for every role, on every site", async () => {
  await applyFonts({ body: "Georgia", code: "OpenDyslexic" });
  await navigate(page, otherSite);
  await assertPageFonts({});
  await withPopup(async (popup) => {
    for (const role of roles) assert.deepEqual((await listedFonts(popup, role))["Your fonts"], ["Georgia"]);
  });
  await reloadWithFonts();
});

test("a font that doesn't exist shows a warning", async () => {
  assert.equal(await applyFonts({ body: "OpenDyslexic", code: "No Such Font 123" }), "warn");
  await withPopup(async (popup) => {
    assert.deepEqual(await warnings(popup), [
      "", "", "“No Such Font 123” isn't installed. Check the spelling, or choose a font from the list.",
    ]);
    await firefox.send("browsingContext.setViewport", { context: popup, viewport: { width: 400, height: 400 } });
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

test("resetting brings back the site's own fonts", async () => {
  await withPopup((popup) => runAndWait(popup, `document.getElementById("reset").click();`));
  await assertPageFonts({});
  await applyFonts({ headings: "OpenDyslexic" });
  await applyFonts({});
  await assertPageFonts({});
});

test("the popup explains when a page can't be changed", async () => {
  await navigate(page, "about:blank");
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("unavailable").hidden`), false);
  });
  await navigate(page, site);
});

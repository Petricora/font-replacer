// SPDX-License-Identifier: GPL-3.0-or-later
// Changes the fonts of a real page through the real popup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Fonts, type Role, roles } from "../../src/roles.ts";
import {
  applyFonts, assertPageFonts, chooseFont, chooseScope, firefox, navigate, otherSite, page, reloadWithFonts, runAndWait,
  settingsUrl, otherFont, site, siteFont, takeScreenshot, waitFor, warnings, withPopup, withTab,
} from "./harness.ts";

test("a page without stored fonts is untouched", async () => {
  await assertPageFonts({});
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("fonts").hidden`), false);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("title").textContent`), "127.0.0.1");
    assert.equal(await firefox.evaluate(popup, `document.getElementById("reset").hidden`), true);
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
    const shown = await firefox.evaluate(popup, `[...document.querySelectorAll("[id$=-font]")]
      .map((select) => select.selectedOptions[0].textContent)`);
    assert.equal(shown[1], "OpenDyslexic");
    assert.match(shown[0], /^Site's own/);
    assert.match(shown[2], /^Site's own/);
    // Even while the page shows another font, the list knows the site's own.
    assert.equal(
      await firefox.evaluate(popup, `document.getElementById("body-font").options[0].textContent`),
      `Site's own: ${siteFont}`,
    );
  });
});

test("keyboard keys don't decide what the site's own code font is", async () => {
  await firefox.evaluate(page, `document.body.insertAdjacentHTML("beforeend",
    '<kbd id="keys" style="font-family: ${otherFont}">' + "Ctrl ".repeat(200) + "</kbd>")`);
  await withPopup(async (popup) => {
    const label = await firefox.evaluate(popup, `document.getElementById("code-font").options[0].textContent`);
    assert.match(label, /^Site's own/);
    // The whole label, because "DejaVu Sans Mono" is a different font from "DejaVu Sans".
    assert.notEqual(label, `Site's own: ${otherFont}`);
  });
  await firefox.evaluate(page, `document.getElementById("keys").remove()`);
});

test("open editors are told to measure their text again after every font change", async () => {
  await firefox.evaluate(page, `(() => {
    window.resizes = 0;
    window.addEventListener("resize", () => window.resizes++);
  })()`);
  await applyFonts({ code: otherFont });
  await waitFor(page, "window.resizes > 0");
  await firefox.evaluate(page, "void (window.resizes = 0)");
  await applyFonts({});
  await waitFor(page, "window.resizes > 0");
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

test("the body font can also apply to text boxes, or to the whole page", async () => {
  for (const bodyScope of ["text-boxes", "page"] as const) {
    const fonts: Fonts = { body: "OpenDyslexic", code: "Atkinson Hyperlegible Mono", bodyScope };
    assert.equal(await applyFonts(fonts), "ok");
    await assertPageFonts(fonts);
    await reloadWithFonts();
    await assertPageFonts(fonts);
  }
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, `document.getElementById("body-scope").value`), "page");
    await takeScreenshot(popup, "popup-scope", 400);
    // Another font keeps the choice.
    await chooseFont(popup, "body", "Atkinson Hyperlegible");
    await assertPageFonts({ body: "Atkinson Hyperlegible", code: "Atkinson Hyperlegible Mono", bodyScope: "page" });
    await chooseScope(popup, undefined);
    await assertPageFonts({ body: "Atkinson Hyperlegible", code: "Atkinson Hyperlegible Mono" });
  });
});

test("what the body font applies to is only offered, and remembered, while there is one", async () => {
  const isHidden = `document.getElementById("scope-field").hidden`;
  await applyFonts({ body: "OpenDyslexic", bodyScope: "page" });
  await withPopup(async (popup) => {
    assert.equal(await firefox.evaluate(popup, isHidden), false);
    await chooseFont(popup, "body", undefined);
    assert.equal(await firefox.evaluate(popup, isHidden), true);
    await assertPageFonts({});
    await chooseFont(popup, "body", "OpenDyslexic");
    await assertPageFonts({ body: "OpenDyslexic" });
  });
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
    const formIsHidden = `document.getElementById("body-font").parentElement.querySelector("form").hidden`;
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

test("the text field takes the dropdown's place, and can be cancelled", async () => {
  await withPopup(async (popup) => {
    const size = (selector: string) => firefox.evaluate(popup, `(() => {
      const { x, y, width, height } = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return [x, y, width, height, document.body.offsetHeight];
    })()`);
    const before = await size("#body-font");
    await firefox.evaluate(popup, `(() => {
      const select = document.getElementById("body-font");
      select.lastElementChild.selected = true;
      select.dispatchEvent(new Event("change"));
    })()`);
    assert.deepEqual(await size("#body-font + form"), before);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("body-font").hidden`), true);
    await takeScreenshot(popup, "popup-typing", 400);
    await firefox.evaluate(popup, `document.querySelector("#body-font + form .cancel").click()`);
    assert.deepEqual(await size("#body-font"), before);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("body-font").value`), "OpenDyslexic");
    assert.equal(await firefox.evaluate(popup, `document.activeElement.id`), "body-font");
  });
  await assertPageFonts({ body: "OpenDyslexic", code: "monospace" });
});

test("typed fonts are offered for every role, on every site", async () => {
  await applyFonts({ body: otherFont, code: "OpenDyslexic" });
  await navigate(page, otherSite);
  await assertPageFonts({});
  await withPopup(async (popup) => {
    for (const role of roles) assert.deepEqual((await listedFonts(popup, role))["Your fonts"], [otherFont]);
  });
  await reloadWithFonts();
});

/** Saves `fonts` for the test site directly, as an older version or another device might have. */
async function saveDirectly(fonts: Fonts): Promise<void> {
  await withTab(settingsUrl, (settings) =>
    firefox.evaluate(settings, `browser.storage.local.set({ "site:127.0.0.1": ${JSON.stringify(fonts)} })`));
  await reloadWithFonts();
}

test("typing a font that doesn't exist explains why and changes nothing", async () => {
  await applyFonts({ body: "OpenDyslexic" });
  await withPopup(async (popup) => {
    await chooseFont(popup, "code", "No Such Font 123");
    assert.deepEqual(await warnings(popup), ["", "", "Not installed. Try another font."]);
    assert.equal(await firefox.evaluate(popup, `document.querySelectorAll("form")[2].hidden`), false);
  });
  await assertPageFonts({ body: "OpenDyslexic" });
});

test("typing a blocked font explains which fonts work", async () => {
  await withPopup(async (popup) => {
    // Like a font hidden by tracking protection, this one only exists for the popup.
    await firefox.evaluate(popup, `(() => {
      const file = "url(../fonts/opendyslexic/opendyslexic-latin-400-normal.woff2)";
      document.fonts.add(new FontFace("Hidden Font", file));
    })()`);
    await chooseFont(popup, "body", "Hidden Font");
    assert.match((await warnings(popup))[1]!, new RegExp(
      "^Tracking protection only allows fonts that came with your system(, such as (Georgia|Liberation Sans))?\\. " +
      "To use “Hidden Font”, make it a default font in your browser's settings, " +
      "then choose it here under “Browser default”\\.$",
    ));
    await takeScreenshot(popup, "popup-blocked", 400);
  });
  await assertPageFonts({ body: "OpenDyslexic" });
});

test("a saved font that the page can't show has a warning and can't be chosen elsewhere", async () => {
  await saveDirectly({ body: "OpenDyslexic", code: "No Such Font 123" });
  await withPopup(async (popup) => {
    assert.deepEqual(await warnings(popup), ["", "", "Not installed. Showing your default font."]);
    assert.equal(await firefox.evaluate(popup, `document.getElementById("code-font").value`), "No Such Font 123");
    for (const role of roles) {
      const lists = await listedFonts(popup, role);
      assert.deepEqual(lists["Not available on this site"], ["No Such Font 123"]);
      assert.equal(lists["Your fonts"], undefined);
    }
    assert.equal(
      await firefox.evaluate(popup, `[...document.querySelectorAll("option:disabled")].every((el) => el.value === "No Such Font 123")`),
      true,
    );
    await takeScreenshot(popup, "popup", 400);
  });
});

test("a font that Firefox finds late loses its warning", async () => {
  await saveDirectly({ body: "Late Font" });
  await withPopup(async (popup) => {
    assert.equal((await warnings(popup))[1], "Not installed. Showing your default font.");
    await firefox.evaluate(page, `void document.fonts.add(new FontFace("Late Font", 'local("${otherFont}")'))`);
    await waitFor(popup, `document.getElementById("body-warning").textContent === ""`);
    assert.deepEqual((await listedFonts(popup, "body"))["Your fonts"], ["Late Font"]);
  });
});

test("going back shows the current fonts, not the ones from before", async () => {
  await applyFonts({ body: "OpenDyslexic" });
  await firefox.evaluate(page, `void (window.isKept = true)`);
  await navigate(page, `${site}next`);
  await applyFonts({ headings: "OpenDyslexic" });
  await firefox.send("browsingContext.traverseHistory", { context: page, delta: -1 });
  await waitFor(page, `location.pathname === "/" && document.querySelector("style#font-replacer-style")?.textContent.includes("h1")`);
  assert.equal(await firefox.evaluate(page, `window.isKept`), true, "Firefox reloaded the page, so this tested nothing");
  await waitFor(page, `getComputedStyle(document.querySelector("h1")).fontFamily.includes("OpenDyslexic")`);
  await assertPageFonts({ headings: "OpenDyslexic" });
});

test("a malicious font name can't inject CSS", async () => {
  await saveDirectly({ body: 'x" } body{display:none' });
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

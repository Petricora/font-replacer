// SPDX-License-Identifier: GPL-3.0-or-later
// Checks the bundled-font catalog against extension/fonts/, which `npm test`
// fills by running scripts/copy-fonts.ts first.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { bundledFonts, findBundledFont, fontFiles, internalFamily } from "../src/bundled.ts";

const WEIGHTS = [400, 700];
const STYLES = ["normal", "italic"];

test("the catalog lists every Latin file its package offers, and nothing else", () => {
  for (const font of bundledFonts) {
    const available = readdirSync(`node_modules/@fontsource/${font.id}/files`);
    const wanted = ["latin", "latin-ext"].flatMap((subset) =>
      WEIGHTS.flatMap((weight) => STYLES.map((style) => `${font.id}-${subset}-${weight}-${style}.woff2`)),
    );
    assert.deepEqual(
      fontFiles(font).map(({ path }) => path).sort(),
      wanted.filter((file) => available.includes(file)).map((file) => `fonts/${font.id}/${file}`).sort(),
    );
  }
});

test("the shipped files are exactly the catalog", () => {
  const onDisk = readdirSync("extension/fonts").flatMap((id) =>
    readdirSync(`extension/fonts/${id}`)
      .filter((file) => file.endsWith(".woff2"))
      .map((file) => `fonts/${id}/${file}`),
  );
  const catalog = bundledFonts.flatMap(fontFiles).map(({ path }) => path);
  assert.deepEqual(onDisk.sort(), catalog.sort());
});

test("unicode ranges match the font packages", () => {
  for (const { id, subsets } of bundledFonts) {
    const ranges = JSON.parse(readFileSync(`node_modules/@fontsource/${id}/unicode.json`, "utf8"));
    for (const [subset, range] of Object.entries(subsets)) {
      if (range) assert.equal(range, ranges[subset], `${id} ${subset}`);
    }
  }
});

test("every font ships its license", () => {
  for (const { id } of bundledFonts) assert.ok(existsSync(`extension/fonts/${id}/LICENSE`), id);
});

test("findBundledFont ignores case, like CSS", () => {
  assert.equal(findBundledFont("OpenDyslexic")?.family, "OpenDyslexic");
  assert.equal(findBundledFont("opendyslexic")?.family, "OpenDyslexic");
  assert.equal(findBundledFont("Georgia"), undefined);
  assert.equal(findBundledFont(null), undefined);
});

test("fontFiles expands subsets, weights and styles", () => {
  const atkinson = fontFiles(findBundledFont("Atkinson Hyperlegible")!);
  assert.equal(atkinson.length, 8, "2 subsets × 2 weights × 2 styles");
  assert.ok(atkinson.every((file) => file.unicodeRange));
  assert.ok(fontFiles(findBundledFont("OpenDyslexic")!).every((file) => file.unicodeRange === null));
});

test("internalFamily differs from the real family name", () => {
  assert.equal(internalFamily(findBundledFont("OpenDyslexic")!), "Font Replacer OpenDyslexic");
});

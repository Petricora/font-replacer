// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cssString, findGenericFont, fontCss, fontFamilies, fontFamilyValue, normalizeFontName, roleElements, specificityBoost,
} from "../src/css.ts";
import { roles } from "../src/roles.ts";

test("normalizeFontName cleans up typed names", () => {
  assert.equal(normalizeFontName("  Iowan   Old Style "), "Iowan Old Style");
  assert.equal(normalizeFontName('"Georgia"'), "Georgia");
  assert.equal(normalizeFontName("'Georgia'"), "Georgia");
  assert.equal(normalizeFontName("\"Georgia'"), "\"Georgia'", "mismatched quotes are kept");
  assert.equal(normalizeFontName("   "), null);
  assert.equal(normalizeFontName('""'), null);
  assert.equal(normalizeFontName(null), null);
});

test("cssString quotes and escapes", () => {
  assert.equal(cssString("Georgia"), '"Georgia"');
  assert.equal(cssString("Noto Serif 日本語"), '"Noto Serif 日本語"');
  assert.equal(cssString('a"b'), '"a\\"b"');
  assert.equal(cssString("a\\b"), '"a\\\\b"');
  assert.equal(cssString("a'b"), '"a\'b"');
  assert.equal(cssString("a\nb"), '"a\\a b"');
  assert.equal(cssString("a\0b"), '"a\\0 b"');
  assert.equal(cssString("a\x7fb"), '"a\\7f b"');
});

test("nothing a user types can close the CSS string", () => {
  for (const evil of [
    'x" } body { display: none } p { x: "',
    'x\\" } body{display:none',
    "x\n} body{display:none",
    "</style><script>alert(1)</script>",
  ]) {
    const quoted = cssString(evil);
    assert.match(quoted, /^"[\s\S]*"$/);
    const inner = quoted.slice(1, -1);
    assert.doesNotMatch(inner, /(^|[^\\])(\\\\)*"/, `unescaped quote inside: ${quoted}`);
    assert.doesNotMatch(inner, /[\n\r]/);
  }
});

test("fontCss sets only font-family, for the chosen roles", () => {
  const sheet = fontCss({ body: "Iowan Old Style" });
  assert.ok(sheet.includes('font-family: "Iowan Old Style", sans-serif !important;'));
  assert.deepEqual([...sheet.matchAll(/\n\s+([a-z-]+):/g)].map((match) => match[1]), ["font-family"]);
  for (const element of roleElements.body) assert.ok(sheet.includes(element));
  assert.ok(sheet.includes("pre, pre *"));
  assert.ok(sheet.includes("code, code *"));
  assert.ok(sheet.includes("h1, h1 *"));
  assert.ok(sheet.includes(specificityBoost));
  assert.equal(fontCss({}), "");
});

test("each role gets its own rule and a fitting generic fallback", () => {
  const sheet = fontCss({ code: "Fira Code", headings: "Georgia", body: "Verdana" });
  assert.deepEqual([...sheet.matchAll(/font-family: (.*) !important;/g)].map((match) => match[1]), [
    '"Verdana", sans-serif', '"Georgia", sans-serif', '"Fira Code", monospace',
  ]);
  for (const role of roles) {
    assert.equal(fontCss({ [role]: "Georgia" }).match(/\{/g)?.length, 1);
  }
});

test("the browser's default fonts are keywords, not quoted names", () => {
  assert.equal(findGenericFont("Sans-Serif"), "sans-serif");
  assert.equal(findGenericFont("sans"), undefined);
  assert.equal(fontFamilyValue("Serif", "body"), "serif, sans-serif");
  // A lone `monospace` would change the text size.
  assert.equal(fontFamilyValue("monospace", "code"), "monospace, monospace");
});

test("bundled fonts get our copy as a fallback after the real name", () => {
  assert.deepEqual(fontFamilies("OpenDyslexic"), ["OpenDyslexic", "Font Replacer OpenDyslexic"]);
  assert.equal(fontFamilyValue("opendyslexic", "body"), '"opendyslexic", "Font Replacer OpenDyslexic", sans-serif');
  assert.deepEqual(fontFamilies("Georgia"), ["Georgia"]);
  assert.equal(fontFamilyValue("Georgia", "body"), '"Georgia", sans-serif');
});

// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import { knownFonts } from "../src/known-fonts.ts";

test("Linux fonts come before the fonts they stand in for, only on Linux", () => {
  const isFirst = (fonts: string[]) => fonts.indexOf("Liberation Sans") < fonts.indexOf("Arial");
  assert.equal(isFirst(knownFonts(true)), true);
  assert.equal(isFirst(knownFonts(false)), false);
});

test("no known font is listed twice", () => {
  assert.equal(new Set(knownFonts(true)).size, knownFonts(true).length);
});

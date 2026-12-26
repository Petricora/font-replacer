// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Pure functions that turn a user-typed font name into the stylesheet the
 * content script injects. No browser APIs live here, so it is all unit-tested.
 *
 * Invariant: the injected CSS only ever sets `font-family`. Size, weight,
 * spacing and colour stay exactly as the site styled them.
 */
import { findBundledFont, internalFamily } from "./bundled.ts";

/** Elements whose text gets the chosen font, together with their descendants. */
export const textElements = ["p", "li", "blockquote", "figcaption", "dt", "dd", "td", "th"];

/**
 * Elements that keep the site's own font even inside a text element: code
 * (monospace matters) and icon fonts (replacing them turns icons into letters).
 * Each entry also excludes everything nested inside it.
 */
export const excludedElements = [
  "code", "pre", "kbd", "samp", "tt", "var", "svg", "math",
  '[class*="icon" i]', // Material Icons, Substack/Medium icon spans, …
  '[class*="fa-"]', // Font Awesome
  '[aria-hidden="true"]',
];

/**
 * Appended to every selector. `:not(#id)` with an id that never exists adds
 * ID-level specificity without changing what matches, so our rules beat most
 * site rules even when both use !important.
 */
export const specificityBoost = ":not(#font-replacer-specificity-boost)";

/** The `id` of the <style> element the content script injects. */
export const styleElementId = "font-replacer-style";

/**
 * Cleans up a font name as typed by a user: trims whitespace, strips one pair
 * of surrounding quotes and collapses inner whitespace. Null when nothing is left.
 */
export function normalizeFontName(text: string | null | undefined): string | null {
  const trimmed = (text ?? "").trim();
  const unquoted = /^(["'])([\s\S]*)\1$/.exec(trimmed)?.[2] ?? trimmed;
  return unquoted.trim().replace(/\s+/g, " ") || null;
}

/**
 * Quotes `text` as a CSS string literal, escaping everything that could end the
 * string or the rule. SECURITY: every piece of user input that ends up in CSS
 * must go through this function.
 */
export function cssString(text: string): string {
  const escaped = text.replace(/[\\"\x00-\x1f\x7f]/g, (char) =>
    char === "\\" || char === '"'
      ? `\\${char}`
      : // Hex escape; the trailing space terminates it.
        `\\${char.charCodeAt(0).toString(16)} `,
  );
  return `"${escaped}"`;
}

/**
 * Family names to try, in order: the user's choice itself (an installed font,
 * or the page's own web font of that name), then our copy if we bundle it.
 */
export function fontFamilies(fontName: string): string[] {
  const bundled = findBundledFont(fontName);
  return bundled ? [fontName, internalFamily(bundled)] : [fontName];
}

/** `fontFamilies` as CSS: quoted and comma-separated, without a generic family. */
export function familyList(fontName: string): string {
  return fontFamilies(fontName).map(cssString).join(", ");
}

/** The `font-family` value for `fontName`, with a generic fallback. */
export function fontFamilyValue(fontName: string): string {
  return `${familyList(fontName)}, sans-serif`;
}

const text = `:is(${textElements.join(", ")})`;

// "code, code *, pre, pre *, …": an element is excluded when it, or any
// ancestor, is an excluded element.
const excluded = excludedElements.flatMap((selector) => [selector, `${selector} *`]).join(", ");

const ruleSelector = `${text}${specificityBoost},\n${text} :not(${excluded})${specificityBoost}`;

/** Complete stylesheet that shows a page's body text in `fontName`. */
export function fontCss(fontName: string): string {
  return `${ruleSelector} {\n  font-family: ${fontFamilyValue(fontName)} !important;\n}\n`;
}

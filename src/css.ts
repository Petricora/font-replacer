// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Pure functions that turn a user-typed font name into the stylesheet the
 * content script injects. No browser APIs live here, so it is all unit-tested.
 *
 * Invariant: the injected CSS only ever sets `font-family`. Size, weight,
 * spacing and color stay exactly as the site styled them. One browser quirk:
 * code whose size the site never sets grows from 13px to 16px, because Firefox
 * uses the smaller default only while the font is plain `monospace`.
 */
import { findBundledFont, internalFamily } from "./bundled.ts";
import { type BodyScope, type Fonts, type Role, roles } from "./roles.ts";

/** Code that sites show in ordinary elements, which only their classes give away. */
const codeClasses = [
  ".text-mono", ".font-mono", // GitHub's and Tailwind's class for monospaced text
  ".blob-code", ".blob-num", // GitHub: table cells of a diff
  ".react-code-text", ".react-line-number", // GitHub: lines of a file
  // GitHub: the invisible text field over a file, for the cursor and selection.
  // It must have the same font as the lines below it.
  '[class*="BlobTextarea"]',
  // The CodeMirror 6 editor, which GitHub uses to edit files: its lines and line
  // numbers. Its search panel and menus are outside this element.
  ".cm-scroller",
];

/**
 * Elements whose text gets each role's font, together with their descendants.
 * Where roles nest, the more specific one wins: code, then headings, then body.
 */
export const roleElements: Record<Role, string[]> = {
  body: ["p", "li", "blockquote", "figcaption", "dt", "dd", "td", "th"],
  headings: ["h1", "h2", "h3", "h4", "h5", "h6", '[role="heading"]'],
  code: ["code", "pre", "kbd", "samp", "tt", ...codeClasses],
};

/**
 * Elements a role leaves to other roles (or to the site), with everything inside
 * them. They can still inherit: a heading in a list item shows the body font
 * when neither the site nor the user gave headings a font.
 */
const yieldsTo: Record<Role, string[]> = {
  body: [...roleElements.headings, ...roleElements.code, "var"],
  headings: [...roleElements.code, "var"],
  code: [],
};

/**
 * Elements that keep the site's own font, with everything inside them. Replacing
 * an icon font would turn its icons into letters. With the body font on the whole
 * page, those without a font of their own still inherit it.
 */
export const keptElements = [
  "svg", "math",
  '[class*="icon" i]', // Material Icons, Substack/Medium icon spans, …
  '[class*="fa-"]', // Font Awesome
  '[aria-hidden="true"]',
];

const genericFamily: Record<Role, GenericFont> = {
  body: "sans-serif",
  headings: "sans-serif",
  code: "monospace",
};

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
 * Generic families that stand for the fonts set in the browser's own settings.
 * Pages may always use them, even when tracking protection hides the installed
 * fonts behind them.
 */
const genericFonts = ["sans-serif", "serif", "monospace"] as const;
export type GenericFont = (typeof genericFonts)[number];

/** The generic family called `name` (ignoring case, like CSS), if any. */
export function findGenericFont(name: string | null): GenericFont | undefined {
  const wanted = name?.toLowerCase();
  return genericFonts.find((generic) => generic === wanted);
}

/**
 * Family names to try, in order: the user's choice itself (an installed font,
 * or the page's own web font of that name), then our copy if we bundle it.
 */
export function fontFamilies(fontName: string): string[] {
  const bundled = findBundledFont(fontName);
  return bundled ? [fontName, internalFamily(bundled)] : [fontName];
}

/** The families to try for `fontName` as CSS, without the role's fallback. */
export function familyList(fontName: string): string {
  // Generic families are keywords: quoting one would ask for a font of that name.
  return findGenericFont(fontName) ?? fontFamilies(fontName).map(cssString).join(", ");
}

/**
 * The `font-family` value for `fontName`, with a generic fallback that suits
 * `role`. For the default code font this gives "monospace, monospace". Keep the
 * repetition: a lone `monospace` makes Firefox shrink the text.
 */
export function fontFamilyValue(fontName: string, role: Role): string {
  return `${familyList(fontName)}, ${genericFamily[role]}`;
}

/** ":not(code, code *, …)": matches neither `selectors` nor anything inside them. */
function outside(selectors: string[]): string {
  return selectors.length > 0
    ? `:not(${selectors.flatMap((selector) => [selector, `${selector} *`]).join(", ")})`
    : "";
}

/** Matches the elements `role` covers, without their descendants. */
export function roleElementSelector(role: Role, elements = roleElements[role]): string {
  return `:is(${elements.join(", ")})${outside(yieldsTo[role])}`;
}

function roleSelector(role: Role, elements = roleElements[role]): string {
  // keptElements only limits descendants: its broad class match also hits
  // layout wrappers, whose paragraphs should still change.
  return (
    `${roleElementSelector(role, elements)}${specificityBoost},\n` +
    `:is(${elements.join(", ")}) ` +
    `${outside([...yieldsTo[role], ...keptElements])}${specificityBoost}`
  );
}

function bodySelector(scope: BodyScope | undefined): string {
  if (!scope) return roleSelector("body");
  const selector = roleSelector("body", [...roleElements.body, "textarea"]);
  // Only <body> itself: the rest inherits, so icons and code that have their own
  // font keep it. Matching every element would break them.
  return scope === "page" ? `body${specificityBoost},\n${selector}` : selector;
}

/** Complete stylesheet that shows a page in `fonts`; empty when none is set. */
export function fontCss(fonts: Fonts): string {
  return roles
    .map((role) => {
      const font = fonts[role];
      if (!font) return "";
      const selector = role === "body" ? bodySelector(fonts.bodyScope) : roleSelector(role);
      return `${selector} {\n  font-family: ${fontFamilyValue(font, role)} !important;\n}\n`;
    })
    .join("");
}

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Checks whether a font is usable in the current document.
 *
 * Firefox has no API that lists installed fonts, so we measure: render a test
 * string on a canvas in each generic family, then in `"Font", <generic>`. If the
 * font exists, at least one width changes.
 *
 * The answer depends on where this runs. Firefox's anti-fingerprinting rules
 * (private windows, Strict tracking protection) can hide user-installed fonts
 * from web pages, but not from the extension's own pages. The content script
 * finds out what the page will actually render; for a font that's missing there,
 * the popup finds out whether it is installed at all.
 *
 * A page's own @font-face rules shadow system fonts of the same name (Medium
 * declares its own `OpenDyslexic`). Such a font stays unloaded until something
 * uses it, and canvas measures the fallback until then. So we ask the page to
 * load the family before measuring.
 */
import { type GenericFont, cssString, familyList, findGenericFont } from "./css.ts";

/** Mixed wide and narrow glyphs make width differences between fonts likely. */
const SAMPLE_TEXT = "mmmmmmmmmmlliiWW@#&%0123456789 Rgyjq";
const GENERIC_FAMILIES = ["monospace", "serif", "sans-serif"];
const PAGE_FONT_TIMEOUT_MS = 3000;

/**
 * Resolves once any @font-face the page declares for `families` has loaded, or
 * after a timeout. Never rejects. Resolves immediately for system-only fonts.
 */
function loadPageFont(families: string): Promise<void> {
  return new Promise((resolve) => {
    const done = () => resolve();
    setTimeout(done, PAGE_FONT_TIMEOUT_MS);
    document.fonts.load(`72px ${families}`).then(done, done);
  });
}

/**
 * Whether `families`, a CSS font-family list, renders at a different width from
 * at least one generic family. Unlike isFontAvailable, this never makes the
 * page load anything.
 */
export function isMeasurablyDifferent(families: string): boolean {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return false;
  const width = (family: string) => {
    context.font = `72px ${family}`;
    return context.measureText(SAMPLE_TEXT).width;
  };
  return GENERIC_FAMILIES.some((generic) => width(generic) !== width(`${families}, ${generic}`));
}

/**
 * Whether the document can render `fontName`: as an installed font, as the page's
 * own web font, as our bundled copy, or as one of the browser's default fonts.
 * Measures exactly the family list the stylesheet uses. Bundled fonts must
 * already be registered (see webfonts.ts).
 */
export async function isFontAvailable(fontName: string): Promise<boolean> {
  if (findGenericFont(fontName)) return true;
  const families = familyList(fontName);
  await loadPageFont(families);
  return isMeasurablyDifferent(families);
}

/**
 * Whether a font called `fontName` is installed, as far as this document can see.
 * Firefox looks up some names in the background, so a font can seem missing the
 * first time anything asks for it; ask again a little later to be sure.
 */
export function isInstalled(fontName: string): boolean {
  return isMeasurablyDifferent(cssString(fontName));
}

/** Measurements that two different fonts are very unlikely to share. */
function signature(families: string): string {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return "";
  context.font = `72px ${families}`;
  return [SAMPLE_TEXT, "The quick brown fox", "{}[]()<>=;"]
    .map((text) => {
      const { width, actualBoundingBoxAscent, actualBoundingBoxDescent } = context.measureText(text);
      return `${width} ${actualBoundingBoxAscent} ${actualBoundingBoxDescent}`;
    })
    .join("|");
}

/**
 * Which of the `installed` fonts the browser uses for `generic`. Firefox doesn't
 * tell extensions its font settings, so this compares measurements.
 */
export function identifyGeneric(generic: GenericFont, installed: string[]): string | undefined {
  const wanted = signature(generic);
  // Comparing with every other generic as the fallback rules out a font that
  // isn't found after all and only shows its fallback.
  const fallbacks = GENERIC_FAMILIES.filter((family) => family !== generic);
  return installed.find((font) =>
    fallbacks.every((fallback) => signature(`${cssString(font)}, ${fallback}`) === wanted),
  );
}

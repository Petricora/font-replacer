// SPDX-License-Identifier: GPL-3.0-or-later
/** Finds out which fonts the current page uses by itself, for the popup to show. */
import { roleElementSelector } from "./css.ts";
import { isMeasurablyDifferent } from "./detect.ts";
import { type Fonts, roles } from "./roles.ts";

/** Enough to find the main font without slowing down on huge pages. */
const MAX_ELEMENTS = 300;

/** The font-family value that covers the most text among `elements`. */
function mostUsedValue(elements: Element[]): string | undefined {
  const amounts = new Map<string, number>();
  for (const element of elements) {
    const value = getComputedStyle(element).fontFamily;
    amounts.set(value, (amounts.get(value) ?? 0) + (element.textContent?.trim().length ?? 0));
  }
  return [...amounts].sort(([, a], [, b]) => b - a)[0]?.[0];
}

/** The first family in a computed font-family value that the page can render. */
function firstRendered(value: string): string | undefined {
  const families = value.match(/"(?:[^"\\]|\\.)*"|[^,\s][^,]*/g) ?? [];
  // Others, like ui-monospace, only exist on some systems, so they are measured.
  const isGeneric = (family: string) => /^(sans-serif|serif|monospace|system-ui)$/.test(family);
  return families
    .find((family) => isGeneric(family) || isMeasurablyDifferent(family))
    ?.replace(/^"(.*)"$/, "$1");
}

/**
 * The main font of each role as the site designed it: a family name or a
 * generic keyword. Roles without any text, or with an unknown font, are missing.
 * `ourStyle` is switched off while looking; nothing is painted in between.
 */
export function findSiteFonts(ourStyle: HTMLStyleElement | null): Fonts {
  if (ourStyle) ourStyle.disabled = true;
  try {
    const fonts: Fonts = {};
    for (const role of roles) {
      // Keyboard keys often have the font of the buttons around them, not the code font.
      const elements = [...document.querySelectorAll(`${roleElementSelector(role)}:not(kbd)`)].slice(0, MAX_ELEMENTS);
      const value = mostUsedValue(elements);
      const font = value && firstRendered(value);
      if (font) fonts[role] = font;
    }
    return fonts;
  } finally {
    if (ourStyle) ourStyle.disabled = false;
  }
}

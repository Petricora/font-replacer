// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Catalog of the fonts shipped inside the extension. Pure data and lookups.
 *
 * Why bundle at all: Android doesn't let users install fonts for other apps, so
 * on a phone only the OS's own fonts exist. Bundled fonts work everywhere.
 *
 * The files live in extension/fonts/<id>/. scripts/copy-fonts.ts copies them
 * from the pinned @fontsource/<id> devDependencies, along with each font's (SIL
 * OFL) license. bundled.test.ts checks that this catalog and the copied files
 * match exactly.
 *
 * A bundled font is a fallback. The stylesheet asks for the user's typed name
 * first (an installed copy, or the page's own web font) and then for our copy,
 * registered under `internalFamily`.
 */

export interface BundledFont {
  /** Fontsource package id, which is also the folder name in extension/fonts/. */
  id: string;
  /** The name users see, pick and type. */
  family: string;
  /** Subset name -> unicode range. A null range means the file isn't subsetted. */
  subsets: Record<string, string | null>;
  weights: number[];
  styles: ("normal" | "italic")[];
  /** The popup offers monospaced fonts for code, and the others for the other roles. */
  monospaced?: boolean;
}

/** One font file. */
export interface FontFile {
  path: string;
  weight: string;
  style: string;
  unicodeRange: string | null;
}

// Unicode ranges of Fontsource's subsets (from the packages' unicode.json).
// They let the browser skip files a page doesn't need.
const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

/** Bundled families, in the order the popup lists them. */
export const bundledFonts: readonly BundledFont[] = [
  {
    id: "opendyslexic",
    family: "OpenDyslexic",
    subsets: { latin: null },
    weights: [400, 700],
    styles: ["normal", "italic"],
  },
  {
    id: "atkinson-hyperlegible",
    family: "Atkinson Hyperlegible",
    subsets: { latin: LATIN, "latin-ext": LATIN_EXT },
    weights: [400, 700],
    styles: ["normal", "italic"],
  },
  {
    id: "lexend",
    family: "Lexend",
    subsets: { latin: LATIN, "latin-ext": LATIN_EXT },
    weights: [400, 700],
    styles: ["normal"],
  },
  {
    id: "literata",
    family: "Literata",
    subsets: { latin: LATIN, "latin-ext": LATIN_EXT },
    weights: [400, 700],
    styles: ["normal", "italic"],
  },
  {
    id: "atkinson-hyperlegible-mono",
    family: "Atkinson Hyperlegible Mono",
    subsets: { latin: LATIN, "latin-ext": LATIN_EXT },
    weights: [400, 700],
    styles: ["normal", "italic"],
    monospaced: true,
  },
];

/** The bundled font whose family is `name` (ignoring case, like CSS), if any. */
export function findBundledFont(name: string | null): BundledFont | undefined {
  const wanted = name?.toLowerCase();
  return bundledFonts.find((font) => font.family.toLowerCase() === wanted);
}

/**
 * Family name our copy is registered under. It differs from the real name, so
 * it never merges with an installed font or the page's own web font.
 */
export function internalFamily(font: BundledFont): string {
  return `Font Replacer ${font.family}`;
}

/** Every file that makes up `font`. */
export function fontFiles({ id, subsets, weights, styles }: BundledFont): FontFile[] {
  return Object.entries(subsets).flatMap(([subset, unicodeRange]) =>
    weights.flatMap((weight) =>
      styles.map((style) => ({
        path: `fonts/${id}/${id}-${subset}-${weight}-${style}.woff2`,
        weight: String(weight),
        style,
        unicodeRange,
      })),
    ),
  );
}

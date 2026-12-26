// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Common font names. Firefox doesn't tell extensions which fonts its settings
 * use, so the popup compares them with these to show "Serif: Georgia" and not
 * just "Serif" (see identifyGeneric in detect.ts). Nothing breaks when a name
 * is missing here. Windows lists some weights as fonts of their own; those come
 * last, so that a plain name wins if both measure the same.
 */
const commonFonts = [
  "Aptos", "Arial", "Avenir Next", "Bahnschrift", "Baskerville", "Book Antiqua", "Calibri",
  "Cambria", "Candara", "Charter", "Comic Sans MS", "Constantia", "Corbel",
  "Crimson Pro", "EB Garamond", "Fira Sans",
  "Franklin Gothic Medium", "Futura", "Garamond", "Geneva", "Georgia", "Gill Sans",
  "Helvetica Neue", "Hoefler Text", "IBM Plex Sans", "IBM Plex Serif", "Inter",
  "Iowan Old Style", "Lato", "Lora", "Lucida Grande",
  "Merriweather", "Montserrat", "New York", "Nunito", "Open Sans",
  "Optima", "PT Sans", "PT Serif", "Palatino", "Palatino Linotype", "Poppins", "Raleway",
  "Roboto", "Roboto Slab", "Rubik", "Segoe UI", "Sitka Text", "Source Sans 3",
  "Source Sans Pro", "Source Serif 4", "Source Serif Pro", "Tahoma", "Times New Roman",
  "Trebuchet MS", "Verdana", "Work Sans",
  "Cascadia Code", "Cascadia Mono", "Consolas", "Courier New", "Fira Code",
  "Fira Mono", "Hack", "IBM Plex Mono", "Inconsolata", "Iosevka", "JetBrains Mono",
  "Lucida Console", "Menlo", "Monaco", "PT Mono",
  "Roboto Mono", "SF Mono", "Source Code Pro",
  "Fira Sans Book", "Fira Sans Light", "Fira Sans Medium", "IBM Plex Sans Light",
  "IBM Plex Sans Medium", "IBM Plex Sans Text", "IBM Plex Serif Light", "IBM Plex Serif Medium",
  "IBM Plex Serif Text", "Inter Light", "Inter Medium", "Open Sans Light", "Open Sans Medium",
  "Roboto Light", "Roboto Medium", "Segoe UI Light", "Segoe UI Semibold", "Segoe UI Semilight",
  "Cascadia Code Light", "Cascadia Code SemiLight", "Cascadia Mono Light",
  "Cascadia Mono SemiLight", "Fira Code Light", "Fira Code Medium", "Fira Code Retina",
  "Fira Code SemiBold", "Fira Mono Medium", "IBM Plex Mono Light", "IBM Plex Mono Medium",
  "IBM Plex Mono Text", "JetBrains Mono Light", "JetBrains Mono Medium", "JetBrains Mono NL",
  "Roboto Mono Light", "Roboto Mono Medium", "Source Code Pro Light", "Source Code Pro Medium",
];

/** Fonts that mostly come with Linux. */
const linuxFonts = [
  "Adwaita Sans", "C059", "Caladea", "Cantarell", "Carlito", "DejaVu Sans", "DejaVu Serif",
  "FreeSans", "FreeSerif", "Gelasio", "Liberation Sans", "Liberation Serif", "Nimbus Roman",
  "Nimbus Sans", "Noto Sans", "Noto Serif", "P052", "Red Hat Text", "TeX Gyre Heros",
  "TeX Gyre Pagella", "TeX Gyre Termes", "Ubuntu", "Ubuntu Sans",
  "Adwaita Mono", "DejaVu Sans Mono", "FreeMono", "Liberation Mono", "Nimbus Mono PS",
  "Noto Sans Mono", "Red Hat Mono", "Ubuntu Mono", "Ubuntu Sans Mono",
];

/**
 * All known fonts, in the order to compare them. Linux answers requests for a
 * missing font with a similar one, such as Liberation Sans for Arial, so there
 * the real names have to come first.
 */
export function knownFonts(isLinux: boolean): string[] {
  return isLinux ? [...linuxFonts, ...commonFonts] : [...commonFonts, ...linuxFonts];
}

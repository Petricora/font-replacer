// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Common fonts the popup looks for on the user's device. Firefox has no API
 * that lists installed fonts, so it can only suggest names it knows; users can
 * type any other name. Adding a name here is all it takes to suggest it.
 */

const proportional = [
  "Aptos", "Arial", "Avenir Next", "Bahnschrift", "Baskerville", "Book Antiqua", "Calibri",
  "Cambria", "Candara", "Cantarell", "Charter", "Comic Sans MS", "Constantia", "Corbel",
  "Crimson Pro", "DejaVu Sans", "DejaVu Serif", "EB Garamond", "Fira Sans",
  "Franklin Gothic Medium", "Futura", "Garamond", "Geneva", "Georgia", "Gill Sans",
  "Helvetica Neue", "Hoefler Text", "IBM Plex Sans", "IBM Plex Serif", "Inter",
  "Iowan Old Style", "Lato", "Liberation Sans", "Liberation Serif", "Lora", "Lucida Grande",
  "Merriweather", "Montserrat", "New York", "Noto Sans", "Noto Serif", "Nunito", "Open Sans",
  "Optima", "PT Sans", "PT Serif", "Palatino", "Palatino Linotype", "Poppins", "Raleway",
  "Roboto", "Roboto Slab", "Rubik", "Segoe UI", "Sitka Text", "Source Sans 3",
  "Source Sans Pro", "Source Serif 4", "Source Serif Pro", "Tahoma", "Times New Roman",
  "Trebuchet MS", "Ubuntu", "Verdana", "Work Sans",
];

const monospaced = [
  "Cascadia Code", "Cascadia Mono", "Consolas", "Courier New", "DejaVu Sans Mono", "Fira Code",
  "Fira Mono", "Hack", "IBM Plex Mono", "Inconsolata", "Iosevka", "JetBrains Mono",
  "Liberation Mono", "Lucida Console", "Menlo", "Monaco", "Noto Sans Mono", "PT Mono",
  "Roboto Mono", "SF Mono", "Source Code Pro", "Ubuntu Mono",
];

export const knownFonts: readonly { family: string; monospaced: boolean }[] = [
  ...proportional.map((family) => ({ family, monospaced: false })),
  ...monospaced.map((family) => ({ family, monospaced: true })),
];

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The colour theme of the popup and the settings page. common.css holds the
 * colours; this only sets the data-theme attribute that picks between them.
 *
 * storage.local (see storage.ts) is the source of truth, but reading it is
 * asynchronous, so they would first flash in the wrong theme. Hence the
 * copy in localStorage, which can be read before the first paint. It is only a
 * copy because Firefox may clear localStorage along with browsing data.
 */
const themes = ["system", "light", "dark"] as const;
export type Theme = (typeof themes)[number];

const CACHE_KEY = "theme";

/** `value` if it is a theme, else the default. */
export function toTheme(value: unknown): Theme {
  return themes.find((theme) => theme === value) ?? "system";
}

export function cachedTheme(): Theme {
  return toTheme(localStorage.getItem(CACHE_KEY));
}

/** Shows this page in `theme` and remembers it for the next first paint. */
export function showTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(CACHE_KEY, theme);
}

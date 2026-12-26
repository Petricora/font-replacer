// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The popup's colour theme. popup.css holds the colours; this only sets the
 * data-theme attribute that picks between them.
 *
 * storage.local (see storage.ts) is the source of truth, but reading it is
 * asynchronous, so the popup would first flash in the wrong theme. Hence the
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

/** Shows the popup in `theme` and remembers it for the next first paint. */
export function showTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(CACHE_KEY, theme);
}

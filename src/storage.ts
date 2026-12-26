// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Thin wrappers around browser.storage.local, the single source of truth for
 * all settings. All storage access goes through this module.
 *
 * Layout: "theme" holds the popup's theme, and there is one key per site (see siteKey in site.ts), for example
 *   "site:medium.com" -> { body: "Iowan Old Style", code: "Fira Code" }
 * Sites without any chosen font have no key.
 */
import type { Fonts } from "./roles.ts";
import { type Theme, toTheme } from "./theme.ts";

const THEME_KEY = "theme";

/** The fonts stored under `key`; empty when there are none. */
export async function getFonts(key: string): Promise<Fonts> {
  const items = await browser.storage.local.get(key);
  return items[key] ?? {};
}

/** Replaces all fonts stored for the site `key`. */
export function setFonts(key: string, fonts: Fonts): Promise<void> {
  return Object.keys(fonts).length > 0
    ? browser.storage.local.set({ [key]: fonts })
    : browser.storage.local.remove(key);
}

/** Calls `listener` whenever the fonts stored for `key` change, from any tab or the popup. */
export function onFontsChange(key: string, listener: (fonts: Fonts) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[key];
    if (area === "local" && change) listener(change.newValue ?? {});
  });
}

export async function getTheme(): Promise<Theme> {
  return toTheme((await browser.storage.local.get(THEME_KEY))[THEME_KEY]);
}

export function setTheme(theme: Theme): Promise<void> {
  return browser.storage.local.set({ [THEME_KEY]: theme });
}

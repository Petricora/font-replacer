// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Thin wrappers around browser.storage.local, the single source of truth for
 * per-site settings. All storage access goes through this module.
 *
 * Layout: one key per site (see siteKey in site.ts), for example
 *   "site:medium.com" -> { body: "Iowan Old Style", code: "Fira Code" }
 * Sites without any chosen font have no key.
 */
import type { Fonts } from "./roles.ts";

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

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Thin wrappers around browser.storage.local, the single source of truth for
 * per-site settings. All storage access goes through this module.
 *
 * Layout: one key per site (see siteKey in site.ts), for example
 *   "site:medium.com" -> { body: "Iowan Old Style" }
 */

interface SiteSettings {
  /** Font for body text. */
  body?: string;
}

function bodyFont(settings: unknown): string | null {
  return (settings as SiteSettings | undefined)?.body ?? null;
}

/** The font stored under `key`, or null. */
export async function getFont(key: string): Promise<string | null> {
  const items = await browser.storage.local.get(key);
  return bodyFont(items[key]);
}

/** Stores `font` for the site `key`. */
export function setFont(key: string, font: string): Promise<void> {
  const settings: SiteSettings = { body: font };
  return browser.storage.local.set({ [key]: settings });
}

/** Forgets all settings for the site `key`. */
export function removeSite(key: string): Promise<void> {
  return browser.storage.local.remove(key);
}

/** Calls `listener` whenever the font stored for `key` changes, from any tab or the popup. */
export function onFontChange(key: string, listener: (font: string | null) => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    const change = changes[key];
    if (area === "local" && change) listener(bodyFont(change.newValue));
  });
}

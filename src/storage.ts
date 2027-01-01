// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * All stored settings. Nothing else touches browser.storage.
 *
 * storage.local, on disk:
 *   "site:medium.com" -> { body: "Iowan Old Style", code: "Fira Code" }
 *       Can also have a bodyScope (see roles.ts), which isn't a font.
 *       One key per site (see siteKey in site.ts); sites without fonts have none.
 *   "theme" -> the theme of the popup and the settings page
 *
 * storage.session, in memory only:
 *   The same "site:" keys, for fonts chosen in private windows. In those windows
 *   they take the place of the site's saved fonts, so an empty object means "the
 *   site's own fonts". Nothing in normal windows ever shows them. They must
 *   never be saved to disk: Mozilla's add-on policies forbid storing data from
 *   private browsing.
 */
import type { FontsChangedMessage, GetPrivateFontsRequest } from "./messages.ts";
import { type Fonts, fontNames } from "./roles.ts";
import { hostFromKey } from "./site.ts";
import { type Theme, toTheme } from "./theme.ts";

const THEME_KEY = "theme";

/** For content scripts: the fonts to show on the site `key`; empty when there are none. */
export async function getFonts(key: string): Promise<Fonts> {
  if (browser.extension.inIncognitoContext) {
    const request: GetPrivateFontsRequest = { type: "get-private-fonts", key };
    const fonts: Fonts | null = await browser.runtime.sendMessage(request);
    if (fonts) return fonts;
  }
  return (await browser.storage.local.get(key))[key] ?? {};
}

/** For content scripts: calls `listener` whenever the fonts for the site `key` change. */
export function onFontsChange(key: string, listener: (fonts: Fonts) => void): void {
  const refresh = () => void getFonts(key).then(listener);
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[key]) refresh();
  });
  // Content scripts get no events for storage.session, so setFonts tells them.
  browser.runtime.onMessage.addListener((message: unknown) => {
    const { type, key: changed } = message as FontsChangedMessage;
    if (type === "fonts-changed" && changed === key) refresh();
  });
}

/** Replaces all fonts for the site `key`, as chosen in a private window or a normal one. */
export async function setFonts(key: string, fonts: Fonts, isPrivate: boolean): Promise<void> {
  if (!isPrivate) {
    if (fontNames(fonts).length > 0) await browser.storage.local.set({ [key]: fonts });
    else await browser.storage.local.remove(key);
    return;
  }
  await browser.storage.session.set({ [key]: fonts });
  const message: FontsChangedMessage = { type: "fonts-changed", key };
  const tabs = (await browser.tabs.query({})).filter((tab) => tab.incognito);
  // Tabs without our content script reject the message; that's fine.
  await Promise.allSettled(tabs.map((tab) => browser.tabs.sendMessage(tab.id!, message)));
}

export interface Site {
  key: string;
  host: string;
  fonts: Fonts;
}

function toSites(items: Record<string, any>): Site[] {
  return Object.entries(items)
    .flatMap(([key, fonts]) => {
      const host = hostFromKey(key);
      return host ? [{ key, host, fonts }] : [];
    })
    .sort((a, b) => a.host.localeCompare(b.host));
}

/** All sites with saved fonts, by name. */
export async function getSites(): Promise<Site[]> {
  return toSites(await browser.storage.local.get());
}

/** Calls `listener` whenever the saved sites or their fonts change. */
export function onSitesChange(listener: () => void): void {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.keys(changes).some(hostFromKey)) listener();
  });
}

export function removeSites(keys: string[]): Promise<void> {
  return browser.storage.local.remove(keys);
}

/** Every font chosen on any site; those from private windows only if `isPrivate`. */
export async function getUsedFonts(isPrivate: boolean): Promise<string[]> {
  const sites = await getSites();
  if (isPrivate) sites.push(...toSites(await browser.storage.session.get()));
  return sites.flatMap(({ fonts }) => fontNames(fonts));
}

/** The fonts chosen for `key` in a private window; null when none were. */
export async function readPrivateFonts(key: string): Promise<Fonts | null> {
  return (await browser.storage.session.get(key))[key] ?? null;
}

export function forgetPrivateFonts(): Promise<void> {
  return browser.storage.session.clear();
}

export async function getTheme(): Promise<Theme> {
  return toTheme((await browser.storage.local.get(THEME_KEY))[THEME_KEY]);
}

export function setTheme(theme: Theme): Promise<void> {
  return browser.storage.local.set({ [THEME_KEY]: theme });
}

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Pure functions mapping a page's hostname to its per-site storage key. The
 * popup and the content script both use these, so they always agree on keys.
 */

/**
 * Hostname as we show it and store it: lower-case, without a leading `www.` or
 * trailing dot. Null for pages without a hostname (file:, about:, …).
 */
export function displayHost(hostname: string | null | undefined): string | null {
  const host = (hostname ?? "")
    .trim()
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");
  return host || null;
}

/**
 * storage.local key holding the settings for `hostname`, or null if the page
 * has no hostname. Example: "www.Medium.com" -> "site:medium.com".
 */
export function siteKey(hostname: string | null | undefined): string | null {
  const host = displayHost(hostname);
  return host && `site:${host}`;
}

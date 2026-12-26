// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Pure functions mapping a page's hostname to its per-site storage key and back.
 * Everything uses these, so all parts of the extension agree on keys.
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

const PREFIX = "site:";

/**
 * storage.local key holding the settings for `hostname`, or null if the page
 * has no hostname. Example: "www.Medium.com" -> "site:medium.com".
 */
export function siteKey(hostname: string | null | undefined): string | null {
  const host = displayHost(hostname);
  return host && PREFIX + host;
}

/** The host that `key` belongs to, or null if it isn't a siteKey. */
export function hostFromKey(key: string): string | null {
  return key.startsWith(PREFIX) ? key.slice(PREFIX.length) : null;
}

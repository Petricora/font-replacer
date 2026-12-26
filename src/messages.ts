// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The messages between the extension's parts: the popup, the content script in
 * each tab, and the background script.
 */
import type { Fonts, Role } from "./roles.ts";

// Popup to content script

/** Asks for a SiteStatus. */
export interface GetStatusRequest {
  type: "get-status";
}

/** Says that the fonts for the site `key` changed in private windows. */
export interface FontsChangedMessage {
  type: "fonts-changed";
  key: string;
}

export type TabMessage = GetStatusRequest | FontsChangedMessage;

export interface SiteStatus {
  /** location.hostname of the tab. */
  hostname: string;
  /** The fonts stored for this site. */
  fonts: Fonts;
  /** Roles whose stored font isn't available on this page. */
  missing: Role[];
  /** The site's own main font for each role (see site-fonts.ts). */
  siteFonts: Fonts;
}

// Content script to background script

/** Asks for the Fonts chosen for `key` in private windows, or null. */
export interface GetPrivateFontsRequest {
  type: "get-private-fonts";
  key: string;
}

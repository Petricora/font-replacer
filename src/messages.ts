// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The message protocol between the popup and a tab's content script, sent with
 * browser.tabs.sendMessage / browser.runtime.onMessage.
 */
import type { Fonts, Role } from "./roles.ts";

/** Asks for a SiteStatus. */
export interface GetStatusRequest {
  type: "get-status";
}

/** Asks for a PageFonts. */
export interface GetPageFontsRequest {
  type: "get-page-fonts";
  /** Font names to look for on the page. */
  candidates: string[];
}

export type Request = GetStatusRequest | GetPageFontsRequest;

export interface SiteStatus {
  /** location.hostname of the tab. */
  hostname: string;
  /** The fonts stored for this site. */
  fonts: Fonts;
  /** Roles whose stored font isn't available on this page. */
  missing: Role[];
}

export interface PageFonts {
  /** The site's own main font for each role (see site-fonts.ts). */
  siteFonts: Fonts;
  /** The candidates this page can't use. */
  blocked: string[];
}

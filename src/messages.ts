// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The message protocol between the popup and a tab's content script, sent with
 * browser.tabs.sendMessage / browser.runtime.onMessage. Only one message exists.
 */

import type { Fonts, Role } from "./roles.ts";

export interface GetStatusRequest {
  type: "get-status";
}

export interface SiteStatus {
  /** location.hostname of the tab. */
  hostname: string;
  /** The fonts stored for this site. */
  fonts: Fonts;
  /** Roles whose stored font isn't available on this page. */
  missing: Role[];
}

export const getStatusRequest: GetStatusRequest = { type: "get-status" };

export function isGetStatusRequest(message: unknown): message is GetStatusRequest {
  return (message as Partial<GetStatusRequest> | null)?.type === getStatusRequest.type;
}

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * The message protocol between the popup and a tab's content script, sent with
 * browser.tabs.sendMessage / browser.runtime.onMessage. Only one message exists.
 */

export interface GetStatusRequest {
  type: "get-status";
}

export interface SiteStatus {
  /** location.hostname of the tab. */
  hostname: string;
  /** The font stored for this site. */
  font: string | null;
  /** Whether `font` is available on this page; null when no font is stored. */
  detected: boolean | null;
}

export const getStatusRequest: GetStatusRequest = { type: "get-status" };

export function isGetStatusRequest(message: unknown): message is GetStatusRequest {
  return (message as Partial<GetStatusRequest> | null)?.type === getStatusRequest.type;
}

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Background script. It only serves private windows, whose fonts are kept in
 * memory (see storage.ts): Firefox doesn't let content scripts read
 * storage.session, so they ask here. Firefox stops this script when it is idle
 * and starts it again for these events.
 */
import type { GetPrivateFontsRequest } from "./messages.ts";
import { forgetPrivateFonts, readPrivateFonts } from "./storage.ts";

// Only our own content scripts can send this; web pages can't.
browser.runtime.onMessage.addListener((message: unknown) => {
  const request = message as GetPrivateFontsRequest;
  return request.type === "get-private-fonts" ? readPrivateFonts(request.key) : undefined;
});

// Forget the fonts once the last private tab is gone.
browser.tabs.onRemoved.addListener(async (tabId, { windowId, isWindowClosing }) => {
  const remaining = (await browser.tabs.query({})).filter(
    (tab) => tab.id !== tabId && !(isWindowClosing && tab.windowId === windowId),
  );
  if (!remaining.some((tab) => tab.incognito)) await forgetPrivateFonts();
});

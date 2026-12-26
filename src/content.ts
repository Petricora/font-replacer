// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Content script entry point. Firefox injects it into every page at
 * document_start (see manifest.json), so keep it small.
 *
 * It owns exactly one thing on the page: a <style> element, present when the
 * site has a stored font and absent otherwise. It reacts to storage changes, so
 * the popup never talks to the page to apply a font; it only writes storage.
 */
import { findBundledFont } from "./bundled.ts";
import { fontCss, styleElementId } from "./css.ts";
import { isFontAvailable } from "./detect.ts";
import { type SiteStatus, isGetStatusRequest } from "./messages.ts";
import { siteKey } from "./site.ts";
import { getFont, onFontChange } from "./storage.ts";
import { ensureRegistered } from "./webfonts.ts";

/** Resolves when `font` can be rendered: right away unless it is a bundled one. */
async function ensureFontReady(font: string): Promise<void> {
  const bundled = findBundledFont(font);
  if (bundled) await ensureRegistered(bundled);
}

/** Adds or updates our <style> for `font`; removes it when `font` is null. */
function applyFont(font: string | null): void {
  const existing = document.getElementById(styleElementId);
  if (!font) {
    existing?.remove();
    return;
  }
  void ensureFontReady(font);
  const style = existing ?? document.createElement("style");
  style.id = styleElementId;
  // textContent, never innerHTML: the CSS is text, not markup.
  style.textContent = fontCss(font);
  // At document_start <head> may not exist yet; <html> always does.
  if (!style.isConnected) (document.head ?? document.documentElement).append(style);
}

async function getStatus(key: string): Promise<SiteStatus> {
  const font = await getFont(key);
  let detected: boolean | null = null;
  if (font) {
    await ensureFontReady(font);
    detected = await isFontAvailable(font);
  }
  return { hostname: location.hostname, font, detected };
}

const key = siteKey(location.hostname);
if (key && document.documentElement?.localName === "html") {
  // Returning a promise from the listener sends its value back.
  browser.runtime.onMessage.addListener((message: unknown) =>
    isGetStatusRequest(message) ? getStatus(key) : undefined,
  );
  onFontChange(key, applyFont);
  void getFont(key).then(applyFont);
}

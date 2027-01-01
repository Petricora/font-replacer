// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Content script entry point. Firefox injects it into every page at
 * document_start (see manifest.json), so keep it small.
 *
 * It owns exactly one thing on the page: a <style> element, present when the
 * site has stored fonts and absent otherwise. It reacts to storage changes, so
 * the popup never talks to the page to apply a font; it only writes storage.
 */
import { findBundledFont } from "./bundled.ts";
import { fontCss, styleElementId } from "./css.ts";
import { isFontAvailable } from "./detect.ts";
import type { SiteStatus, TabMessage } from "./messages.ts";
import { type Fonts, fontNames, roles } from "./roles.ts";
import { findSiteFonts } from "./site-fonts.ts";
import { siteKey } from "./site.ts";
import { getFonts, onFontsChange } from "./storage.ts";
import { ensureRegistered } from "./webfonts.ts";

/** Resolves when `font` can be rendered: right away unless it is a bundled one. */
async function ensureFontReady(font: string): Promise<void> {
  const bundled = findBundledFont(font);
  if (bundled) await ensureRegistered(bundled);
}

/**
 * Our <style>, if the page has one. It can come from an earlier copy of this
 * script, from before an update. Other elements that a page gives our id don't count.
 */
function findStyle(): HTMLStyleElement | null {
  return document.querySelector<HTMLStyleElement>(`style#${styleElementId}`);
}

/**
 * Makes open CodeMirror editors measure their text again. They remember where
 * everything is, so after a font change the cursor and clicks would be off until
 * the next keystroke. They can't notice a new font, but do react to a resize.
 */
function remeasureEditors(): void {
  if (document.querySelector(".cm-scroller")) window.dispatchEvent(new Event("resize"));
}

/** Adds or updates our <style> for `fonts`; removes it when none is set. */
function applyFonts(fonts: Fonts): void {
  const existing = findStyle();
  const css = fontCss(fonts);
  void Promise.all(fontNames(fonts).map(ensureFontReady)).then(remeasureEditors);
  if (!css) {
    existing?.remove();
    return;
  }
  const style = existing ?? document.createElement("style");
  style.id = styleElementId;
  // textContent, never innerHTML: the CSS is text, not markup.
  style.textContent = css;
  // At document_start <head> may not exist yet; <html> always does.
  if (!style.isConnected) (document.head ?? document.documentElement).append(style);
}

/** The fonts among `fonts` that this page can't show. */
async function findMissing(fonts: string[]): Promise<string[]> {
  const missing = await Promise.all(
    fonts.map(async (font) => {
      await ensureFontReady(font);
      return (await isFontAvailable(font)) ? [] : [font];
    }),
  );
  return missing.flat();
}

async function getStatus(key: string): Promise<SiteStatus> {
  const fonts = await getFonts(key);
  const missing = await findMissing(fontNames(fonts));
  return {
    hostname: location.hostname,
    fonts,
    missing: roles.filter((role) => missing.includes(fonts[role] ?? "")),
    siteFonts: findSiteFonts(findStyle()),
  };
}

const key = siteKey(location.hostname);
if (key && document.documentElement?.localName === "html") {
  // Returning a promise from the listener sends its value back. Only our own
  // popup can send these messages; web pages can't.
  browser.runtime.onMessage.addListener((data: unknown) => {
    const message = data as TabMessage;
    if (message.type === "get-status") return getStatus(key);
    if (message.type === "find-missing") return findMissing(message.fonts);
    return undefined;
  });
  onFontsChange(key, applyFonts);
  const refresh = () => void getFonts(key).then(applyFonts);
  // The Back button can show a page that Firefox kept, which missed any changes.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) refresh();
  });
  refresh();
}

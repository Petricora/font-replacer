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
import { isFontAvailable, isInstalled } from "./detect.ts";
import type { PageFonts, Request, SiteStatus } from "./messages.ts";
import { type Fonts, roles } from "./roles.ts";
import { findSiteFonts } from "./site-fonts.ts";
import { siteKey } from "./site.ts";
import { getFonts, onFontsChange } from "./storage.ts";
import { ensureRegistered } from "./webfonts.ts";

/** Resolves when `font` can be rendered: right away unless it is a bundled one. */
async function ensureFontReady(font: string): Promise<void> {
  const bundled = findBundledFont(font);
  if (bundled) await ensureRegistered(bundled);
}

/** Adds or updates our <style> for `fonts`; removes it when none is set. */
function applyFonts(fonts: Fonts): void {
  const existing = document.getElementById(styleElementId);
  const css = fontCss(fonts);
  if (!css) {
    existing?.remove();
    return;
  }
  for (const font of Object.values(fonts)) void ensureFontReady(font);
  const style = existing ?? document.createElement("style");
  style.id = styleElementId;
  // textContent, never innerHTML: the CSS is text, not markup.
  style.textContent = css;
  // At document_start <head> may not exist yet; <html> always does.
  if (!style.isConnected) (document.head ?? document.documentElement).append(style);
}

async function getStatus(key: string): Promise<SiteStatus> {
  const fonts = await getFonts(key);
  const missing = await Promise.all(
    roles.map(async (role) => {
      const font = fonts[role];
      if (!font) return [];
      await ensureFontReady(font);
      return (await isFontAvailable(font)) ? [] : [role];
    }),
  );
  return { hostname: location.hostname, fonts, missing: missing.flat() };
}

function getPageFonts(candidates: string[]): PageFonts {
  const style = document.getElementById(styleElementId);
  // The page's own web fonts may not be loaded yet, but would work.
  const declared = new Set([...document.fonts].map(({ family }) => family.replace(/^"|"$/g, "").toLowerCase()));
  return {
    siteFonts: findSiteFonts(style instanceof HTMLStyleElement ? style : null),
    blocked: candidates.filter((font) => !declared.has(font.toLowerCase()) && !isInstalled(font)),
  };
}

const key = siteKey(location.hostname);
if (key && document.documentElement?.localName === "html") {
  // Returning a promise from the listener sends its value back. Only our own
  // popup can send these messages; web pages can't.
  browser.runtime.onMessage.addListener((message: unknown) => {
    const request = message as Request;
    if (request.type === "get-status") return getStatus(key);
    if (request.type === "get-page-fonts") return Promise.resolve(getPageFonts(request.candidates));
    return undefined;
  });
  onFontsChange(key, applyFonts);
  void getFonts(key).then(applyFonts);
}

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Registers bundled fonts with the current page.
 *
 * Each file is fetched from the extension and handed to the page as raw bytes
 * (`new FontFace(family, bytes)` + `document.fonts.add`). No URL reaches the
 * page, so its Content-Security-Policy (`font-src`) can't block the font.
 *
 * Content scripts can only read the files because manifest.json lists them
 * under web_accessible_resources.
 */
import { type BundledFont, type FontFile, fontFiles, internalFamily } from "./bundled.ts";

/** Family -> its registration, so each font is fetched at most once per page. */
const registrations = new Map<string, Promise<void>>();

async function addFontFile(family: string, file: FontFile): Promise<void> {
  const response = await fetch(browser.runtime.getURL(file.path));
  const descriptors: FontFaceDescriptors = { weight: file.weight, style: file.style };
  if (file.unicodeRange) descriptors.unicodeRange = file.unicodeRange;
  const face = new FontFace(family, await response.arrayBuffer(), descriptors);
  document.fonts.add(face);
  await face.load();
}

/**
 * Resolves once all of `font`'s files are registered with the page. Safe to
 * call repeatedly. Never rejects: a failure is logged and the page falls back
 * to the next font in the stack.
 */
export function ensureRegistered(font: BundledFont): Promise<void> {
  const family = internalFamily(font);
  let registration = registrations.get(family);
  if (!registration) {
    registration = Promise.all(fontFiles(font).map((file) => addFontFile(family, file))).then(
      () => {},
      (error: unknown) => console.warn("Font Replacer: couldn't load bundled font", family, error),
    );
    registrations.set(family, registration);
  }
  return registration;
}

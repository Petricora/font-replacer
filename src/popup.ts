// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Toolbar popup (extension/popup/popup.html).
 *
 * On open:
 *   1. No host permission? Show #no-access with a Grant button.
 *   2. Ask the active tab's content script for its status. No answer? Show
 *      #unavailable (restricted page, or opened before the extension was).
 *   3. Otherwise show #font-form for that site.
 *
 * Applying or resetting only writes storage. Content scripts see the change and
 * restyle the page; the popup then asks for status again to show whether the
 * font was detected.
 */
import { bundledFonts, findBundledFont } from "./bundled.ts";
import { normalizeFontName } from "./css.ts";
import { type SiteStatus, getStatusRequest } from "./messages.ts";
import { displayHost, siteKey } from "./site.ts";
import { removeSite, setFont } from "./storage.ts";

/** Must match host_permissions in manifest.json. */
const HOST_ACCESS = { origins: ["<all_urls>"] };

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`popup.html has no matching #${id}`);
  return element;
}

const sections = {
  noAccess: byId("no-access", HTMLElement),
  unavailable: byId("unavailable", HTMLElement),
  form: byId("font-form", HTMLFormElement),
};
const siteLabel = byId("site", HTMLElement);
const fontInput = byId("font", HTMLInputElement);
const bundledSelect = byId("bundled", HTMLSelectElement);
const statusLine = byId("status", HTMLElement);

/** The site the popup is showing, once known. */
let current: { tab: browser.tabs.Tab; key: string } | null = null;

// Rendering

function showSection(visible: keyof typeof sections): void {
  for (const [name, element] of Object.entries(sections)) element.hidden = name !== visible;
}

/** Shows `font` in the text field, and in the dropdown when it is a bundled one. */
function showFont(font: string | null): void {
  fontInput.value = font ?? "";
  bundledSelect.value = findBundledFont(font)?.family ?? "";
}

function showStatus(kind: "ok" | "warn" | "", text: string): void {
  statusLine.textContent = text;
  statusLine.className = kind;
}

function renderDetection({ font, detected }: SiteStatus): void {
  if (!font) {
    showStatus("", "");
  } else if (detected) {
    showStatus("ok", `✓ Showing this site in ${font}.`);
  } else {
    showStatus(
      "warn",
      `⚠ “${font}” wasn't found on this page. Check the exact name in Settings → Fonts ` +
        "(Windows) or Font Book (macOS), or pick an included font from the list.",
    );
  }
}

function renderUnavailable(tab: browser.tabs.Tab): void {
  byId("unavailable-message", HTMLElement).textContent = /^https?:/.test(tab.url ?? "")
    ? "Font Replacer isn't running on this page yet. Reload the page and try again. " +
      "(Some pages, like Firefox's add-on store, can't be changed.)"
    : "Fonts can't be changed on this page.";
  showSection("unavailable");
}

// Actions

/** Asks the tab's content script for its status; null when none is listening. */
async function tabStatus(tab: browser.tabs.Tab): Promise<SiteStatus | null> {
  try {
    return (await browser.tabs.sendMessage(tab.id!, getStatusRequest)) ?? null;
  } catch {
    return null;
  }
}

async function load(): Promise<void> {
  if (!(await browser.permissions.contains(HOST_ACCESS))) {
    showSection("noAccess");
    return;
  }
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const status = await tabStatus(tab);
  const key = siteKey(status?.hostname);
  if (!status || !key) {
    renderUnavailable(tab);
    return;
  }
  current = { tab, key };
  siteLabel.textContent = displayHost(status.hostname);
  showFont(status.font);
  renderDetection(status);
  showSection("form");
  fontInput.focus();
}

async function resetSite(): Promise<void> {
  if (!current) return;
  await removeSite(current.key);
  showFont(null);
  showStatus("", "Showing the site's own font.");
}

/** Stores `text`, as typed or picked, as this site's font. Blank resets the site. */
async function saveFont(text: string): Promise<void> {
  if (!current) return;
  const font = normalizeFontName(text);
  if (!font) return resetSite();
  await setFont(current.key, font);
  showFont(font);
  const status = await tabStatus(current.tab);
  if (status) renderDetection(status);
  else renderUnavailable(current.tab);
}

async function grantAccess(): Promise<void> {
  // permissions.request must run directly inside the click handler.
  if (await browser.permissions.request(HOST_ACCESS)) await load();
}

for (const { family } of bundledFonts) bundledSelect.add(new Option(family, family));

sections.form.addEventListener("submit", (event) => {
  event.preventDefault();
  void saveFont(fontInput.value);
});
// Picking a bundled font applies it straight away.
bundledSelect.addEventListener("change", () => {
  if (bundledSelect.value) void saveFont(bundledSelect.value);
});
byId("reset", HTMLButtonElement).addEventListener("click", () => void resetSite());
byId("grant", HTMLButtonElement).addEventListener("click", () => void grantAccess());

void load();

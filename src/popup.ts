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
 * restyle the page; the popup then asks for status again to show which fonts
 * weren't found.
 */
import { bundledFonts, findBundledFont } from "./bundled.ts";
import { normalizeFontName } from "./css.ts";
import { type SiteStatus, getStatusRequest } from "./messages.ts";
import { type Fonts, type Role, roles } from "./roles.ts";
import { displayHost, siteKey } from "./site.ts";
import { setFonts } from "./storage.ts";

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
const statusLine = byId("status", HTMLElement);

/** One role's controls. */
interface Field {
  role: Role;
  input: HTMLInputElement;
  bundled: HTMLSelectElement;
  warning: HTMLElement;
}

const fields: Field[] = roles.map((role) => ({
  role,
  input: byId(`${role}-font`, HTMLInputElement),
  bundled: byId(`${role}-bundled`, HTMLSelectElement),
  warning: byId(`${role}-warning`, HTMLElement),
}));

/** The site the popup is showing, once known. */
let current: { tab: browser.tabs.Tab; key: string } | null = null;

// Rendering

function showSection(visible: keyof typeof sections): void {
  for (const [name, element] of Object.entries(sections)) element.hidden = name !== visible;
}

/** Selects the typed font in the field's dropdown when it is listed there. */
function syncBundled({ input, bundled }: Field): void {
  const family = findBundledFont(normalizeFontName(input.value))?.family;
  const listed = [...bundled.options].some((option) => option.value === family);
  bundled.value = family && listed ? family : "";
}

function showFonts(fonts: Fonts, missing: Role[] = []): void {
  for (const field of fields) {
    const font = fonts[field.role];
    field.input.value = font ?? "";
    field.warning.textContent = missing.includes(field.role) ? `“${font}” wasn't found on this page.` : "";
    syncBundled(field);
  }
}

function showStatus(kind: "ok" | "warn" | "", text: string): void {
  statusLine.textContent = text;
  statusLine.className = kind;
}

function renderStatus({ fonts, missing }: SiteStatus): void {
  showFonts(fonts, missing);
  if (missing.length > 0) {
    showStatus(
      "warn",
      "⚠ Not every font was found. Check the exact name in Settings → Fonts (Windows) " +
        "or Font Book (macOS), or pick an included font.",
    );
  } else if (Object.keys(fonts).length > 0) {
    showStatus("ok", "✓ Showing this site in your fonts.");
  } else {
    showStatus("", "Showing the site's own fonts.");
  }
}

/** Called when the user edits `field`: nothing changes on the page until Apply. */
function markEdited(field: Field): void {
  field.warning.textContent = "";
  const hint = "Press Apply to use your changes.";
  // Rewriting the same text would make screen readers repeat it on every key.
  if (statusLine.textContent !== hint) showStatus("", hint);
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
  renderStatus(status);
  showSection("form");
  fields[0]?.input.focus();
}

/** Stores `fonts` for this site and shows the result. */
async function saveFonts(fonts: Fonts): Promise<void> {
  if (!current) return;
  await setFonts(current.key, fonts);
  const status = await tabStatus(current.tab);
  if (status) renderStatus(status);
  else renderUnavailable(current.tab);
}

/** The fonts as typed; blank fields are left out. */
function typedFonts(): Fonts {
  const fonts: Fonts = {};
  for (const { role, input } of fields) {
    const font = normalizeFontName(input.value);
    if (font) fonts[role] = font;
  }
  return fonts;
}

async function grantAccess(): Promise<void> {
  // permissions.request must run directly inside the click handler.
  if (await browser.permissions.request(HOST_ACCESS)) await load();
}

for (const field of fields) {
  const { role, input, bundled } = field;
  input.addEventListener("input", () => {
    syncBundled(field);
    markEdited(field);
  });
  for (const { family, monospaced = false } of bundledFonts) {
    if (monospaced === (role === "code")) bundled.add(new Option(family, family));
  }
  // The empty option clears the field, which means the site's own font.
  bundled.addEventListener("change", () => {
    input.value = bundled.value;
    markEdited(field);
  });
}

sections.form.addEventListener("submit", (event) => {
  event.preventDefault();
  void saveFonts(typedFonts());
});
byId("reset", HTMLButtonElement).addEventListener("click", () => void saveFonts({}));
byId("grant", HTMLButtonElement).addEventListener("click", () => void grantAccess());

void load();

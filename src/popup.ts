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
 *
 * The theme setting is separate from all this: it is always shown, and changes
 * take effect immediately.
 */
import { bundledFonts, findBundledFont } from "./bundled.ts";
import { type GenericFont, findGenericFont, normalizeFontName } from "./css.ts";
import { isFontAvailable } from "./detect.ts";
import { type SiteStatus, getStatusRequest } from "./messages.ts";
import { type Fonts, type Role, roles } from "./roles.ts";
import { displayHost, siteKey } from "./site.ts";
import { getTheme, setFonts, setTheme } from "./storage.ts";
import { type Theme, cachedTheme, showTheme, toTheme } from "./theme.ts";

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
const themeSelect = byId("theme", HTMLSelectElement);

/** One role's controls. */
interface Field {
  role: Role;
  input: HTMLInputElement;
  suggestions: HTMLSelectElement;
  warning: HTMLElement;
}

const fields: Field[] = roles.map((role) => ({
  role,
  input: byId(`${role}-font`, HTMLInputElement),
  suggestions: byId(`${role}-suggestions`, HTMLSelectElement),
  warning: byId(`${role}-warning`, HTMLElement),
}));

/** The browser's default fonts each field suggests. */
const defaultFonts: Record<Role, [GenericFont, string][]> = {
  body: [["sans-serif", "Sans-serif"], ["serif", "Serif"]],
  headings: [["sans-serif", "Sans-serif"], ["serif", "Serif"]],
  code: [["monospace", "Monospace"]],
};

/** The site the popup is showing, once known. */
let current: { tab: browser.tabs.Tab; key: string } | null = null;

// Rendering

function showSection(visible: keyof typeof sections): void {
  for (const [name, element] of Object.entries(sections)) element.hidden = name !== visible;
}

/** Selects the typed font in the field's dropdown when it is listed there. */
function syncSuggestions({ input, suggestions }: Field): void {
  const font = normalizeFontName(input.value);
  const name = findGenericFont(font) ?? findBundledFont(font)?.family;
  const listed = [...suggestions.options].some((option) => option.value === name);
  suggestions.value = name && listed ? name : "";
}

/** Why the page can't show `font`. The popup, unlike the page, sees every installed font. */
async function explainMissing(font: string): Promise<string> {
  return (await isFontAvailable(font))
    ? `“${font}” is installed, but your browser's tracking protection hides it from this site. ` +
        "Your default font is shown instead."
    : `“${font}” isn't installed. Check the spelling, or pick a font from the list.`;
}

function showStatus(kind: "ok" | "", text: string): void {
  statusLine.textContent = text;
  statusLine.className = kind;
}

async function renderStatus({ fonts, missing }: SiteStatus): Promise<void> {
  const warnings = await Promise.all(
    fields.map(({ role }) => (missing.includes(role) ? explainMissing(fonts[role] ?? "") : "")),
  );
  fields.forEach((field, index) => {
    field.input.value = fonts[field.role] ?? "";
    field.warning.textContent = warnings[index] ?? "";
    syncSuggestions(field);
  });
  if (missing.length > 0) showStatus("", "");
  else if (Object.keys(fonts).length > 0) showStatus("ok", "✓ Showing this site in your fonts.");
  else showStatus("", "Showing the site's own fonts.");
}

/** Called when the user edits `field`: nothing changes on the page until Apply. */
function markEdited(field: Field): void {
  syncSuggestions(field);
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

function renderTheme(theme: Theme): void {
  showTheme(theme);
  themeSelect.value = theme;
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
  await renderStatus(status);
  showSection("form");
  fields[0]?.input.focus();
}

/** Stores `fonts` for this site and shows the result. */
async function saveFonts(fonts: Fonts): Promise<void> {
  if (!current) return;
  await setFonts(current.key, fonts);
  const status = await tabStatus(current.tab);
  if (status) await renderStatus(status);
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

function optionGroup(label: string, options: HTMLOptionElement[]): HTMLOptGroupElement {
  const group = document.createElement("optgroup");
  group.label = label;
  group.append(...options);
  return group;
}

for (const field of fields) {
  const { role, input, suggestions } = field;
  const included = bundledFonts.filter(({ monospaced = false }) => monospaced === (role === "code"));
  suggestions.append(
    optionGroup("Browser default", defaultFonts[role].map(([font, label]) => new Option(label, font))),
    optionGroup("Included fonts", included.map(({ family }) => new Option(family, family))),
  );
  input.addEventListener("input", () => markEdited(field));
  // The empty option clears the field, which means the site's own font.
  suggestions.addEventListener("change", () => {
    input.value = suggestions.value;
    markEdited(field);
  });
  byId(`${role}-clear`, HTMLButtonElement).addEventListener("click", () => {
    input.value = "";
    markEdited(field);
    input.focus();
  });
}

sections.form.addEventListener("submit", (event) => {
  event.preventDefault();
  void saveFonts(typedFonts());
});
byId("reset", HTMLButtonElement).addEventListener("click", () => void saveFonts({}));
byId("grant", HTMLButtonElement).addEventListener("click", () => void grantAccess());
themeSelect.addEventListener("change", () => {
  const theme = toTheme(themeSelect.value);
  renderTheme(theme);
  void setTheme(theme);
});

renderTheme(cachedTheme());
void getTheme().then(renderTheme);
void load();

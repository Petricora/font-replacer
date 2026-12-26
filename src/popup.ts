// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Toolbar popup (extension/popup/popup.html).
 *
 * On open:
 *   1. No host permission? Show #no-access with a Grant button.
 *   2. Ask the active tab's content script for its status. No answer? Show
 *      #unavailable (restricted page, or opened before the extension was).
 *   3. Otherwise show #fonts for that site, with one dropdown per role.
 *
 * Choosing a font takes effect immediately, by writing storage. Content scripts
 * see the change and restyle the page; the popup then asks for status again to
 * show which fonts weren't found.
 */
import { bundledFonts, findBundledFont } from "./bundled.ts";
import { type GenericFont, familyList, findGenericFont, normalizeFontName } from "./css.ts";
import { identifyGeneric, isFontAvailable, isInstalled } from "./detect.ts";
import { knownFonts } from "./known-fonts.ts";
import type { SiteStatus, TabMessage } from "./messages.ts";
import { type Fonts, type Role, roleLabels, roles } from "./roles.ts";
import { displayHost, siteKey } from "./site.ts";
import { getTheme, getUsedFonts, setFonts } from "./storage.ts";
import { showTheme } from "./theme.ts";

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
  fonts: byId("fonts", HTMLElement),
};
const siteLabel = byId("site", HTMLElement);
const statusLine = byId("status", HTMLElement);

/** The browser's default fonts each dropdown offers. */
const defaultFonts: Record<Role, GenericFont[]> = {
  body: ["sans-serif", "serif"],
  headings: ["sans-serif", "serif"],
  code: ["monospace"],
};
const genericLabels: Record<GenericFont, string> = {
  "sans-serif": "Sans-serif",
  serif: "Serif",
  monospace: "Monospace",
};

interface Field {
  role: Role;
  select: HTMLSelectElement;
  /** The "Other font…" option, which shows `form` instead of choosing a font. */
  otherOption: HTMLOptionElement;
  form: HTMLFormElement;
  input: HTMLInputElement;
  warning: HTMLElement;
}

interface Current extends SiteStatus {
  tab: browser.tabs.Tab;
  key: string;
  usedFonts: string[];
}

/** The site the popup is showing, once known. */
let current: Current | null = null;

/** The real names of the browser's default fonts, where we can tell. */
function identifyDefaults(): Map<string, string | undefined> {
  const installed = [...knownFonts, ...bundledFonts.map(({ family }) => family)].filter(isInstalled);
  const generics = Object.keys(genericLabels) as GenericFont[];
  return new Map(generics.map((generic) => [generic, identifyGeneric(generic, installed)]));
}
let defaultNames = identifyDefaults();

/** Font names can take a moment to become available (see isInstalled). */
const RECHECK_MS = 1000;

// Rendering

function showSection(visible: keyof typeof sections): void {
  for (const [name, element] of Object.entries(sections)) element.hidden = name !== visible;
}

function siteFontLabel(font: string | undefined): string {
  if (!font) return "Site's own font";
  if (font === "system-ui") return "Site's own: system font";
  return `Site's own: ${defaultNames.get(font) ?? font}`;
}

function defaultFontLabel(generic: GenericFont): string {
  const name = defaultNames.get(generic);
  return name ? `${genericLabels[generic]}: ${name}` : genericLabels[generic];
}

function fontOption(font: string, label = font): HTMLOptionElement {
  const option = new Option(label, font);
  // Previews the font. This can't work for included fonts, which only this
  // document knows: Firefox draws the open list elsewhere.
  if (!findBundledFont(font)) option.style.fontFamily = `${familyList(font)}, system-ui`;
  return option;
}

function optionGroup(label: string, options: HTMLOptionElement[]): HTMLOptGroupElement[] {
  if (options.length === 0) return [];
  const group = document.createElement("optgroup");
  group.label = label;
  group.append(...options);
  return [group];
}

/** The used fonts that aren't in `role`'s other groups, once each, by name. */
function yourFonts(role: Role, { fonts, usedFonts }: Current): string[] {
  const chosen = fonts[role];
  const byName = new Map<string, string>();
  for (const font of usedFonts) {
    if (!findGenericFont(font) && !findBundledFont(font)) byName.set(font.toLowerCase(), font);
  }
  // Last, so that the option has exactly the chosen spelling.
  if (chosen) byName.set(chosen.toLowerCase(), chosen);
  for (const font of [...defaultFonts[role], ...includedFonts(role)]) byName.delete(font.toLowerCase());
  return [...byName.values()].sort((a, b) => a.localeCompare(b));
}

function includedFonts(role: Role): string[] {
  return bundledFonts
    .filter(({ monospaced = false }) => monospaced === (role === "code"))
    .map(({ family }) => family);
}

function renderFields(): void {
  if (!current) return;
  for (const { role, select, otherOption, form } of fields) {
    select.replaceChildren(
      new Option(siteFontLabel(current.siteFonts[role]), ""),
      ...optionGroup("Browser default", defaultFonts[role].map((font) => fontOption(font, defaultFontLabel(font)))),
      ...optionGroup("Included", includedFonts(role).map((font) => fontOption(font))),
      ...optionGroup("Your fonts", yourFonts(role, current).map((font) => fontOption(font))),
      otherOption,
    );
    if (form.hidden) select.value = current.fonts[role] ?? "";
    else otherOption.selected = true;
  }
}

/** Why the page can't show `font`. */
async function explainMissing(font: string): Promise<string> {
  return (await isFontAvailable(font))
    ? `“${font}” is installed, but your browser's tracking protection hides it from this site. ` +
        "Your default font is shown instead."
    : `“${font}” isn't installed. Check the spelling, or choose a font from the list.`;
}

async function renderWarnings({ fonts, missing }: SiteStatus): Promise<void> {
  await Promise.all(
    fields.map(async ({ role, warning }) => {
      const font = fonts[role];
      warning.textContent = font && missing.includes(role) ? await explainMissing(font) : "";
    }),
  );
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
async function askStatus(tab: browser.tabs.Tab): Promise<SiteStatus | null> {
  const message: TabMessage = { type: "get-status" };
  try {
    return (await browser.tabs.sendMessage(tab.id!, message)) ?? null;
  } catch {
    return null;
  }
}

async function recheckDefaults(): Promise<void> {
  await new Promise((done) => setTimeout(done, RECHECK_MS));
  const before = JSON.stringify([...defaultNames]);
  defaultNames = identifyDefaults();
  if (JSON.stringify([...defaultNames]) !== before) renderFields();
}

async function load(): Promise<void> {
  if (!(await browser.permissions.contains(HOST_ACCESS))) {
    showSection("noAccess");
    return;
  }
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const [status, usedFonts] = await Promise.all([askStatus(tab), getUsedFonts(tab.incognito)]);
  const key = siteKey(status?.hostname);
  if (!status || !key) {
    renderUnavailable(tab);
    return;
  }
  current = { ...status, tab, key, usedFonts };
  siteLabel.textContent = displayHost(status.hostname);
  renderFields();
  await renderWarnings(status);
  showSection("fonts");
  fields[0]?.select.focus();
  void recheckDefaults();
}

/** Stores `fonts` for this site, then shows `message` unless a font is missing. */
async function saveFonts(fonts: Fonts, message: string): Promise<void> {
  if (!current) return;
  const { tab, key } = current;
  current.fonts = fonts;
  current.usedFonts.push(...Object.values(fonts));
  renderFields();
  await setFonts(key, fonts, tab.incognito);
  const status = await askStatus(tab);
  if (!status) {
    renderUnavailable(tab);
    return;
  }
  await renderWarnings(status);
  statusLine.textContent = status.missing.length > 0 ? "" : message;
}

function chooseFont({ role, form, input }: Field, font: string | null): void {
  if (!current) return;
  form.hidden = true;
  input.value = "";
  const { [role]: _previous, ...others } = current.fonts;
  void saveFonts(
    font ? { ...others, [role]: font } : others,
    `✓ ${roleLabels[role]} changed`,
  );
}

async function grantAccess(): Promise<void> {
  // permissions.request must run directly inside the click handler.
  if (await browser.permissions.request(HOST_ACCESS)) await load();
}

function createField(role: Role): Field {
  const template = byId("field", HTMLTemplateElement);
  const element = (template.content.cloneNode(true) as DocumentFragment).firstElementChild!;
  const find = <T extends Element>(selector: string) => element.querySelector<T>(selector)!;
  const field: Field = {
    role,
    select: find("select"),
    otherOption: new Option("Other font…"),
    form: find("form"),
    input: find("input"),
    warning: find(".warning"),
  };
  const { select, otherOption, form, input, warning } = field;
  const label = find<HTMLLabelElement>("label");
  label.textContent = roleLabels[role];
  label.htmlFor = select.id = `${role}-font`;
  warning.id = `${role}-warning`;
  select.setAttribute("aria-describedby", warning.id);
  input.setAttribute("aria-label", `Font name for ${roleLabels[role].toLowerCase()}`);

  select.addEventListener("change", () => {
    form.hidden = !otherOption.selected;
    if (form.hidden) chooseFont(field, select.value || null);
    else input.focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const typed = normalizeFontName(input.value);
    if (!typed) return;
    chooseFont(field, findGenericFont(typed) ?? findBundledFont(typed)?.family ?? typed);
    select.focus();
  });
  byId("fields", HTMLElement).append(element);
  return field;
}

const fields = roles.map(createField);

byId("reset", HTMLButtonElement).addEventListener("click", () => {
  for (const { form } of fields) form.hidden = true;
  void saveFonts({}, "✓ Showing the site's own fonts");
});
byId("grant", HTMLButtonElement).addEventListener("click", () => void grantAccess());
byId("settings-button", HTMLButtonElement).addEventListener("click", () => {
  void browser.runtime.openOptionsPage().then(() => window.close());
});

void getTheme().then(showTheme);
void load();

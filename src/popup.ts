// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Toolbar popup (extension/popup/popup.html).
 *
 * On open:
 *   1. No host permission? Show #no-access with a Grant button.
 *   2. Ask the active tab's content script for its status. No answer? Show
 *      #unavailable (for example on pages that Firefox protects).
 *   3. Otherwise show #fonts for that site, with one dropdown per role.
 *
 * Choosing a font takes effect immediately, by writing storage. Content scripts
 * see the change and restyle the page. A typed font is only used once the page has
 * confirmed that it can show it.
 */
import { bundledFonts, findBundledFont } from "./bundled.ts";
import { type GenericFont, familyList, findGenericFont, normalizeFontName } from "./css.ts";
import { identifyGeneric, isFontAvailable, isInstalled } from "./detect.ts";
import { knownFonts } from "./known-fonts.ts";
import type { SiteStatus, TabMessage } from "./messages.ts";
import { type BodyScope, type Fonts, type Role, fontNames, roleLabels, roles } from "./roles.ts";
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
const title = byId("title", HTMLElement);
const fieldList = byId("fields", HTMLElement);
const scopeField = byId("scope-field", HTMLElement);
/** Its values are those of BodyScope, or empty for the default. */
const scopeSelect = byId("body-scope", HTMLSelectElement);
const resetButton = byId("reset", HTMLButtonElement);

/** The browser's default fonts each dropdown offers. */
const defaultFonts: Record<Role, GenericFont[]> = {
  headings: ["sans-serif", "serif"],
  body: ["sans-serif", "serif"],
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
  /** The "Other font…" option, which puts `form` in place of the dropdown. */
  otherOption: HTMLOptionElement;
  form: HTMLFormElement;
  input: HTMLInputElement;
  warning: HTMLElement;
}

interface Current extends SiteStatus {
  tab: browser.tabs.Tab;
  key: string;
  usedFonts: string[];
  /** The used fonts that this page can't show. */
  missingFonts: string[];
}

/** The site the popup is showing, once known. */
let current: Current | null = null;

const isLinux = navigator.userAgent.includes("Linux");

/** The real names of the browser's default fonts, where we can tell. */
function identifyDefaults(): Map<string, string | undefined> {
  const installed = [...knownFonts(isLinux), ...bundledFonts.map(({ family }) => family)].filter(isInstalled);
  const generics = Object.keys(genericLabels) as GenericFont[];
  return new Map(generics.map((generic) => [generic, identifyGeneric(generic, installed)]));
}
let defaultNames = identifyDefaults();

/** A font that comes with the system: with Ubuntu and Fedora, or with Windows and macOS. */
const EXAMPLE_FONT = isLinux ? "Liberation Sans" : "Georgia";

/** Font names can take a moment to become available (see isInstalled). */
const RECHECK_MS = 1000;
const recheckDelay = () => new Promise((done) => setTimeout(done, RECHECK_MS));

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
  const { missingFonts } = current;
  for (const { role, select, otherOption, form } of fields) {
    const options = yourFonts(role, current).map((font) => fontOption(font));
    for (const option of options) option.disabled = missingFonts.includes(option.value);
    select.replaceChildren(
      new Option(siteFontLabel(current.siteFonts[role]), ""),
      ...optionGroup("Browser default", defaultFonts[role].map((font) => fontOption(font, defaultFontLabel(font)))),
      ...optionGroup("Included", includedFonts(role).map((font) => fontOption(font))),
      ...optionGroup("Your fonts", options.filter((option) => !option.disabled)),
      ...optionGroup("Not available on this site", options.filter((option) => option.disabled)),
      otherOption,
    );
    if (form.hidden) select.value = current.fonts[role] ?? "";
    else otherOption.selected = true;
  }
  scopeField.hidden = !current.fonts.body;
  scopeSelect.value = current.fonts.bodyScope ?? "";
  resetButton.hidden = fontNames(current.fonts).length === 0;
}

/** Whether `font`, which the page can't show, is installed but hidden from websites. */
function isBlocked(font: string): Promise<boolean> {
  // The popup itself sees every installed font.
  return isFontAvailable(font);
}

async function savedFontWarning(font: string): Promise<string> {
  const reason = (await isBlocked(font)) ? "Blocked by tracking protection." : "Not installed.";
  return `${reason} Showing your default font.`;
}

async function renderWarnings({ fonts, missing }: SiteStatus): Promise<void> {
  await Promise.all(
    fields.map(async ({ role, form, warning }) => {
      // An open form shows messages about the font being typed.
      if (!form.hidden) return;
      const font = fonts[role];
      const text = font && missing.includes(role) ? await savedFontWarning(font) : "";
      // Screen readers could read out the same text again.
      if (warning.textContent !== text) warning.textContent = text;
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

/** Shows the text field in place of the dropdown, or the other way round. */
function showForm({ select, form, input }: Field, isShown: boolean): void {
  form.hidden = !isShown;
  select.hidden = isShown;
  input.value = "";
}

// Actions

/** Sends `message` to the tab's content script; null when none is listening. */
async function ask(tab: browser.tabs.Tab, message: TabMessage): Promise<any> {
  try {
    return (await browser.tabs.sendMessage(tab.id!, message)) ?? null;
  } catch {
    return null;
  }
}

function askStatus(tab: browser.tabs.Tab): Promise<SiteStatus | null> {
  return ask(tab, { type: "get-status" });
}

async function askMissing(tab: browser.tabs.Tab, fonts: string[]): Promise<string[]> {
  return (await ask(tab, { type: "find-missing", fonts })) ?? [];
}

/** Marks the fields as busy during `work`, so screen readers wait for the result. */
async function whileBusy(work: () => Promise<void>): Promise<void> {
  fieldList.ariaBusy = "true";
  try {
    await work();
  } finally {
    fieldList.ariaBusy = "false";
  }
}

/** Looks again for the fonts that couldn't be found right away. */
async function recheckFonts(): Promise<void> {
  await recheckDelay();
  if (!current) return;
  const { tab, missingFonts } = current;
  const [status, stillMissing] = await Promise.all([askStatus(tab), askMissing(tab, missingFonts)]);
  if (!status) return;
  const names = identifyDefaults();
  const isSame =
    stillMissing.length === missingFonts.length &&
    JSON.stringify([...names]) === JSON.stringify([...defaultNames]);
  if (!isSame) {
    defaultNames = names;
    current.missingFonts = stillMissing;
    renderFields();
  }
  current.missing = status.missing;
  await renderWarnings(status);
}

async function load(): Promise<void> {
  if (!(await browser.permissions.contains(HOST_ACCESS))) {
    showSection("noAccess");
    return;
  }
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const usedFonts = await getUsedFonts(tab.incognito);
  const [status, missingFonts] = await Promise.all([
    askStatus(tab),
    askMissing(tab, [...new Set(usedFonts)]),
  ]);
  const key = siteKey(status?.hostname);
  if (!status || !key) {
    renderUnavailable(tab);
    return;
  }
  current = { ...status, tab, key, usedFonts, missingFonts };
  title.textContent = displayHost(status.hostname);
  renderFields();
  await renderWarnings(status);
  showSection("fonts");
  fields[0]?.select.focus();
  void recheckFonts();
}

/** Stores `fonts` for this site, which changes the page. */
async function saveFonts(fonts: Fonts): Promise<void> {
  if (!current) return;
  const { tab, key } = current;
  current.fonts = fonts;
  current.usedFonts.push(...fontNames(fonts));
  renderFields();
  await setFonts(key, fonts, tab.incognito);
  const status = await askStatus(tab);
  if (!status) {
    renderUnavailable(tab);
    return;
  }
  current.missing = status.missing;
  await renderWarnings(status);
}

async function chooseFont(field: Field, font: string | null): Promise<void> {
  if (!current) return;
  showForm(field, false);
  const { [field.role]: _previous, ...others } = current.fonts;
  if (!font && field.role === "body") delete others.bodyScope;
  await saveFonts(font ? { ...others, [field.role]: font } : others);
}

async function chooseScope(scope: BodyScope | null): Promise<void> {
  if (!current) return;
  const { bodyScope: _previous, ...others } = current.fonts;
  await saveFonts(scope ? { ...others, bodyScope: scope } : others);
}

/** Whether the page can't show `font`, even after a moment. */
async function isMissing(tab: browser.tabs.Tab, font: string): Promise<boolean> {
  if ((await askMissing(tab, [font])).length === 0) return false;
  await recheckDelay();
  return (await askMissing(tab, [font])).length > 0;
}

/** Why the typed `font` can't be used, and what to do instead. */
async function typedFontWarning(tab: browser.tabs.Tab, font: string): Promise<string> {
  if (!(await isBlocked(font))) return "Not installed. Try another font.";
  // Not every system has the example.
  const example = (await askMissing(tab, [EXAMPLE_FONT])).length === 0 ? `, such as ${EXAMPLE_FONT}` : "";
  return (
    `Tracking protection only allows fonts that came with your system${example}. ` +
    `To use “${font}”, make it a default font in your browser's settings, then choose it here under “Browser default”.`
  );
}

/** Uses the font typed in `field`, or says why the page can't show it. */
async function submitTyped(field: Field): Promise<void> {
  const { role, select, form, input, warning } = field;
  const text = input.value;
  const typed = normalizeFontName(text);
  if (!current || !typed) return;
  warning.textContent = "";
  let font: string | undefined = findGenericFont(typed) ?? findBundledFont(typed)?.family;
  if (!font && (await isMissing(current.tab, typed))) {
    // Tracking protection never blocks the browser's default fonts themselves.
    font = defaultFonts[role].find((generic) => identifyGeneric(generic, [typed]));
    if (!font) {
      const message = await typedFontWarning(current.tab, typed);
      if (!form.hidden && input.value === text) warning.textContent = message;
      return;
    }
  }
  // The user may have typed or chosen something else in the meantime.
  if (form.hidden || input.value !== text) return;
  await chooseFont(field, font ?? typed);
  select.focus();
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
  input.setAttribute("aria-describedby", warning.id);
  input.setAttribute("aria-label", `Font name for ${roleLabels[role].toLowerCase()}`);

  select.addEventListener("change", () => {
    if (!otherOption.selected) {
      void whileBusy(() => chooseFont(field, select.value || null));
      return;
    }
    showForm(field, true);
    warning.textContent = "";
    input.focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void whileBusy(() => submitTyped(field));
  });
  find<HTMLButtonElement>(".cancel").addEventListener("click", () => {
    if (!current) return;
    showForm(field, false);
    renderFields();
    select.focus();
    void renderWarnings(current);
  });
  fieldList.append(element);
  if (role === "body") fieldList.append(scopeField);
  return field;
}

const fields = roles.map(createField);

scopeSelect.addEventListener("change", () => {
  void whileBusy(() => chooseScope((scopeSelect.value || null) as BodyScope | null));
});
resetButton.addEventListener("click", () => {
  for (const field of fields) showForm(field, false);
  fields[0]?.select.focus(); // The button is about to disappear.
  void whileBusy(() => saveFonts({}));
});
byId("grant", HTMLButtonElement).addEventListener("click", () => void grantAccess());
byId("settings-button", HTMLButtonElement).addEventListener("click", () => {
  void browser.runtime.openOptionsPage().then(() => window.close());
});

void getTheme().then(showTheme);
void load();

// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * Toolbar popup (extension/popup/popup.html).
 *
 * On open:
 *   1. No host permission? Show #no-access with a Grant button.
 *   2. Ask the active tab's content script for its status. No answer? Show
 *      #unavailable (restricted page, or opened before the extension was).
 *   3. Otherwise show #fonts for that site, with one picker per role.
 *
 * Choosing a font takes effect immediately, by writing storage. Content scripts
 * see the change and restyle the page; the popup then asks for status again to
 * show which fonts weren't found.
 *
 * The theme setting is separate from all this: it is always shown, and changes
 * take effect immediately.
 */
import { bundledFonts, findBundledFont } from "./bundled.ts";
import { type GenericFont, findGenericFont, fontFamilyValue } from "./css.ts";
import { identifyGeneric, isFontAvailable, isInstalled } from "./detect.ts";
import { knownFonts } from "./known-fonts.ts";
import type { PageFonts, Request, SiteStatus } from "./messages.ts";
import { type Choice, type ChoiceGroup, type Picker, createPicker } from "./picker.ts";
import { type Fonts, type Role, roles } from "./roles.ts";
import { displayHost, siteKey } from "./site.ts";
import { getTheme, setFonts, setTheme } from "./storage.ts";
import { type Theme, cachedTheme, showTheme, toTheme } from "./theme.ts";
import { ensureRegistered } from "./webfonts.ts";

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
const themeSelect = byId("theme", HTMLSelectElement);

const roleLabels: Record<Role, string> = { body: "Body text", headings: "Headings", code: "Code" };

/** The browser's default fonts each picker offers. */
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

/** The site the popup is showing, once known. */
let current: { tab: browser.tabs.Tab; key: string; fonts: Fonts; page: PageFonts } | null = null;

/**
 * What the popup knows about this device. The popup, unlike the page, sees all
 * installed fonts, whatever the browser's tracking protection.
 */
function inspectDevice() {
  const installed = knownFonts.filter(({ family }) => isInstalled(family));
  const names = [...installed, ...bundledFonts].map(({ family }) => family).filter(isInstalled);
  return {
    installed,
    /** The real names of the browser's default fonts, where we can tell. */
    genericNames: new Map<string, string | undefined>(
      Object.values(defaultFonts).flat().map((generic) => [generic, identifyGeneric(generic, names)]),
    ),
  };
}
let device = inspectDevice();

/** Font names can take a moment to become available (see isInstalled). */
const RECHECK_MS = 1000;

// Rendering

function showSection(visible: keyof typeof sections): void {
  for (const [name, element] of Object.entries(sections)) element.hidden = name !== visible;
}

function showStatus(kind: "ok" | "", text: string): void {
  statusLine.textContent = text;
  statusLine.className = kind;
}

function siteFontLabel(font: string | undefined): string {
  if (!font) return "Site's own font";
  if (font === "system-ui") return "Site's own: system font";
  return `Site's own: ${device.genericNames.get(font) ?? font}`;
}

/** `font` as the picker's button shows it. */
function currentLabel(font: string): string {
  const generic = findGenericFont(font);
  return generic ? `${device.genericNames.get(generic) ?? genericLabels[generic]} (default)` : font;
}

function choiceGroups(role: Role, chosen: string | null, page: PageFonts): ChoiceGroup[] {
  const wantsMonospaced = role === "code";
  const groups: ChoiceGroup[] = [
    { label: null, choices: [{ font: null, label: siteFontLabel(page.siteFonts[role]) }] },
    {
      label: "Browser default",
      choices: defaultFonts[role].map((generic) => {
        const name = device.genericNames.get(generic);
        return { font: generic, label: name ? `${genericLabels[generic]}: ${name}` : genericLabels[generic] };
      }),
    },
    {
      label: "Included",
      choices: bundledFonts
        .filter(({ monospaced = false }) => monospaced === wantsMonospaced)
        .map(({ family }) => ({ font: family, label: family })),
    },
    {
      label: "On this device",
      choices: device.installed
        .filter(({ monospaced }) => monospaced === wantsMonospaced)
        .map(({ family }) => ({
          font: family,
          label: family,
          ...(page.blocked.includes(family) && { note: "Blocked on this site" }),
        })),
    },
  ];
  // A font the user typed isn't in any list; show it so that it can be selected.
  if (chosen && !groups.some(({ choices }) => choices.some(({ font }) => font === chosen))) {
    groups[0]?.choices.push({ font: chosen, label: chosen });
  }
  return groups;
}

function customChoice(font: string): Choice {
  const found = findGenericFont(font) || findBundledFont(font) || isInstalled(font);
  return { font, label: `Use “${font}”`, ...(!found && { note: "Not installed" }) };
}

function renderPickers(): void {
  if (!current) return;
  const { fonts, page } = current;
  for (const role of roles) {
    const chosen = fonts[role] ?? null;
    pickers[role].update({
      current: chosen ? currentLabel(chosen) : siteFontLabel(page.siteFonts[role]),
      selected: chosen,
      groups: choiceGroups(role, chosen, page),
    });
  }
}

/** Why the page can't show `font`. */
async function explainMissing(font: string): Promise<string> {
  return (await isFontAvailable(font))
    ? `“${font}” is installed, but your browser's tracking protection hides it from this site. ` +
        "Your default font is shown instead."
    : `“${font}” isn't installed. Check the spelling, or pick a font from the list.`;
}

async function renderWarnings({ fonts, missing }: SiteStatus): Promise<void> {
  await Promise.all(
    roles.map(async (role) => {
      const font = fonts[role];
      pickers[role].warn(font && missing.includes(role) ? await explainMissing(font) : "");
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

function renderTheme(theme: Theme): void {
  showTheme(theme);
  themeSelect.value = theme;
}

// Actions

/** Asks the tab's content script; null when none is listening. */
async function askTab<Response>(tab: browser.tabs.Tab, request: Request): Promise<Response | null> {
  try {
    return (await browser.tabs.sendMessage(tab.id!, request)) ?? null;
  } catch {
    return null;
  }
}

function askPageFonts(tab: browser.tabs.Tab): Promise<PageFonts | null> {
  const candidates = device.installed.map(({ family }) => family);
  return askTab<PageFonts>(tab, { type: "get-page-fonts", candidates });
}

async function recheckFonts(): Promise<void> {
  await new Promise((done) => setTimeout(done, RECHECK_MS));
  if (!current) return;
  device = inspectDevice();
  current.page = (await askPageFonts(current.tab)) ?? current.page;
  renderPickers();
}

async function load(): Promise<void> {
  if (!(await browser.permissions.contains(HOST_ACCESS))) {
    showSection("noAccess");
    return;
  }
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const [status, page] = await Promise.all([
    askTab<SiteStatus>(tab, { type: "get-status" }),
    askPageFonts(tab),
  ]);
  const key = siteKey(status?.hostname);
  if (!status || !page || !key) {
    renderUnavailable(tab);
    return;
  }
  current = { tab, key, fonts: status.fonts, page };
  siteLabel.textContent = displayHost(status.hostname);
  renderPickers();
  await renderWarnings(status);
  showSection("fonts");
  pickers.body.focus();
  void recheckFonts();
}

/** Stores `fonts` for this site, then shows `message` unless a font is missing. */
async function saveFonts(fonts: Fonts, message: string): Promise<void> {
  if (!current) return;
  const { tab, key } = current;
  current.fonts = fonts;
  renderPickers();
  await setFonts(key, fonts);
  const status = await askTab<SiteStatus>(tab, { type: "get-status" });
  if (!status) {
    renderUnavailable(tab);
    return;
  }
  await renderWarnings(status);
  if (status.missing.length > 0) showStatus("", "");
  else showStatus("ok", message);
}

function chooseFont(role: Role, font: string | null): void {
  if (!current) return;
  const { [role]: _previous, ...others } = current.fonts;
  void saveFonts(
    font ? { ...others, [role]: font } : others,
    `✓ ${roleLabels[role]}: ${font ? currentLabel(font) : "site's own font"}`,
  );
}

async function grantAccess(): Promise<void> {
  // permissions.request must run directly inside the click handler.
  if (await browser.permissions.request(HOST_ACCESS)) await load();
}

/** Loads the included fonts a picker lists, so that it can preview them. */
function loadPreviews(role: Role): void {
  for (const font of bundledFonts) {
    if ((font.monospaced ?? false) === (role === "code")) void ensureRegistered(font);
  }
}

function pickerFor(role: Role): Picker {
  return createPicker({
    id: role,
    label: roleLabels[role],
    preview: (font) => fontFamilyValue(font, role),
    customChoice,
    onOpen() {
      for (const other of roles) if (other !== role) pickers[other].close();
      loadPreviews(role);
    },
    onChoose: (font) => chooseFont(role, font),
  });
}

const pickers: Record<Role, Picker> = {
  body: pickerFor("body"),
  headings: pickerFor("headings"),
  code: pickerFor("code"),
};
byId("pickers", HTMLElement).append(...roles.map((role) => pickers[role].element));

byId("reset", HTMLButtonElement).addEventListener(
  "click",
  () => void saveFonts({}, "✓ Showing the site's own fonts"),
);
byId("grant", HTMLButtonElement).addEventListener("click", () => void grantAccess());
themeSelect.addEventListener("change", () => {
  const theme = toTheme(themeSelect.value);
  renderTheme(theme);
  void setTheme(theme);
});

renderTheme(cachedTheme());
void getTheme().then(renderTheme);
void load();

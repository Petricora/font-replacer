// SPDX-License-Identifier: GPL-3.0-or-later
/** Settings page (extension/settings/settings.html): the theme and the saved sites. */
import { findGenericFont } from "./css.ts";
import { type BodyScope, type Fonts, roleLabels, roles } from "./roles.ts";
import { type Site, getSites, getTheme, onSitesChange, removeSites, setTheme } from "./storage.ts";
import { type Theme, cachedTheme, showTheme, toTheme } from "./theme.ts";

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`settings.html has no matching #${id}`);
  return element;
}

const themeSelect = byId("theme", HTMLSelectElement);
const siteList = byId("sites", HTMLUListElement);
const removeAll = byId("remove-all", HTMLButtonElement);
const statusLine = byId("status", HTMLElement);

function renderTheme(theme: Theme): void {
  showTheme(theme);
  themeSelect.value = theme;
}

const scopeLabels: Record<BodyScope, string> = {
  "text-boxes": "with text boxes",
  page: "whole page",
};

/** For example "Body text (whole page): Fira Sans, Code: browser default (monospace)". */
function describe(fonts: Fonts): string {
  return roles
    .flatMap((role) => {
      const font = fonts[role];
      if (!font) return [];
      const scope = role === "body" && fonts.bodyScope ? ` (${scopeLabels[fonts.bodyScope]})` : "";
      return `${roleLabels[role]}${scope}: ${findGenericFont(font) ? `browser default (${font})` : font}`;
    })
    .join(", ");
}

function siteItem({ key, host, fonts }: Site): HTMLLIElement {
  const item = document.createElement("li");
  item.dataset.key = key;
  const text = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = host;
  const summary = document.createElement("span");
  summary.textContent = describe(fonts);
  text.append(name, summary);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove";
  remove.setAttribute("aria-label", `Remove ${host}`);
  remove.addEventListener("click", async () => {
    const index = [...siteList.children].indexOf(item);
    await removeSites([key]);
    await renderSites();
    // The button is gone; move on to the site that took its place.
    const next = siteList.children[Math.min(index, siteList.children.length - 1)];
    (next?.querySelector("button") ?? byId("sites-heading", HTMLElement)).focus();
    statusLine.textContent = `✓ Removed ${host}`;
  });
  item.append(text, remove);
  return item;
}

/** The sites as last rendered, to leave the list alone when nothing changed. */
let renderedSites = "";

async function renderSites(): Promise<void> {
  const sites = await getSites();
  const state = JSON.stringify(sites);
  if (state === renderedSites) return;
  renderedSites = state;
  const focusedKey = document.activeElement?.closest<HTMLElement>("#sites li")?.dataset.key;
  const items = sites.map(siteItem);
  siteList.replaceChildren(...items);
  items.find((item) => item.dataset.key === focusedKey)?.querySelector("button")?.focus();
  byId("no-sites", HTMLElement).hidden = sites.length > 0;
  removeAll.hidden = sites.length < 2;
}

removeAll.addEventListener("click", async () => {
  const sites = await getSites();
  if (!confirm(`Remove all ${sites.length} sites? They will show their own fonts again.`)) return;
  await removeSites(sites.map(({ key }) => key));
  await renderSites();
  byId("sites-heading", HTMLElement).focus();
  statusLine.textContent = "✓ Removed all sites";
});
themeSelect.addEventListener("change", () => {
  const theme = toTheme(themeSelect.value);
  renderTheme(theme);
  void setTheme(theme);
});
// The popup may change a site while this page is open.
onSitesChange(() => void renderSites());

const cached = cachedTheme();
renderTheme(cached);
void getTheme().then((theme) => {
  // Unless the user has already chosen another one.
  if (themeSelect.value === cached) renderTheme(theme);
});
void renderSites();

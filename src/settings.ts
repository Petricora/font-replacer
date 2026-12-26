// SPDX-License-Identifier: GPL-3.0-or-later
/** Settings page (extension/settings/settings.html): the theme and the saved sites. */
import { findGenericFont } from "./css.ts";
import { type Fonts, roleLabels, roles } from "./roles.ts";
import { type Site, getSites, getTheme, removeSites, setTheme } from "./storage.ts";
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

/** For example "Body text: Fira Sans, Code: browser default (monospace)". */
function describe(fonts: Fonts): string {
  return roles
    .flatMap((role) => {
      const font = fonts[role];
      if (!font) return [];
      return `${roleLabels[role]}: ${findGenericFont(font) ? `browser default (${font})` : font}`;
    })
    .join(", ");
}

function siteItem({ key, host, fonts }: Site): HTMLLIElement {
  const item = document.createElement("li");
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

async function renderSites(): Promise<Site[]> {
  const sites = await getSites();
  siteList.replaceChildren(...sites.map(siteItem));
  byId("no-sites", HTMLElement).hidden = sites.length > 0;
  removeAll.hidden = sites.length < 2;
  return sites;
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
// The popup may change a site while this page is in view.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void renderSites();
});
window.addEventListener("focus", () => void renderSites());

renderTheme(cachedTheme());
void getTheme().then(renderTheme);
void renderSites();

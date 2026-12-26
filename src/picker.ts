// SPDX-License-Identifier: GPL-3.0-or-later
/**
 * One row of the popup: a label and a button showing the current font. The
 * button opens a searchable list below it, inside the row, because a floating
 * list would be cut off at the popup's edge.
 *
 * Follows the ARIA combobox pattern: focus stays in the search field and
 * aria-activedescendant points at the highlighted option. Only a click or Enter
 * chooses a font; typing and arrow keys never do.
 */
import { normalizeFontName } from "./css.ts";

export interface Choice {
  /** The font to store, or null for the site's own font. */
  font: string | null;
  label: string;
  /** Short remark, such as why the font won't work. */
  note?: string;
}

export interface ChoiceGroup {
  /** Null for choices that need no heading. */
  label: string | null;
  choices: Choice[];
}

export interface PickerState {
  /** Text on the button. */
  current: string;
  selected: string | null;
  groups: ChoiceGroup[];
}

export interface PickerOptions {
  /** Prefix for element ids. */
  id: string;
  label: string;
  /** CSS font-family that previews `font`. */
  preview(font: string): string;
  /** The choice offered for a typed name that isn't in the list. */
  customChoice(font: string): Choice;
  onOpen(): void;
  onChoose(font: string | null): void;
}

export interface Picker {
  element: HTMLElement;
  update(state: PickerState): void;
  warn(text: string): void;
  close(): void;
  focus(): void;
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  attributes: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

export function createPicker(options: PickerOptions): Picker {
  const { id, label } = options;
  let state: PickerState = { current: "", selected: null, groups: [] };
  /** The options on screen, in order, with what each one chooses. */
  let shown: { element: HTMLElement; choice: Choice }[] = [];
  let active = -1;

  const element = make("div", "picker");
  const labelElement = make("span", "picker-label", { id: `${id}-label` });
  labelElement.textContent = label;
  const button = make("button", "picker-button", {
    type: "button",
    id: `${id}-button`,
    "aria-labelledby": `${id}-label ${id}-button`,
    "aria-expanded": "false",
    "aria-controls": `${id}-panel`,
  });
  const panel = make("div", "picker-panel", { id: `${id}-panel` });
  panel.hidden = true;
  const search = make("input", "", {
    id: `${id}-search`,
    type: "text",
    role: "combobox",
    "aria-label": `Font for ${label.toLowerCase()}`,
    "aria-expanded": "true",
    "aria-controls": `${id}-list`,
    "aria-autocomplete": "list",
    placeholder: "Search or type a font name",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    enterkeyhint: "done",
  });
  const list = make("div", "picker-list", {
    id: `${id}-list`,
    role: "listbox",
    "aria-label": `Fonts for ${label.toLowerCase()}`,
  });
  const warning = make("p", "warning", { id: `${id}-warning`, role: "status" });
  panel.append(search, list);
  element.append(labelElement, button, warning, panel);

  function setActive(index: number): void {
    shown[active]?.element.classList.remove("active");
    active = index;
    const option = shown[active]?.element;
    if (option) {
      option.classList.add("active");
      option.scrollIntoView({ block: "nearest" });
      search.setAttribute("aria-activedescendant", option.id);
    } else {
      search.removeAttribute("aria-activedescendant");
    }
  }

  function choose(choice: Choice): void {
    close();
    button.focus();
    options.onChoose(choice.font);
  }

  function addOption(parent: HTMLElement, choice: Choice): void {
    const selected = choice.font === state.selected;
    const option = make("div", "option", {
      id: `${id}-option-${shown.length}`,
      role: "option",
      "aria-selected": String(selected),
    });
    const name = make("span", "option-name");
    name.textContent = choice.label;
    if (choice.font) name.style.fontFamily = options.preview(choice.font);
    option.append(name);
    if (choice.note) {
      const note = make("span", "option-note");
      note.textContent = choice.note;
      option.append(" ", note);
    }
    // Keeps focus in the search field.
    option.addEventListener("mousedown", (event) => event.preventDefault());
    option.addEventListener("click", () => choose(choice));
    parent.append(option);
    shown.push({ element: option, choice });
  }

  /** Lists the choices that match the search text, and highlights the best one. */
  function renderList(): void {
    const typed = normalizeFontName(search.value);
    const query = typed?.toLowerCase() ?? "";
    const isExact = ({ font }: Choice) => font?.toLowerCase() === query;
    list.replaceChildren();
    shown = [];
    active = -1;
    for (const group of state.groups) {
      const matches = group.choices.filter(
        (choice) => isExact(choice) || choice.label.toLowerCase().includes(query),
      );
      if (matches.length === 0) continue;
      let parent: HTMLElement = list;
      if (group.label) {
        parent = make("div", "", { role: "group", "aria-label": group.label });
        const heading = make("div", "group-label", { "aria-hidden": "true" });
        heading.textContent = group.label;
        parent.append(heading);
        list.append(parent);
      }
      for (const choice of matches) addOption(parent, choice);
    }
    const exact = shown.findIndex(({ choice }) => isExact(choice));
    if (typed && exact < 0) addOption(list, options.customChoice(typed));
    const selected = shown.findIndex(({ choice }) => choice.font === state.selected);
    setActive(typed ? Math.max(exact, 0) : selected);
  }

  function open(): void {
    options.onOpen();
    search.value = "";
    panel.hidden = false;
    button.setAttribute("aria-expanded", "true");
    renderList();
    // On touch screens, focusing would open the keyboard on top of the list.
    if (!matchMedia("(pointer: coarse)").matches) search.focus();
  }

  function close(): void {
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }

  button.addEventListener("click", () => (panel.hidden ? open() : close()));
  search.addEventListener("input", renderList);
  panel.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && shown.length > 0) {
      const from = active < 0 && step < 0 ? 0 : active;
      setActive((from + step + shown.length) % shown.length);
    } else if (event.key === "Enter") {
      const option = shown[active];
      if (option) choose(option.choice);
    } else if (event.key === "Escape") {
      // On desktop, Firefox closes the whole toolbar popup before we get here.
      close();
      button.focus();
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  });

  return {
    element,
    update(next) {
      state = next;
      button.textContent = state.current;
      button.title = state.current; // Long names are cut off.
      if (panel.hidden) return;
      const highlighted = shown[active]?.choice.font;
      const scrollTop = list.scrollTop;
      renderList();
      const index = shown.findIndex(({ choice }) => choice.font === highlighted);
      if (index >= 0) setActive(index);
      list.scrollTop = scrollTop;
    },
    warn(text) {
      warning.textContent = text;
    },
    close,
    focus: () => button.focus(),
  };
}

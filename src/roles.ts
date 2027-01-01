// SPDX-License-Identifier: GPL-3.0-or-later
/** The kinds of text that can each have their own font. */

/** In the order the popup and the settings page list them. */
export const roles = ["headings", "body", "code"] as const;

export type Role = (typeof roles)[number];

/**
 * How much more than paragraphs, lists and the like gets the body font: also text
 * boxes, or the whole page (which includes text boxes).
 */
export type BodyScope = "text-boxes" | "page";

/**
 * The font chosen for each role. A missing role keeps the site's own font.
 * `bodyScope` isn't a font: use fontNames to list the fonts.
 */
export type Fonts = Partial<Record<Role, string>> & { bodyScope?: BodyScope };

/** The fonts chosen in `fonts`, without the other settings. */
export function fontNames(fonts: Fonts): string[] {
  return roles.flatMap((role) => fonts[role] ?? []);
}

export const roleLabels: Record<Role, string> = {
  headings: "Headings",
  body: "Body text",
  code: "Code",
};

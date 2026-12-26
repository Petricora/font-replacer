// SPDX-License-Identifier: GPL-3.0-or-later
/** The kinds of text that can each have their own font. */

/** In the order the popup and the settings page list them. */
export const roles = ["headings", "body", "code"] as const;

export type Role = (typeof roles)[number];

/** The font chosen for each role. A missing role keeps the site's own font. */
export type Fonts = Partial<Record<Role, string>>;

export const roleLabels: Record<Role, string> = {
  headings: "Headings",
  body: "Body text",
  code: "Code",
};

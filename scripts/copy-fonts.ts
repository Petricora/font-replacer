// SPDX-License-Identifier: GPL-3.0-or-later
// Copies the font files listed in src/bundled.ts, and each font's license, from
// the pinned @fontsource/* devDependencies into extension/fonts/ (gitignored).
// Runs automatically before every build and test.
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { bundledFonts, fontFiles } from "../src/bundled.ts";

const OUT = "extension/fonts";

rmSync(OUT, { recursive: true, force: true });
for (const font of bundledFonts) {
  const source = join("node_modules", "@fontsource", font.id);
  mkdirSync(join(OUT, font.id), { recursive: true });
  copyFileSync(join(source, "LICENSE"), join(OUT, font.id, "LICENSE"));
  for (const { path } of fontFiles(font)) {
    copyFileSync(join(source, "files", basename(path)), join("extension", path));
  }
}
console.log(`Copied ${bundledFonts.length} font families to ${OUT}/`);

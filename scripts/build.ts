// SPDX-License-Identifier: GPL-3.0-or-later
// Bundles the extension's scripts into extension/js/, and adds the license,
// which has to come with every copy of the extension. With --watch,
// rebuilds on every change. Output isn't minified, so add-on reviewers can read it.
import { copyFileSync, rmSync } from "node:fs";
import * as esbuild from "esbuild";

const options: esbuild.BuildOptions = {
  entryPoints: ["content", "background", "popup", "settings", "early-theme"].map((name) => `src/${name}.ts`),
  outdir: "extension/js",
  bundle: true,
  format: "iife",
  target: "firefox142", // strict_min_version in manifest.json
  charset: "utf8",
  logLevel: "info",
};

copyFileSync("LICENSE", "extension/LICENSE");
rmSync("extension/js", { recursive: true, force: true });
if (process.argv.includes("--watch")) {
  await (await esbuild.context(options)).watch();
} else {
  await esbuild.build(options);
}

// SPDX-License-Identifier: GPL-3.0-or-later
// Bundles the content script and the popup's scripts into extension/js/. With --watch,
// rebuilds on every change. Output isn't minified, so add-on reviewers can read it.
import { rmSync } from "node:fs";
import * as esbuild from "esbuild";

const options: esbuild.BuildOptions = {
  entryPoints: ["src/content.ts", "src/popup.ts", "src/early-theme.ts"],
  outdir: "extension/js",
  bundle: true,
  format: "iife",
  target: "firefox140", // strict_min_version in manifest.json
  charset: "utf8",
  logLevel: "info",
};

rmSync("extension/js", { recursive: true, force: true });
if (process.argv.includes("--watch")) {
  await (await esbuild.context(options)).watch();
} else {
  await esbuild.build(options);
}

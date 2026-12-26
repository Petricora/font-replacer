// SPDX-License-Identifier: GPL-3.0-or-later
// Bundles the extension's scripts into extension/js/. With --watch,
// rebuilds on every change. Output isn't minified, so add-on reviewers can read it.
import { rmSync } from "node:fs";
import * as esbuild from "esbuild";

const options: esbuild.BuildOptions = {
  entryPoints: ["content", "background", "popup", "settings", "early-theme"].map((name) => `src/${name}.ts`),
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

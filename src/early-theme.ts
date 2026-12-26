// SPDX-License-Identifier: GPL-3.0-or-later
/** Runs in each page's <head>, so that the first paint already has the right theme. */
import { cachedTheme, showTheme } from "./theme.ts";

showTheme(cachedTheme());

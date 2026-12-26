// SPDX-License-Identifier: GPL-3.0-or-later
import assert from "node:assert/strict";
import { test } from "node:test";
import { displayHost, siteKey } from "../src/site.ts";

test("displayHost normalizes hostnames", () => {
  assert.equal(displayHost("www.Medium.com"), "medium.com");
  assert.equal(displayHost("example.substack.com"), "example.substack.com");
  assert.equal(displayHost("example.com."), "example.com");
  assert.equal(displayHost("wwwexample.com"), "wwwexample.com");
  assert.equal(displayHost(""), null);
  assert.equal(displayHost(null), null);
});

test("siteKey is the same for every spelling of a host", () => {
  assert.equal(siteKey("www.medium.com"), "site:medium.com");
  assert.equal(siteKey("WWW.MEDIUM.COM"), siteKey("medium.com"));
  assert.equal(siteKey(""), null);
});

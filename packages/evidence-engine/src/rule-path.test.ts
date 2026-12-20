import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { portableRulePath } from "./rule-path.js";

test("rule paths use forward slashes on Windows", () => {
  assert.equal(portableRulePath("C:\\amo\\rules", "C:\\amo\\rules\\azure\\compute.json", path.win32), "azure/compute.json");
  assert.equal(portableRulePath("C:\\amo\\rules", "C:\\amo\\rules\\organization\\overlay.json", path.win32), "organization/overlay.json");
});

test("rule paths are unchanged on POSIX", () => {
  assert.equal(portableRulePath("/amo/rules", "/amo/rules/azure/compute.json", path.posix), "azure/compute.json");
  assert.equal(portableRulePath("/amo/rules", "/amo/rules/azure/compute.json"), "azure/compute.json");
});

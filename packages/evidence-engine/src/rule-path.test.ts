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

test("loadRulesFromContents keys in-memory rule files with forward slashes too", async () => {
  const { loadRulesFromContents } = await import("./index.js");
  const loaded = loadRulesFromContents([{ path: "azure\\broken.json", content: "not json" }]);
  assert.equal(loaded.issues[0]?.file, "azure/broken.json");
});

test("compareSnapshots reads a snapshot saved on Windows with backslash paths as unchanged", async () => {
  const { compareSnapshots, loadRules, defaultRulesDir } = await import("./index.js");
  const current = loadRules(defaultRulesDir()).snapshot;
  const legacy = { ...current, files: current.files.map((f) => ({ ...f, path: f.path.replace(/\//g, "\\") })) };
  assert.ok(legacy.files.some((f) => f.path.includes("\\")), "the fixture should hold backslash paths");
  const diff = compareSnapshots(legacy, current);
  assert.equal(diff.changed, false);
  assert.deepEqual(diff.modifiedFiles, []);
});

test("compareSnapshots reads two legacy Windows snapshots of the same rules as unchanged", async () => {
  const { compareSnapshots, loadRules, defaultRulesDir } = await import("./index.js");
  const current = loadRules(defaultRulesDir()).snapshot;
  const legacy = { ...current, files: current.files.map((f) => ({ ...f, path: f.path.replace(/\//g, "\\") })) };
  assert.deepEqual(compareSnapshots(legacy, legacy).modifiedFiles, []);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENTS } from "@amo/agents";

/**
 * Two pages of the documentation site are generated from this repository (the Agents page and the Rules coverage page). Since
 * 2026-12-20 the site holds the pages and this repository keeps no docs/ folder, so the scripts print the page, or write it
 * to the file named after --out. These tests run both forms in a temporary folder and check the page, so a generator that
 * breaks, or starts writing into docs/ again, fails here.
 */
const run = (script, ...args) => execFileSync(process.execPath, [script, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

test("the agents page lists every agent, on stdout and through --out", () => {
  const dir = mkdtempSync(join(tmpdir(), "amo-agents-"));
  try {
    const printed = run("scripts/generate-agent-docs.mjs");
    assert.match(printed, /^# Agents\n/);
    assert.match(printed, new RegExp(`^${AGENTS.length} agents\\.`, "m"));
    for (const a of AGENTS) assert.ok(printed.includes(`(\`${a.id}\`)`), a.id);
    const file = join(dir, "agents.md");
    run("scripts/generate-agent-docs.mjs", "--out", file);
    assert.equal(readFileSync(file, "utf8"), printed, "the file and the printed page are the same");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the rules coverage page names the current snapshot, on stdout and through --out", () => {
  const dir = mkdtempSync(join(tmpdir(), "amo-coverage-"));
  try {
    const snapshot = JSON.parse(readFileSync("rules/snapshots/current.json", "utf8")).snapshotVersion;
    const printed = run("scripts/generate-rules-coverage.mjs");
    assert.match(printed, /^# Rules coverage\n/);
    assert.ok(printed.includes(`from snapshot ${snapshot} (`), `the page names snapshot ${snapshot}`);
    assert.match(printed, /\| `Microsoft\.Compute\/virtualMachines` \|/);
    const file = join(dir, "rules-coverage.md");
    run("scripts/generate-rules-coverage.mjs", "--out", file);
    assert.equal(readFileSync(file, "utf8"), printed);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--out without a file name is refused", () => {
  for (const script of ["scripts/generate-agent-docs.mjs", "scripts/generate-rules-coverage.mjs"]) {
    assert.throws(() => run(script, "--out"), (e) => e.status === 2 && /--out needs a file name/.test(String(e.stderr)), script);
  }
});

test("neither generator names a docs/ path to write to", () => {
  for (const script of ["scripts/generate-agent-docs.mjs", "scripts/generate-rules-coverage.mjs"]) {
    assert.doesNotMatch(readFileSync(script, "utf8"), /writeFileSync\("docs\//, script);
  }
});

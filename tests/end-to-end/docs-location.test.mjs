import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { DOCS_SITE, problems, repositoryFiles } from "../../scripts/check-docs-location.mjs";

/**
 * The owner decided on 2026-12-20 that this repository keeps no documentation in docs/ and no wiki: the long-form pages are on
 * the HCW documentation site. scripts/check-docs-location.mjs holds the tree to that; these tests run it on the real tree and
 * on made-up lists, so a change that weakens the check fails here.
 */
test("the repository has no documentation under docs/ and no wiki/ folder", () => {
  assert.deepEqual(problems(repositoryFiles()), []);
  assert.equal(existsSync("docs"), false, "docs/ is gone; data a test reads would be allowed, but none exists today");
});

test("the check refuses prose under docs/ and any wiki/ file, and leaves everything else alone", () => {
  const bad = ["docs/README.md", "docs/adr/ADR-0036-x.md", "docs/guide.MD", "docs/notes.txt", "docs/a.rst", "docs/b.adoc", "docs/README", "docs\\win\\page.md", "./docs/x.markdown", "wiki/Home.md"];
  const found = problems(bad);
  assert.equal(found.length, bad.length, found.join("\n"));
  for (const line of found) assert.ok(line.includes(DOCS_SITE), "each message names where documentation goes instead");
  const fine = ["README.md", "CHANGELOG.md", "REQUIREMENTS.md", ".github/pull_request_template.md", "rules/reports/learn-diff.md", "samples/README.md", "docs/roles/role.json", "docs/data.yml", "packages/docs/src/index.ts", "mydocs/x.md"];
  assert.deepEqual(problems(fine), []);
});

test("the command-line form passes on this tree", () => {
  const out = execFileSync(process.execPath, ["scripts/check-docs-location.mjs"], { encoding: "utf8" });
  assert.match(out, /no documentation under docs\//);
});

test("the site URL the messages give is the MigrateOrchestrator section", () => {
  assert.equal(DOCS_SITE, "https://docs.hybridcloudworks.com/apps/migrate-orchestrator/");
});

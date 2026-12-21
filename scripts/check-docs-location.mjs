#!/usr/bin/env node
/**
 * Documentation location gate (owner decision 2026-12-20: "the wiki does not exist anymore and /docs should not [be]
 * documentation").
 *
 * The long-form documentation of this repository (architecture, agents, rules, deployment, release runbooks and the decision
 * records shared with the AddOn) lives on the HCW documentation site, https://docs.hybridcloudworks.com/apps/migrate-orchestrator/,
 * written in the docs/apps/migrate-orchestrator/ folder of the website repository saulpatinojr/HCW-HybridCloudWorks. So:
 *  - no prose file (Markdown, reStructuredText, AsciiDoc or plain text) may sit under docs/; a data file a test or script
 *    reads (JSON, YAML, CSV) may, but none does today;
 *  - there is no wiki/ folder (the GitHub wiki is retired).
 * Markdown elsewhere (the root files, .github/, generated reports and samples) is not this check's business.
 *
 *   node scripts/check-docs-location.mjs     # checks the files git knows about; exits 1 and names each offender
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const DOCS_SITE = "https://docs.hybridcloudworks.com/apps/migrate-orchestrator/";
const PROSE = /\.(md|markdown|mdx|rst|adoc|asciidoc|txt)$/i;

/** The problems in a list of repository-relative paths (forward slashes); empty when the tree is fine. */
export function problems(paths) {
  const out = [];
  for (const raw of paths) {
    const p = raw.replaceAll("\\", "/").replace(/^\.\//, "");
    const name = p.split("/").pop();
    if (/^docs\//i.test(p) && (PROSE.test(p) || /^readme$/i.test(name))) {
      out.push(`${p}: documentation does not live in docs/ here; write it on the documentation site (${DOCS_SITE}), in the website repository's docs/apps/migrate-orchestrator/ folder`);
    } else if (/^wiki\//i.test(p)) {
      out.push(`${p}: the wiki is retired; write it on the documentation site (${DOCS_SITE})`);
    }
  }
  return out;
}

/** Tracked files plus new files git does not ignore, so a page added but not yet committed is caught too. */
export function repositoryFiles(cwd = process.cwd()) {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd, encoding: "utf8" }).split("\n").filter(Boolean);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const found = problems(repositoryFiles());
  for (const p of found) console.error(`ERROR: ${p}`);
  if (found.length) process.exit(1);
  console.log("docs location: no documentation under docs/ and no wiki/ folder");
}

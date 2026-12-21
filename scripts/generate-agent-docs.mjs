#!/usr/bin/env node
/**
 * Render the Agents page from the agent definitions so the documentation cannot drift from the code.
 *
 * The page is published on the HCW documentation site (https://docs.hybridcloudworks.com/apps/migrate-orchestrator/agents/),
 * written in docs/apps/migrate-orchestrator/agents.md of the website repository saulpatinojr/HCW-HybridCloudWorks. This
 * repository keeps no docs/ folder (owner decision 2026-12-20), so the script prints the page, or writes it to the file
 * named after --out:
 *   node scripts/generate-agent-docs.mjs                       # print to stdout
 *   node scripts/generate-agent-docs.mjs --out agents.md       # write a file (for example into the website clone)
 */
import { writeFileSync } from "node:fs";
import { AGENTS } from "@amo/agents";

function renderAgentsPage(agents = AGENTS) {
  const out = ["# Agents", "", "Generated from `packages/agents/src/definitions.ts` by `scripts/generate-agent-docs.mjs` in the App repository. Do not edit by hand: change the definitions and run the script again.", "", `${agents.length} agents. Agents marked *enterprise only* are defined but do not run in the lab edition.`, ""];
  for (const a of agents) {
    out.push(`## ${a.name} (\`${a.id}\`)${a.lab ? "" : " (enterprise only)"}`, "", a.purpose, "", "| | |", "|---|---|",
      `| Inputs | ${a.inputs.join("; ")} |`, `| Outputs | ${a.outputs.join("; ")} |`, `| Allowed tools | ${a.allowedTools.join("; ")} |`, `| Prohibited | ${a.prohibitedActions.join("; ")} |`,
      `| State | ${a.state} |`, `| Handoff | ${a.handoffCondition} |`, `| Retry | ${a.retryPolicy} |`, `| On failure | ${a.failureBehavior} |`, `| Human approval boundary | ${a.humanApprovalBoundary} |`,
      `| Audit events | ${a.auditEvents.join(", ")} |`, `| Deterministic fallback | ${a.deterministicFallback} |`, "");
  }
  out.push("## Execution order (orchestrator)", "", "csv-discovery *or* discovery → intake → evidence → dependencies → landing-zone → classification → waves → report (iac, tooling, data, dr, validation, security run inside the bundle build) → safety. The approval gate is consulted only by execution surfaces, which the lab edition does not have.", "");
  return out.join("\n");
}

const outAt = process.argv.indexOf("--out");
if (outAt !== -1 && !process.argv[outAt + 1]) {
  console.error("--out needs a file name");
  process.exit(2);
}
const page = renderAgentsPage();
if (outAt === -1) process.stdout.write(page);
else {
  writeFileSync(process.argv[outAt + 1], page);
  console.error(`${process.argv[outAt + 1]} written (${AGENTS.length} agents)`);
}

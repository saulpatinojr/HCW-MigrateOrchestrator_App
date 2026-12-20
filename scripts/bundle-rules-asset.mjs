#!/usr/bin/env node
/** Write rules/{azure,organization}/*.json into one JSON map {relativePath: content} for the SEA asset; keys use forward slashes on every OS. */
import { readFileSync, writeFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { listRuleFiles, defaultRulesDir } from "@amo/evidence-engine";
const dir = defaultRulesDir();
const map = Object.fromEntries(listRuleFiles(dir).map((f) => [relative(dir, f).split(sep).join("/"), readFileSync(f, "utf8")]));
writeFileSync(process.argv[2] ?? "rules.json", JSON.stringify(map));
console.log(`${Object.keys(map).length} rule files bundled`);

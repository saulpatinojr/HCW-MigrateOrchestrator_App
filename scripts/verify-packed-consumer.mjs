#!/usr/bin/env node
/**
 * Clean-consumer gate (WORKING-PLAN.md Phase 2): `npm pack` both assembled packages, install them into an empty project
 * from the tarballs, run an assessment through the installed core, import the UI package, and type-check a consumer
 * against the installed declarations. Fails if any `@amo/` reference leaks into the installed packages.
 * Needs network access for react/react-dom/@radix-ui (registry). Run after `npm run build`.
 *
 * `--tarballs DIR [--version X.Y.Z]` checks tarballs that already exist instead of packing dist-packages: the post-release
 * job of release-cli.yml passes the two files it downloaded from the public GitHub Release, so what consumers fetch is what
 * is tested (ADR-0034). The React peers and their types are installed at the exact versions in package-lock.json, not a range. With `--version` the installed packages must report exactly that version.
 * Each installed package's LICENSE must equal the root LICENSE byte for byte, so this always runs from a checkout (it also
 * reads the sample CSV and the TypeScript compiler from it).
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { CONSUMER_PEERS, CONSUMER_TYPES, lockedSpecs } from "./lib/locked-versions.mjs";
import { assertLicenceCopy } from "./lib/licence-copy.mjs";

const ROOT = join(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const OUT = join(ROOT, "dist-packages");
const argValue = (flag) => { const i = process.argv.indexOf(flag); if (i === -1) return null; if (i + 1 >= process.argv.length) throw new Error(`${flag} needs a value`); return process.argv[i + 1]; };
const TARBALLS = argValue("--tarballs");
const EXPECT_VERSION = argValue("--version");
if (!TARBALLS && !existsSync(join(OUT, "migration-core/package.json"))) throw new Error("dist-packages missing — run npm run build");
const releasedTarball = (name) => {
  const dir = resolve(TARBALLS);
  const found = readdirSync(dir).filter((f) => f.startsWith(`hybridcloudworks-migration-${name}-`) && f.endsWith(".tgz") && (!EXPECT_VERSION || f === `hybridcloudworks-migration-${name}-${EXPECT_VERSION}.tgz`));
  if (found.length !== 1) throw new Error(`expected exactly one hybridcloudworks-migration-${name} tarball${EXPECT_VERSION ? ` for ${EXPECT_VERSION}` : ""} in ${dir}, found ${found.length}`);
  return join(dir, found[0]);
};
const tmp = mkdtempSync(join(tmpdir(), "amo-consumer-"));
const run = (cmd, args, cwd) => { const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" }); if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.status})`); };
const out = (cmd, args, cwd) => { const r = spawnSync(cmd, args, { cwd, encoding: "utf8", shell: process.platform === "win32" }); if (r.status !== 0) throw new Error(r.stderr || r.stdout); return r.stdout.trim(); };

try {
  const coreTgz = TARBALLS ? releasedTarball("core") : join(tmp, out("npm", ["pack", "--pack-destination", tmp, "--silent"], join(OUT, "migration-core")).split(/\r?\n/).pop());
  const uiTgz = TARBALLS ? releasedTarball("ui") : join(tmp, out("npm", ["pack", "--pack-destination", tmp, "--silent"], join(OUT, "migration-ui")).split(/\r?\n/).pop());
  const proj = join(tmp, "consumer"); cpSync(join(ROOT, "samples/resources-csv/sample-resources.csv"), join(proj, "sample.csv"));
  writeFileSync(join(proj, "package.json"), JSON.stringify({ name: "amo-consumer", private: true, type: "module" }));
  run("npm", ["install", "--no-audit", "--no-fund", "--silent", coreTgz, uiTgz, ...lockedSpecs([...CONSUMER_PEERS, ...CONSUMER_TYPES])], proj);

  // 1. nothing internal leaked
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  const leaks = walk(join(proj, "node_modules/@hybridcloudworks")).filter((f) => /\.(js|ts|json)$/.test(f) && readFileSync(f, "utf8").includes("@amo/"));
  if (leaks.length) throw new Error("internal @amo/ references leaked: " + leaks.join(", "));
  const corePkg = JSON.parse(readFileSync(join(proj, "node_modules/@hybridcloudworks/migration-core/package.json"), "utf8"));
  const uiPkg = JSON.parse(readFileSync(join(proj, "node_modules/@hybridcloudworks/migration-ui/package.json"), "utf8"));
  if (EXPECT_VERSION) for (const pkg of [corePkg, uiPkg]) if (pkg.version !== EXPECT_VERSION) throw new Error(`${pkg.name} installed as ${pkg.version}, expected ${EXPECT_VERSION}`);
  for (const bad of ["./azure-auth", "./azure-arm", "./azure-execution"]) if (bad in corePkg.exports) throw new Error(`published core must not export ${bad}`);
  // each installed package carries the root LICENSE byte for byte (every caller runs this from a checkout of the same commit)
  for (const name of ["migration-core", "migration-ui"]) {
    assertLicenceCopy(join(proj, "node_modules/@hybridcloudworks", name, "LICENSE"), join(ROOT, "LICENSE"), `@hybridcloudworks/${name}`);
  }

  // 2. runtime: assess the sample through the installed package, rules found inside node_modules without configuration
  writeFileSync(join(proj, "consumer.mjs"), `
import { readFileSync } from "node:fs";
import { Orchestrator } from "@hybridcloudworks/migration-core/agents";
import { defaultRulesDir } from "@hybridcloudworks/migration-core/evidence-engine";
import { API_LIMITS, isAddOnHealth } from "@hybridcloudworks/migration-core/contracts";
import * as ui from "@hybridcloudworks/migration-ui";
const rulesDir = defaultRulesDir();
if (!rulesDir.replace(/\\\\/g, "/").includes("node_modules/@hybridcloudworks/migration-core/rules")) throw new Error("rules not resolved from the package: " + rulesDir);
const o = new Orchestrator({ edition: "lab", now: () => new Date("2026-10-04T00:00:00Z") });
const { assessment, bundle } = await o.assessCsv(readFileSync("sample.csv", "utf8"), { destinationRegion: "westus3", sameTenant: true, sameSubscription: true, downtimeTolerance: "hours" });
if (!assessment || Object.keys(bundle.files).length < 10) throw new Error("assessment produced no bundle");
if (assessment.edition !== "lab" || !bundle.files["LAB-NOT-FOR-PRODUCTION.md"]) throw new Error("lab edition not labelled");
if (new Orchestrator({ edition: "demo" }).edition !== "lab") throw new Error("the deprecated edition name demo is not normalised to lab");
if (typeof ui.MigrationExplorer !== "function") throw new Error("MigrationExplorer missing from the UI package");
if (typeof ui.EnterpriseCta !== "function") throw new Error("EnterpriseCta missing from the UI package");
if (!Array.isArray(ui.AZURE_REGIONS) || ui.regionId("Central US") !== "centralus") throw new Error("region list missing from the UI package");
if (ui.csvColumnValues('NAME,LOCATION\\n"a, b","East US"\\n', ["location"])[0] !== "East US") throw new Error("csvColumnValues broken");
if (isAddOnHealth({}) !== false) throw new Error("isAddOnHealth broken");
if (!API_LIMITS.maxUploadBytes) throw new Error("contracts subpath broken");
console.log("consumer ok:", assessment.decisions?.length ?? Object.keys(bundle.files).length, "decisions/files; rules from", rulesDir);
`);
  run("node", ["consumer.mjs"], proj);

  // 3. types: a strict consumer compiles against the installed declarations
  writeFileSync(join(proj, "consumer.ts"), `
import type { ResourceDecisionRecord, MigrationIntent } from "@hybridcloudworks/migration-core/domain";
import type { CreateAssessmentRequest, AddOnHealth, AddOnPaneMessage, AddOnPaneState } from "@hybridcloudworks/migration-core/contracts";
import { ADDON_HEALTH_FIELDS, ADDON_PANE_STATES, isAddOnHealth } from "@hybridcloudworks/migration-core/contracts";
import { Orchestrator, AGENTS } from "@hybridcloudworks/migration-core/agents";
import { demoPrincipal, labPrincipal, gate } from "@hybridcloudworks/migration-core/authorization";
import { MigrationExplorer, EnterpriseCta, LabApiClient, QuestionnaireForm, AZURE_REGIONS, regionId, csvColumnValues, OTHER_REGION, type MigrationExplorerProps, type EnterpriseCtaProps, type QuestionnaireFormProps, type AzureRegion, type Stage, type MigrationAddOnHealth } from "@hybridcloudworks/migration-ui";
const intent: Partial<MigrationIntent> = { destinationRegion: "westus3" };
const req: CreateAssessmentRequest = { csv: "a,b", intent };
const o: Orchestrator = new Orchestrator({ edition: "lab" });
// The old edition name compiles for one release (deprecated), so a consumer written against it still builds.
const legacy: Orchestrator = new Orchestrator({ edition: "demo" });
const labAgents: string[] = AGENTS.filter((a) => a.lab && a.demo).map((a) => a.id);
const refusals: boolean[] = [gate(labPrincipal("lab"), "production-deploy", "any").allowed, gate(demoPrincipal("demo"), "production-deploy", "any").allowed];
const pick = (d: ResourceDecisionRecord) => d.disposition;
const stage: Stage = "upload";
const paneState: AddOnPaneState = ADDON_PANE_STATES[0];
const message: AddOnPaneMessage = { type: "hcw-addon", id: "migration", state: paneState };
const props: MigrationExplorerProps = { apiBaseUrl: "", partners: false, cta: true, contactPath: "/contact", onStageChange: (s: Stage) => void s, onNavigate: (p: string) => void p, sampleButton: true };
const ctaProps: EnterpriseCtaProps = { contactUrl: "https://hybridcloudworks.com/contact", contactPath: "/contact" };
const fields: readonly string[] = ADDON_HEALTH_FIELDS;
const check = (x: unknown): x is AddOnHealth => isAddOnHealth(x);
const health = (): Promise<MigrationAddOnHealth> => new LabApiClient({ baseUrl: "" }).health();
const qProps: QuestionnaireFormProps = { onSubmit: (i: Partial<MigrationIntent>) => void i, sourceLocations: csvColumnValues("NAME,LOCATION\\n", ["location"]) };
const first: AzureRegion | undefined = AZURE_REGIONS[0];
const rid: string | null = regionId(first?.name);
const other: string = OTHER_REGION;
export { qProps, rid, other, QuestionnaireForm, req, o, legacy, labAgents, refusals, pick, stage, message, props, ctaProps, fields, check, health, MigrationExplorer, EnterpriseCta };
`);
  writeFileSync(join(proj, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "ES2022", module: "Node16", moduleResolution: "Node16", strict: true, jsx: "react-jsx", noEmit: true, skipLibCheck: true, types: [] }, files: ["consumer.ts"] }));
  run("node", [join(ROOT, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.json"], proj);
  console.log("packed-consumer verification passed");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

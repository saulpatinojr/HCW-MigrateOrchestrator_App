import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The part of the two published packages that the lab edition relies on may not change unnoticed.
 *
 * The lab edition, HCW-MigrateOrchestrator_AddOn, installs both packages from a public release and imports the names in
 * USED below. A release cannot be taken back, so a renamed function, a removed field or a changed parameter must show up
 * here, before the release, and not in the lab edition's own tests afterwards. This test takes the type declarations of
 * those names, and of every type they mention, from the assembled packages (dist-packages, made by `npm run build`) and
 * compares them with the committed copy, tests/packaging/public-surface.txt. The rule ids have their own committed copy,
 * rules/snapshots/current.json.
 *
 * When it fails and the change is intended, write the copy again, review its diff, and commit it with the change:
 *
 *     npm run surface:update
 *
 * When the lab edition starts to import another name, add that name to USED here.
 */
const SNAPSHOT = "tests/packaging/public-surface.txt";
const UPDATE = "npm run surface:update";
const CORE = "dist-packages/migration-core/dist";
const UI = "dist-packages/migration-ui/dist";

// Subpath of migration-core (and migration-ui) -> the names the lab edition imports from it.
const USED = {
  agents: ["AGENTS", "IngestionError", "Orchestrator"],
  "artifact-generator": ["Bundle", "createZip"],
  authorization: ["gate", "labPrincipal"],
  contracts: ["API_LIMITS", "CreateAssessmentResponse", "parseCreateAssessmentRequest"],
  domain: ["Assessment"],
  "evidence-engine": ["defaultRulesDir", "loadRules"],
  observability: ["Logger", "createLogger", "noopLogger"],
  "workspace-provider": ["InMemoryWorkspaceProvider", "WorkspaceProvider", "workspaceProviderFromEnv"],
  "migration-ui": ["MigrationExplorer"],
};

const folderOf = (subpath) => (subpath === "migration-ui" ? UI : join(CORE, subpath));
const filesOf = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? filesOf(join(dir, e.name)) : [join(dir, e.name)]))
    .filter((f) => f.endsWith(".d.ts"))
    .sort();

// The declarations of one folder, by name. The compiler starts every top-level statement at the left edge and ends it
// with a line that starts there too or closes on the same line, so no parser is needed. Comments are left out.
function declarations(dir) {
  const found = new Map();
  for (const file of filesOf(dir)) {
    const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const lines = text.split("\n").map((l) => l.trimEnd()).filter(Boolean);
    let name = null;
    for (const line of lines) {
      const start = line.match(/^(?:export )?(?:declare )?(?:abstract )?(?:function|const|class|interface|type|enum) (\w+)/);
      if (start) {
        name = start[1];
        found.set(name, [...(found.get(name) ?? []), line]);
      } else if (/^[\s}\])]/.test(line)) {
        if (name) found.get(name).push(line);
      } else {
        name = null; // an import or an export list
      }
    }
  }
  return found;
}

function surface() {
  const known = Object.fromEntries([...readdirSync(CORE), "migration-ui"].sort().map((p) => [p, declarations(folderOf(p))]));
  const found = new Map();
  const waiting = Object.entries(USED).flatMap(([subpath, names]) => names.map((n) => [subpath, n]));
  while (waiting.length > 0) {
    const [subpath, name] = waiting.shift();
    const key = `${subpath}: ${name}`;
    const lines = known[subpath].get(name);
    if (!lines || found.has(key)) continue; // gone: the comparison reports it as removed
    found.set(key, lines.join("\n"));
    // Every type the declaration mentions: the package's own first, then the one other package that declares it.
    for (const word of new Set(lines.join("\n").match(/\b[A-Z]\w+\b/g) ?? [])) {
      const owner = known[subpath].has(word) ? subpath : Object.keys(known).find((p) => known[p].has(word));
      if (owner) waiting.push([owner, word]);
    }
  }
  return found;
}

const write = (found) => [...found.keys()].sort().map((k) => `## ${k}\n${found.get(k)}\n`).join("\n");
const read = (text) =>
  new Map(text.replace(/\r\n/g, "\n").split(/^## /m).slice(1).map((part) => {
    const [key, ...lines] = part.trimEnd().split("\n");
    return [key, lines.join("\n")];
  }));

function differences(before, now) {
  const out = [];
  for (const key of [...new Set([...before.keys(), ...now.keys()])].sort()) {
    if (!now.has(key)) out.push(`  removed: ${key}`);
    else if (!before.has(key)) out.push(`  added:   ${key}`);
    else if (before.get(key) !== now.get(key)) {
      const [a, b] = [before.get(key).split("\n"), now.get(key).split("\n")];
      out.push(`  changed: ${key}`, ...a.filter((l) => !b.includes(l)).map((l) => `    was ${l.trim()}`), ...b.filter((l) => !a.includes(l)).map((l) => `    now ${l.trim()}`));
    }
  }
  return out;
}

if (process.argv.includes("--update")) {
  writeFileSync(SNAPSHOT, write(surface()));
  console.log(`wrote ${SNAPSHOT}; review its diff before you commit it`);
} else {
  test("the surface the lab edition relies on is the committed one", () => {
    assert.ok(existsSync(CORE), "dist-packages is missing: run npm run build first");
    const changed = differences(read(readFileSync(SNAPSHOT, "utf8")), surface());
    assert.equal(changed.length, 0, [
      "The packages' public surface changed, and the lab edition (HCW-MigrateOrchestrator_AddOn) relies on it:",
      ...changed,
      "",
      "Something removed or changed can break the lab edition as soon as the next release is public.",
      "If that is not intended, change the packages back. If it is, run this from the top of the repository,",
      `review the diff of ${SNAPSHOT}, and commit it with your change:`,
      "",
      `    ${UPDATE}`,
    ].join("\n"));
  });

  test("every name the lab edition imports is in the committed copy", () => {
    const committed = read(readFileSync(SNAPSHOT, "utf8"));
    for (const [subpath, names] of Object.entries(USED)) for (const n of names) assert.ok(committed.has(`${subpath}: ${n}`), `${n} (${subpath}) is in USED but not in ${SNAPSHOT}: run ${UPDATE}, or take it out of USED if it was removed on purpose`);
  });

  test("a removed name, a changed line and a new name are each named", () => {
    const before = read("## a: f\nexport declare function f(x: string): void;\n\n## a: g\ntype g = 1;\n");
    const now = read("## a: f\nexport declare function f(x: number): void;\n\n## a: h\ntype h = 1;\n");
    assert.deepEqual(differences(before, now), [
      "  changed: a: f",
      "    was export declare function f(x: string): void;",
      "    now export declare function f(x: number): void;",
      "  removed: a: g",
      "  added:   a: h",
    ]);
    assert.deepEqual(differences(before, before), []);
  });
}

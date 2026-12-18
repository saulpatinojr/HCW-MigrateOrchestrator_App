import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

// Three findings in the Debian 13 base image (node:26-trixie-slim) have no Debian fix, so the Trivy gate, which fails on
// fixed findings only, never stops on them. Each is out of reach only while the image lacks one thing: the `sqlite3`
// program and package (CVE-2026-119586, libsqlite3-0), `dpkg-source` and the `dpkg-dev` package (CVE-2026-91094, dpkg)
// and a yi_US, CP1255 or CP1258 locale (CVE-2026-146838, glibc). scripts/ci/check_unfixed_base_findings.sh checks all
// three inside a built image in one `docker run`; the same script, byte for byte, is in HCW-NetworkEyes_App and
// HCW-MigrateOrchestrator_App/_AddOn. These tests pin both halves:
//   1. the script, run with bash against a stand-in `docker` that plays an image with or without each of those things,
//      fails exactly when one of them is there, and also when a check cannot run, docker fails, the run is cut short
//      or an answer is missing (so a check that did not run never reads as "absent"); mutants prove each case bites;
//   2. ci.yml's appliance-image job and publish-images.yml's rehearse and build-scan-publish jobs each run the script on
//      the image they just built, unconditionally, after the build and before the scan; on a local tag with
//      CHECK_PULL_NEVER=1, and on the pushed digest without it and after a fresh Docker Hub login.

const SCRIPT = "scripts/ci/check_unfixed_base_findings.sh";
const ALL_CVES = ["CVE-2026-119586", "CVE-2026-91094", "CVE-2026-146838"];
const GREP = spawnSync("bash", ["-c", "command -v grep"], { encoding: "utf8" }).stdout.trim();
const needsBash = { skip: GREP ? false : "bash and grep are required" };

// --- 1. the script, against a stand-in image ---

// A stand-in for `docker run [options] --entrypoint sh IMAGE -c PROBE`. IMAGE picks a folder under FAKE_IMAGES: its bin
// folder is the whole PATH the probe sees, its env file holds the image's ENV lines, a drop file lists output lines to
// swallow (a run cut short) and an exit file overrides docker's exit code (a container killed after it printed, 137).
// A name with no folder fails like an image that is not there. Each call's options are logged.
const FAKE_DOCKER = `#!/usr/bin/env bash
all="$*"
printf '%s -c\\n' "\${all%% -c *}" >> "$FAKE_DOCKER_LOG"
[ "\${1:-}" = run ] || { echo "fake docker: unexpected command: $*" >&2; exit 99; }
shift
while [ "$#" -gt 0 ]; do
  case "$1" in
    --rm) shift ;;
    --network|--cap-drop|--security-opt|--pull) shift 2 ;;
    --entrypoint) [ "\${2:-}" = sh ] || { echo "fake docker: entrypoint is not sh" >&2; exit 99; }; shift 2 ;;
    -*) echo "fake docker: unknown option $1" >&2; exit 99 ;;
    *) break ;;
  esac
done
image=$1
[ "\${2:-}" = -c ] || { echo "fake docker: expected -c" >&2; exit 99; }
dir=$FAKE_IMAGES/$image
[ -d "$dir" ] || { echo "Unable to find image '$image'" >&2; exit 125; }
out=$(env -i PATH="$dir/bin" $(cat "$dir/env" 2>/dev/null) /bin/sh -c "$3")
status=$?
if [ -f "$dir/drop" ]; then out=$(printf '%s\\n' "$out" | grep -vxF -f "$dir/drop"); fi
printf '%s\\n' "$out"
if [ -f "$dir/exit" ]; then exit "$(cat "$dir/exit")"; fi
exit "$status"
`;

const NOT_INSTALLED = 'echo "dpkg-query: no packages found matching $3" >&2; exit 1';
const CLEAN = { locale: "printf 'C\\nC.utf8\\nPOSIX\\n'", "dpkg-query": NOT_INSTALLED };
const installed = (pkg, status = "installed") => `if [ "$3" = ${pkg} ]; then printf ${status}; exit 0; fi; ${NOT_INSTALLED}`;

function makeImage(root, name, { programs = CLEAN, env = "", grep = true, drop = "", exitCode } = {}) {
  const bin = join(root, name, "bin");
  mkdirSync(bin, { recursive: true });
  if (grep) symlinkSync(GREP, join(bin, "grep"));
  for (const [program, body] of Object.entries(programs)) {
    writeFileSync(join(bin, program), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, program), 0o755);
  }
  writeFileSync(join(root, name, "env"), env);
  if (drop) writeFileSync(join(root, name, "drop"), `${drop}\n`);
  if (exitCode !== undefined) writeFileSync(join(root, name, "exit"), String(exitCode));
}

/** A folder with a stand-in docker and a clean image; run(...) runs the script against it. */
function harness() {
  const dir = mkdtempSync(join(tmpdir(), "unfixed-base-findings-"));
  const tools = join(dir, "tools");
  const images = join(dir, "images");
  mkdirSync(tools);
  mkdirSync(images);
  writeFileSync(join(tools, "docker"), FAKE_DOCKER);
  chmodSync(join(tools, "docker"), 0o755);
  makeImage(images, "clean");
  const log = join(dir, "docker.log");
  return {
    dir,
    images,
    log,
    calls: () => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : []),
    resetLog: () => existsSync(log) && unlinkSync(log),
    run(names, { script = SCRIPT, env = {} } = {}) {
      const r = spawnSync("bash", [script, ...names], {
        encoding: "utf8",
        env: { PATH: `${tools}:/usr/bin:/bin`, FAKE_IMAGES: images, FAKE_DOCKER_LOG: log, ...env },
      });
      return { status: r.status, stdout: r.stdout, out: `${r.stdout}${r.stderr}` };
    },
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

function withHarness(fn) {
  const h = harness();
  try {
    return fn(h);
  } finally {
    h.cleanup();
  }
}

// Each case: how the fake image differs from a clean one, and the CVEs the ::error:: lines name.
const CASES = {
  "sqlite3 program": [{ programs: { ...CLEAN, sqlite3: "exit 0" } }, ["CVE-2026-119586"]],
  "sqlite3 package": [{ programs: { ...CLEAN, "dpkg-query": installed("sqlite3") } }, ["CVE-2026-119586"]],
  "dpkg-source program": [{ programs: { ...CLEAN, "dpkg-source": "exit 0" } }, ["CVE-2026-91094"]],
  "dpkg-dev package": [{ programs: { ...CLEAN, "dpkg-query": installed("dpkg-dev") } }, ["CVE-2026-91094"]],
  "dpkg-dev unpacked only": [{ programs: { ...CLEAN, "dpkg-query": installed("dpkg-dev", "unpacked") } }, ["CVE-2026-91094"]],
  "yi_US in locale -a": [{ programs: { ...CLEAN, locale: "printf 'C\\nyi_US.cp1255\\n'" } }, ["CVE-2026-146838"]],
  "CP1258 in locale -a": [{ programs: { ...CLEAN, locale: "printf 'C\\nvi_VN.CP1258\\n'" } }, ["CVE-2026-146838"]],
  "LANG names yi_US": [{ env: "LANG=yi_US.UTF-8" }, ["CVE-2026-146838"]],
  "LC_ALL names CP1258": [{ env: "LC_ALL=vi_VN.cp1258" }, ["CVE-2026-146838"]],
  "LC_CTYPE names CP1255": [{ env: "LC_CTYPE=he_IL.cp1255" }, ["CVE-2026-146838"]],
  "locale -a fails": [{ programs: { ...CLEAN, locale: "exit 1" } }, ["CVE-2026-146838"]],
  "no locale program": [{ programs: { "dpkg-query": NOT_INSTALLED } }, ["CVE-2026-146838"]],
  "no grep": [{ grep: false }, ["CVE-2026-146838"]],
  "no dpkg-query": [{ programs: { locale: CLEAN.locale } }, ["CVE-2026-119586", "CVE-2026-91094"]],
  "dpkg-query fails": [{ programs: { ...CLEAN, "dpkg-query": "exit 2" } }, ["CVE-2026-119586", "CVE-2026-91094"]],
  "one answer missing": [{ drop: "sqlite3-package absent" }, ["CVE-2026-119586"]],
  "no PROBES-DONE": [{ drop: "PROBES-DONE" }, ALL_CVES],
  "killed after it printed": [{ exitCode: 137 }, ALL_CVES],
};

test("an image with none of the three passes, and so does a package left only as config files", needsBash, () =>
  withHarness((h) => {
    makeImage(h.images, "removed", { programs: { ...CLEAN, "dpkg-query": installed("dpkg-dev", "config-files") } });
    const r = h.run(["clean", "removed"]);
    assert.equal(r.status, 0, r.out);
    assert.doesNotMatch(r.stdout, /::error::/);
    assert.match(r.stdout, /^clean: no sqlite3 program or package, no dpkg-source or dpkg-dev, no yi_US\/CP1255\/CP1258 locale$/m);
  }));

for (const [name, [setup, cves]] of Object.entries(CASES)) {
  test(`fails, naming the image and the CVE: ${name}`, needsBash, () =>
    withHarness((h) => {
      makeImage(h.images, "bad", setup);
      const r = h.run(["clean", "bad"]);
      assert.equal(r.status, 1, r.out);
      const errors = r.stdout.split("\n").filter((l) => l.startsWith("::error::"));
      assert.ok(errors.length > 0, r.out);
      for (const line of errors) {
        assert.match(line, / bad/, line);
        const named = ALL_CVES.filter((c) => line.includes(c));
        assert.ok(named.length > 0 && named.every((c) => cves.includes(c)), line);
      }
      assert.deepEqual(ALL_CVES.filter((c) => r.stdout.includes(c)), ALL_CVES.filter((c) => cves.includes(c)), r.out);
    }));
}

test("each image is started once, hardened, and with --pull never only when CHECK_PULL_NEVER=1", needsBash, () =>
  withHarness((h) => {
    h.run(["clean", "clean"]);
    const calls = h.calls();
    assert.equal(calls.length, 2, calls.join("\n"));
    for (const call of calls) {
      assert.ok(call.startsWith("run --rm --network none --cap-drop ALL --security-opt no-new-privileges "), call);
      assert.ok(call.endsWith(" --entrypoint sh clean -c"), call);
      assert.doesNotMatch(call, /--pull/);
    }
    h.resetLog();
    h.run(["clean"], { env: { CHECK_PULL_NEVER: "1" } });
    const [call] = h.calls();
    assert.ok(call.endsWith(" --pull never --entrypoint sh clean -c"), call);
  }));

test("a missing image fails; no image is exit 2; an argument that is empty or starts with - is refused before docker runs", needsBash, () =>
  withHarness((h) => {
    const missing = h.run(["missing"]);
    assert.equal(missing.status, 1, missing.out);
    assert.match(missing.stdout, /::error::docker run failed for missing \(exit 125\)/);
    h.resetLog();
    assert.equal(h.run([]).status, 2);
    for (const bad of ["-v/:/host", "--privileged", ""]) {
      const r = h.run(["clean", bad]);
      assert.equal(r.status, 2, `${JSON.stringify(bad)}: ${r.out}`);
      assert.deepEqual(h.calls(), [], "docker was called although an argument was refused");
    }
  }));

// Each mutant breaks one guard of the script; the case it names must then pass, which proves that case depends on it.
const MUTANTS = [
  ['if [ "$done_seen" -ne 1 ]; then', "if false; then", "no PROBES-DONE"],
  ['if [ "$status" -ne 0 ]; then', "if false; then", "killed after it printed"],
  ['case "${answer[$name]:-missing}" in', 'case "${answer[$name]:-absent}" in', "one answer missing"],
  [
    'if ! command -v dpkg-query >/dev/null 2>&1; then say "$p-package" error; continue; fi',
    'if ! command -v dpkg-query >/dev/null 2>&1; then say "$p-package" absent; continue; fi',
    "no dpkg-query",
  ],
  ["elif ! l=$(locale -a); then", "elif ! l=$(locale -a) && false; then", "locale -a fails"],
  ["*[Cc][Pp]125[58]*) found=present", "*[Cc][Pp]1255*) found=present", "LC_ALL names CP1258"],
  ["grep -qiE 'yi_us|cp125[58]'", "grep -qiE 'yi_us|cp1255'", "CP1258 in locale -a"],
  ["if command -v sqlite3 >/dev/null", "if false >/dev/null", "sqlite3 program"],
  ["if command -v dpkg-source >/dev/null", "if false >/dev/null", "dpkg-source program"],
];

test("the cases above bite: a script with one guard broken lets that case through", needsBash, () =>
  withHarness((h) => {
    const original = readFileSync(SCRIPT, "utf8");
    const mutant = join(h.dir, "mutant.sh");
    for (const [from, to, name] of MUTANTS) {
      assert.equal(original.split(from).length - 1, 1, `the mutation target ${from} is in the script once`);
      writeFileSync(mutant, original.replace(from, () => to));
      const image = `bad-${Object.keys(CASES).indexOf(name)}`;
      makeImage(h.images, image, CASES[name][0]);
      assert.equal(h.run([image]).status, 1, `the real script fails ${name}`);
      assert.equal(h.run([image], { script: mutant }).status, 0, `with ${from} broken, ${name} passes`);
    }
    // the argument guard and the --pull switch
    for (const from of ['"" | -*)', "run+=(--pull never)"]) assert.equal(original.split(from).length - 1, 1, from);
    writeFileSync(mutant, original.replace('"" | -*)', () => '"")'));
    h.resetLog();
    assert.notEqual(h.run(["-v/:/host"], { script: mutant }).status, 2);
    assert.ok(h.calls().length > 0, "without the guard the option reaches docker");
    writeFileSync(mutant, original.replace("run+=(--pull never)", () => ":"));
    h.resetLog();
    h.run(["clean"], { script: mutant, env: { CHECK_PULL_NEVER: "1" } });
    assert.doesNotMatch(h.calls().join("\n"), /--pull never/);
  }));

// --- 2. every job that builds the image runs the script ---

// workflow, job, the image reference the script is given, the scan step that must come after it, and whether the image is
// a local tag (CHECK_PULL_NEVER=1) rather than a pushed digest
const PLACES = [
  [".github/workflows/ci.yml", "appliance-image", "amo-appliance:ci", "Scan (HIGH/CRITICAL", true],
  [".github/workflows/publish-images.yml", "rehearse", '"${IMAGE}:rehearsal"', "Scan the local image", true],
  [".github/workflows/publish-images.yml", "build-scan-publish", '"${IMAGE}@${DIGEST}"', "Scan that digest", false],
];

const text = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const code = (t) => t.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");

/** The steps of one job, comment lines dropped so a commented-out step never counts. */
function stepsOf(workflowText, job) {
  const rest = code(workflowText).split("\njobs:\n")[1] ?? "";
  const piece = rest.split(/^(?=  [A-Za-z0-9_-]+:\s*$)/m).find((p) => p.startsWith(`  ${job}:`));
  assert.ok(piece, `no job ${job}`);
  return piece.split(/^ {6}- /m).slice(1);
}

const escape = (s) => s.replace(/[$^{}()[\]|.*+?\\]/g, "\\$&");
const PULL_NEVER = /^ {8}env: \{ (?:[^}]*, )?CHECK_PULL_NEVER: "1"(?:, [^}]*)? \}$/m;

function problems(workflowText, [, job, ref, scanName, local]) {
  const steps = stepsOf(workflowText, job);
  const found = [];
  const calls = steps.filter((s) => /^\s*run: .*check_unfixed_base_findings\.sh/m.test(s));
  if (calls.length !== 1) return [`${job}: expected one step running the script, found ${calls.length}`];
  const step = calls[0];
  if (!new RegExp(`^ {8}run: bash scripts/ci/check_unfixed_base_findings\\.sh ${escape(ref)}$`, "m").test(step)) {
    found.push(`${job}: the script is not run with bash on ${ref}`);
  }
  if (/^ {8}(if|continue-on-error):/m.test(step)) found.push(`${job}: the step can be skipped or ignored`);
  if (local && !PULL_NEVER.test(step)) found.push(`${job}: a local tag is checked without CHECK_PULL_NEVER: "1"`);
  if (!local && /CHECK_PULL_NEVER/.test(step)) found.push(`${job}: a pushed digest must be pulled, so no CHECK_PULL_NEVER`);
  const at = steps.indexOf(step);
  const build = steps.findIndex((s) => /uses:\s*docker\/build-push-action@/.test(s));
  const scan = steps.findIndex((s) => s.startsWith(`name: ${scanName}`));
  if (!(build >= 0 && build < at)) found.push(`${job}: the step does not come after the build`);
  if (!(scan > at)) found.push(`${job}: the step does not come before the scan`);
  if (!local) {
    if (!/DIGEST: "\$\{\{ steps\.build\.outputs\.digest \}\}"/.test(step)) found.push(`${job}: DIGEST is not the pushed build's digest`);
    // the check pulls the digest, so a fresh Docker Hub login must come between the build and the check
    const login = steps.findIndex((s, i) => i > build && i < at && /uses:\s*docker\/login-action@/.test(s));
    if (login < 0) found.push(`${job}: no Docker Hub login between the build and the check`);
  }
  return found;
}

test("every job that builds the image runs the script on that image, after the build and before the scan", () => {
  for (const place of PLACES) assert.deepEqual(problems(text(place[0]), place), [], `${place[0]} ${place[1]}`);
});

test("the placement check bites: a removed, commented-out, skippable or misdirected call, or a wrong pull setting, is noticed", () => {
  for (const place of PLACES) {
    const [file, job, ref, , local] = place;
    const t = text(file);
    const line = t.split("\n").find((l) => l.includes(`check_unfixed_base_findings.sh ${ref}`));
    assert.ok(line, `${file} names the script on ${ref}`);
    const indent = line.slice(0, line.length - line.trimStart().length);
    const mutants = {
      removed: t.replace(line, `${indent}run: "true"`),
      commented: t.replace(line, `${indent}# ${line.trimStart()}`),
      skippable: t.replace(line, `${indent}if: false\n${line}`),
      "other image": t.replace(line, line.replace(ref, "some-other:image")),
    };
    if (local) mutants["no CHECK_PULL_NEVER"] = t.replace(`${indent}env: { CHECK_PULL_NEVER: "1" }\n${line}`, line);
    else {
      const digestEnv = '        env: { DIGEST: "${{ steps.build.outputs.digest }}" }\n';
      mutants["CHECK_PULL_NEVER on a digest"] = t.replace(
        `${digestEnv}${line}`,
        `${digestEnv.replace(" }\n", ', CHECK_PULL_NEVER: "1" }\n')}${line}`,
      );
      const login = "- name: Log in again to Docker Hub (to pull the pushed digest for the check and the scan)\n        uses: docker/login-action@";
      mutants["no login before the check"] = t.replace(login, "- name: no login\n        uses: docker/setup-buildx-action@");
    }
    for (const [name, mutant] of Object.entries(mutants)) {
      assert.notEqual(mutant, t, `${file} ${job}: the ${name} mutant changed nothing`);
      assert.notDeepEqual(problems(mutant, place), [], `${file} ${job}: a ${name} call was not noticed`);
    }
  }
});

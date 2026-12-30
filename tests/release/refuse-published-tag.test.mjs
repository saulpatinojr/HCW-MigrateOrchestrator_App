import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { spawnSync } from "node:child_process";

// scripts/refuse-published-tag.sh: a published image version is never rebuilt or moved.
//
// Every build of the appliance image applies Debian's security upgrade, so a second build of the same commit is a
// different image. "Re-run jobs" on an old publish-images run keeps the tag, so without a check it would build the
// version again and move its `vX.Y.Z` tag on Docker Hub to the new image. publish-images.yml therefore runs this script
// before it builds anything. The script is the same file as in HCW-CloudAssessor_App and HCW-CloudCrawler_App; only the
// image name in its comment differs.
//
// These tests run the script with bash against a stand-in `curl`, so nothing is asked of Docker Hub. They pin the three
// answers: the tag is not there (go on), the tag is there (refuse), and "could not tell" (refuse too: the script never
// guesses). tests/release/release-workflows.test.mjs pins where the workflow runs it.

const SCRIPT = "scripts/refuse-published-tag.sh";
const IMAGE = "docker.io/hybridcloudworks/img-mo-appliance-app";
const REF = `${IMAGE}:v0.1.2`;
const JQ = spawnSync("bash", ["-c", "command -v jq"], { encoding: "utf8" }).stdout?.trim() ?? "";
const needsBashAndJq = { skip: JQ ? false : "bash and jq are required" };
const needsBash = { skip: spawnSync("bash", ["-c", "exit 0"]).status === 0 ? false : "bash is required" };

// A stand-in for the two requests the script makes: the anonymous read token, then the HEAD request for the tag's
// manifest (whose only output is the HTTP status). Each call is logged; any other request fails.
const FAKE_CURL = `#!/usr/bin/env bash
echo "curl $*" >> "$FAKE_LOG"
args=" $* "
if [[ "$args" == *"auth.docker.io/token"* ]]; then
  [ "\${FAKE_TOKEN_EXIT:-0}" = 0 ] || exit "$FAKE_TOKEN_EXIT"
  printf '%s' "\${FAKE_TOKEN_JSON-{\\"token\\":\\"hcw-sample-read-token\\"\\}}"
  exit 0
fi
if [[ "$args" == *"registry-1.docker.io/v2/"* ]]; then
  [ "\${FAKE_REGISTRY_EXIT:-0}" = 0 ] || exit "$FAKE_REGISTRY_EXIT"
  printf '%s' "\${FAKE_STATUS:-404}"
  exit 0
fi
exit 64
`;

/** Run the script with the stand-in curl first on the PATH. `image: null` leaves IMAGE unset; `ref: null` passes no argument. */
function published({ ref = REF, image = IMAGE, answers = {} } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "refuse-published-tag-"));
  try {
    writeFileSync(join(dir, "curl"), FAKE_CURL);
    chmodSync(join(dir, "curl"), 0o755);
    const log = join(dir, "curl.log");
    // The stand-in comes first on the PATH; the rest of the PATH stays, so bash and jq are found on Linux and on Windows.
    const env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH ?? ""}`, FAKE_LOG: log, ...answers };
    for (const name of ["IMAGE", "GITHUB_ACTIONS"]) delete env[name];
    if (image !== null) env.IMAGE = image;
    const r = spawnSync("bash", [SCRIPT, ...(ref === null ? [] : [ref])], { encoding: "utf8", env });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, calls: existsSync(log) ? readFileSync(log, "utf8") : "" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a version that is not published yet may go on", needsBashAndJq, () => {
  const r = published({ answers: { FAKE_STATUS: "404" } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes(`ok: ${REF} is not published yet`));
  assert.ok(r.calls.includes("scope=repository:hybridcloudworks/img-mo-appliance-app:pull"), "a read-only token for this image");
  assert.ok(r.calls.includes("https://registry-1.docker.io/v2/hybridcloudworks/img-mo-appliance-app/manifests/v0.1.2"));
  assert.ok(r.calls.includes("--head"), "a HEAD request: nothing is downloaded");
  assert.ok(!(r.stdout + r.stderr).includes("hcw-sample-read-token"), "the token is never printed");
});

test("a version that is already published is refused, and the message says nothing was changed", needsBashAndJq, () => {
  const r = published({ answers: { FAKE_STATUS: "200" } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.ok(r.stderr.includes("this version is already published; nothing was changed"));
  assert.ok(!r.stdout.includes("is not published yet"));
});

test("not being able to tell is a failure and never reads as 'not published'", needsBashAndJq, () => {
  const cases = [
    [{ FAKE_STATUS: "401" }, "the registry answered HTTP 401"],
    [{ FAKE_STATUS: "403" }, "the registry answered HTTP 403"],
    [{ FAKE_STATUS: "429" }, "the registry answered HTTP 429"],
    [{ FAKE_STATUS: "500" }, "the registry answered HTTP 500"],
    [{ FAKE_STATUS: "503" }, "the registry answered HTTP 503"],
    [{ FAKE_STATUS: "301" }, "the registry answered HTTP 301"],
    [{ FAKE_STATUS: "000" }, "the registry answered HTTP 000"],
    [{ FAKE_STATUS: " " }, "the registry answered HTTP"],
    [{ FAKE_REGISTRY_EXIT: "6" }, "the registry did not answer"],
    [{ FAKE_REGISTRY_EXIT: "28" }, "the registry did not answer"],
    [{ FAKE_TOKEN_EXIT: "22" }, "Docker Hub gave no read token"],
    [{ FAKE_TOKEN_JSON: "{}" }, "the read token answer held no token"],
    [{ FAKE_TOKEN_JSON: '{"token":""}' }, "the read token answer held no token"],
    [{ FAKE_TOKEN_JSON: "<html>busy</html>" }, "the read token answer"],
  ];
  for (const [answers, words] of cases) {
    const r = published({ answers });
    const label = JSON.stringify(answers);
    assert.equal(r.status, 1, `${label}: ${r.stdout}${r.stderr}`);
    assert.ok(r.stderr.includes("could not tell whether") && r.stderr.includes(words), `${label}: ${r.stderr}`);
    assert.ok(r.stderr.includes("Nothing was built, pushed or changed"), label);
    assert.ok(!r.stdout.includes("is not published yet"), `${label}: fail closed`);
  }
});

test("the script only looks at a vMAJOR.MINOR.PATCH tag of the one image, and asks nothing otherwise", needsBash, () => {
  const refs = [
    null,
    "",
    IMAGE,
    `${IMAGE}:latest`,
    `${IMAGE}:vtest`,
    `${IMAGE}:v0.1`,
    `${IMAGE}:v0.1.2-rc.1`,
    `${IMAGE}@sha256:${"0".repeat(64)}`,
    "docker.io/hcw-sample/other:v0.1.2",
    `${IMAGE}-other:v0.1.2`,
    `${IMAGE}:v0.1.2/../../x`,
  ];
  for (const ref of refs) {
    const r = published({ ref });
    assert.equal(r.status, 2, `${ref}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /expects|usage:/, String(ref));
    assert.equal(r.calls, "", `${ref}: nothing was asked of Docker Hub`);
  }
});

test("the script needs the image name from the workflow, and only a docker.io name", needsBash, () => {
  for (const image of [null, "ghcr.io/hybridcloudworks/img-mo-appliance-app", "docker.io/Hybridcloudworks/Img"]) {
    const r = published({ image });
    assert.equal(r.status, 2, `${image}: ${r.stdout}${r.stderr}`);
    assert.ok(r.stderr.includes("usage:"), String(image));
    assert.equal(r.calls, "", `${image}: nothing was asked of Docker Hub`);
  }
});

test("only two status codes decide, and everything else fails closed (read from the script itself)", () => {
  const script = readFileSync(SCRIPT, "utf8").replaceAll("\r\n", "\n");
  const cases = script.split('case "$status" in')[1].split("esac")[0];
  assert.deepEqual([...cases.matchAll(/^ {2}(\S+)\)$/gm)].map((m) => m[1]), ["404", "200", "429", "*"], "404 goes on, 200 refuses, 429 and the rest cannot tell");
  const tooMany = cases.split("  429)")[1].split("  *)")[0];
  assert.equal(tooMany.split("cannot_tell ").length - 1, 1, "429 cannot tell either; it only says where to look");
  assert.ok(!cases.split("  200)")[0].includes("exit"), "only the 404 branch falls through to a normal end");
  assert.ok(cases.split("  200)")[1].split("  429)")[0].includes("exit 1"));
  assert.ok(cases.split("  *)")[1].includes('cannot_tell "the registry answered HTTP ${status}"'));
  assert.match(script, /^cannot_tell\(\) \{\n(?: {2}.*\n)+? {2}exit 1\n\}/m, "cannot_tell always exits 1");
  assert.match(script, /^set -euo pipefail$/m);
  for (const line of script.split("\n")) {
    if (line.trimStart().startsWith("#")) continue;
    assert.doesNotMatch(line, /\|\| true|\|\| :|set \+e/, "no failure is swallowed");
    assert.doesNotMatch(line, /(^|\s)-k\s|--insecure/, "the certificate is always checked");
    assert.doesNotMatch(line, /docker login|DOCKERHUB_|--user\b|-u /, "it asks without a login");
  }
  assert.ok(script.includes(`IMAGE=${IMAGE} bash scripts/refuse-published-tag.sh`), "the usage line names this repository's image");
});

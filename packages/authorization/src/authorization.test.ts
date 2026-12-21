import { test } from "node:test";
import assert from "node:assert/strict";
import { EDITION_MAX_LEVEL, demoPrincipal, gate, isAllowed, labPrincipal, type Principal } from "./index.js";

test("lab principal can plan but never execute, regardless of granted level", () => {
  const p = labPrincipal("u1");
  assert.equal(p.edition, "lab");
  assert.equal(isAllowed(p, "planning"), true);
  assert.equal(isAllowed({ ...p, grantedLevel: "destructive-execution" }, "controlled-execution"), false);
  assert.equal(gate(p, "dns-change", "x").allowed, false);
});

test("the deprecated demo names still work for one release and mean the lab", () => {
  const p = demoPrincipal("u1");
  assert.equal(p.edition, "lab");
  assert.equal(EDITION_MAX_LEVEL.demo, EDITION_MAX_LEVEL.lab);
  const legacy: Principal = { id: "old", edition: "demo", grantedLevel: "destructive-execution", approvals: new Set(["dns-change:x"]) };
  assert.equal(isAllowed(legacy, "controlled-execution"), false);
  assert.equal(gate(legacy, "dns-change", "x").allowed, false);
});

test("enterprise execution requires level and explicit approval", () => {
  const p: Principal = { id: "e", edition: "enterprise", grantedLevel: "controlled-execution", approvals: new Set() };
  assert.equal(gate(p, "dns-change", "zone1").allowed, false);
  p.approvals.add("dns-change:zone1");
  assert.equal(gate(p, "dns-change", "zone1").allowed, true);
  assert.equal(gate(p, "source-delete", "zone1").allowed, false);
});

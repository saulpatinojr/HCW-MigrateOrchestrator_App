import { test } from "node:test";
import assert from "node:assert/strict";
import { AzureResourceGraphDiscoveryProvider, FixtureDiscoveryProvider, assertDemoCannotUseAzure, assertLabCannotUseAzure } from "./index.js";

test("lab edition cannot use an authenticated provider", () => {
  const p = new AzureResourceGraphDiscoveryProvider({ tenantId: "t", credentialKind: "managed-identity" });
  assert.throws(() => assertLabCannotUseAzure(p, "lab"));
  assert.doesNotThrow(() => assertLabCannotUseAzure(new FixtureDiscoveryProvider([]), "lab"));
  assert.doesNotThrow(() => assertLabCannotUseAzure(p, "enterprise"));
});

test("the deprecated demo guard and edition name still refuse an authenticated provider", () => {
  const p = new AzureResourceGraphDiscoveryProvider({ tenantId: "t", credentialKind: "managed-identity" });
  assert.equal(assertDemoCannotUseAzure, assertLabCannotUseAzure);
  assert.throws(() => assertDemoCannotUseAzure(p, "demo"), /lab edition must never use/);
  assert.throws(() => assertLabCannotUseAzure(p, "demo"));
});
test("resource graph adapter fails explicitly rather than faking data", async () => {
  await assert.rejects(new AzureResourceGraphDiscoveryProvider({ tenantId: "t", credentialKind: "azure-cli" }).discover());
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { MigrationExplorer, ResultsStage, EnterpriseCta, PoweredBy, PARTNERS, previewCsv, csvColumnValues, splitCsvLine, QuestionnaireForm, AZURE_REGIONS, regionId, OTHER_REGION, LabApiClient, SummaryPanel, DecisionTable, UploadStep, createSampleLoader, SAMPLE_FILE_NAME, SAMPLE_ERROR, type Stage, type MigrationAddOnHealth } from "./index.js";
import type { Assessment, AssessmentSummary, ResourceDecisionRecord } from "@amo/domain";

test("MigrationExplorer renders the disclaimer and upload step without touching window at module load", () => {
  const html = renderToStaticMarkup(<MigrationExplorer apiBaseUrl="https://labs-api.example" />);
  assert.ok(html.includes("never connects to an Azure tenant"));
  assert.ok(html.includes("https://labs-api.example/api/sample.csv"));
  assert.ok(html.includes("Powered by"));
  assert.ok(!html.includes("Run assessment"), "questionnaire hidden until a file is chosen");
});

test("PoweredBy lists every partner with an honest role statement", () => {
  const html = renderToStaticMarkup(<PoweredBy />);
  for (const p of PARTNERS) { assert.ok(html.includes(p.name)); assert.ok(html.includes(p.role.slice(0, 20))); }
  assert.ok(PARTNERS.some((p) => p.name === "Hostinger"));
});

test("previewCsv warns on missing columns and sniffs delimiter", () => {
  const p = previewCsv("NAME;LOCATION\nx;y\n");
  assert.equal(p.headers.length, 2);
  assert.ok(p.warnings.some((w) => w.includes("TYPE")));
  assert.equal(previewCsv("NAME,TYPE,RESOURCE ID\na,b,c").warnings.length, 0);
});

test("previewCsv keeps a quoted cell with an embedded comma in one column and treats RESOURCE LINK as an id source", () => {
  const p = previewCsv('NAME,TYPE,RESOURCE GROUP,LOCATION,SUBSCRIPTION,RESOURCE LINK\n"hcw-sample, with comma","Action group","rg-hcw-sample","Global","sub-hcw-sample","https://portal.azure.com#resource/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-hcw-sample/providers/Microsoft.Insights/actiongroups/hcw-sample"\n');
  assert.equal(p.rows[0][0], "hcw-sample, with comma");
  assert.equal(p.rows[0][3], "Global");
  assert.equal(p.warnings.length, 1);
  assert.ok(p.warnings[0].includes("derived from the RESOURCE LINK column"));
  assert.ok(!p.warnings[0].includes("Re-export"));
  assert.deepEqual(splitCsvLine('a,"b ""q"" c",,d', ","), ["a", 'b "q" c', "", "d"]);
});

test("csvColumnValues lists distinct LOCATION values in first-seen order and tolerates a missing column", () => {
  const csv = 'NAME,TYPE,LOCATION\n"a, b",t,"Central US"\nc,t,Global\nd,t,"Central US"\ne,t,\n';
  assert.deepEqual(csvColumnValues(csv, ["location", "region"]), ["Central US", "Global"]);
  assert.deepEqual(csvColumnValues("NAME,TYPE\na,b\n", ["location"]), []);
  assert.deepEqual(csvColumnValues("", ["location"]), []);
});

test("regionId maps display and ARM names to the ARM location name", () => {
  assert.equal(regionId("Central US"), "centralus");
  assert.equal(regionId("westus3"), "westus3");
  assert.equal(regionId("Global"), null);
  assert.equal(regionId(null), null);
  assert.ok(AZURE_REGIONS.length > 40);
  assert.equal(new Set(AZURE_REGIONS.map((r) => r.id)).size, AZURE_REGIONS.length, "region ids are unique");
  assert.ok(AZURE_REGIONS.every((r) => /^[a-z0-9]+$/.test(r.id)), "ids are ARM location names");
  assert.ok(!AZURE_REGIONS.some((r) => r.id === OTHER_REGION));
});

test("QuestionnaireForm offers real values in every select and marks the export's current region", () => {
  const html = renderToStaticMarkup(<QuestionnaireForm onSubmit={() => {}} sourceLocations={["Central US", "Global"]} />);
  assert.ok(html.includes('<option value="westus3">West US 3 (westus3)</option>'));
  assert.ok(html.includes('<option value="centralus">Central US (centralus) — current</option>'));
  assert.ok(html.includes(`<option value="${OTHER_REGION}">Other (type it)</option>`));
  assert.ok(html.includes("This export is in: Central US, Global."));
  for (const v of ["region-relocation", "resource-group-move", "subscription-move", "cross-tenant-migration", "production", "non-production", "mixed", "none", "minutes", "hours", "days", "online", "offline", "allow", "deny"]) assert.ok(new RegExp(`<option value="${v}"[^>]*>`).test(html), `option ${v}`);
  assert.equal((html.match(/<option value="true">Yes<\/option>/g) ?? []).length, 4, "four yes/no questions");
  assert.ok(html.includes('type="number"'));
  assert.ok(!html.includes("Region name as Azure spells it"), "the free-text region field is hidden until Other is chosen");
});

test("LabApiClient keeps the owner token in memory and sends it on later calls", async () => {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fake = (async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: (init?.headers as Record<string, string>) ?? {} });
    if (url.endsWith("/api/assessments")) return new Response(JSON.stringify({ assessmentId: "11111111-2222-4333-8444-555555555555", ownerToken: "tok", expiresAt: null, summary: {}, progress: [], ingestionWarnings: [] }), { status: 201 });
    return new Response(JSON.stringify({ assessment: {}, files: [] }), { status: 200 });
  }) as unknown as typeof fetch;
  const c = new LabApiClient({ baseUrl: "https://x/", fetchImpl: fake });
  await c.create({ csv: "NAME,TYPE\na,b" }, "turnstile-token");
  await c.get();
  assert.equal(calls[0].headers["x-turnstile-token"], "turnstile-token");
  assert.equal(calls[1].headers["x-owner-token"], "tok");
  assert.ok(calls[1].url.startsWith("https://x/api/assessments/1111"));
});

test("SummaryPanel and DecisionTable render data", () => {
  const summary: AssessmentSummary = { resourceCount: 2, dispositionTotals: { "native-move": 1, "orchestrated-migration": 0, "recreate-and-migrate": 1, "recreate-only": 0, retain: 0, retire: 0, replace: 0, redesign: 0, "unknown-requires-validation": 0 }, unknownCount: 0, confidenceTotals: { low: 0, medium: 2, high: 0 }, complexityBand: "low", keyBlockers: ["x (1)"], disclaimers: ["Demo"] };
  const html = renderToStaticMarkup(<SummaryPanel summary={summary} expiresAt={null} onDownload={() => {}} onDelete={() => {}} />);
  assert.ok(html.includes("recreate-and-migrate") && html.includes("Key blockers"));
  const d = { resourceKey: "k", displayName: "vm1", resourceType: "Microsoft.Compute/virtualMachines", disposition: "native-move", infrastructureDisposition: "move-with-resource", dataDisposition: "move-with-resource", recommendedTool: "arm-move", confidence: { band: "medium", score: 0.7, rationale: [] } } as unknown as ResourceDecisionRecord;
  assert.ok(renderToStaticMarkup(<DecisionTable decisions={[d]} onSelect={() => {}} />).includes("vm1"));
});

const SUMMARY_FIXTURE: AssessmentSummary = { resourceCount: 1, dispositionTotals: { "native-move": 1, "orchestrated-migration": 0, "recreate-and-migrate": 0, "recreate-only": 0, retain: 0, retire: 0, replace: 0, redesign: 0, "unknown-requires-validation": 0 }, unknownCount: 0, confidenceTotals: { low: 0, medium: 1, high: 0 }, complexityBand: "low", keyBlockers: [], disclaimers: ["Demo"] };
const DECISION_FIXTURE = { resourceKey: "k", displayName: "vm1", resourceType: "Microsoft.Compute/virtualMachines", disposition: "native-move", infrastructureDisposition: "move-with-resource", dataDisposition: "move-with-resource", recommendedTool: "arm-move", confidence: { band: "medium", score: 0.7, rationale: [] } } as unknown as ResourceDecisionRecord;
const RESULTS_FIXTURE = { summary: SUMMARY_FIXTURE, decisions: [DECISION_FIXTURE], wavePlan: { waves: [], notes: [] } } as unknown as Assessment;
const resultsProps = { assessment: RESULTS_FIXTURE, expiresAt: null, files: [], loadFile: async () => "", onDownload: () => {}, onDelete: () => {}, contactUrl: "https://hybridcloudworks.com/contact", contactPath: "/contact" };

test("MigrationExplorer renders with no props and points the sample link at the same origin", () => {
  const html = renderToStaticMarkup(<MigrationExplorer />);
  assert.ok(html.includes('href="/api/sample.csv"'));
});
test("MigrationExplorer renders the partner panel by default", () => {
  assert.ok(renderToStaticMarkup(<MigrationExplorer />).includes("Powered by"));
});
test('MigrationExplorer with partners={false} renders no partner name and no "Powered by"', () => {
  const html = renderToStaticMarkup(<MigrationExplorer partners={false} />);
  assert.ok(!html.includes("Powered by"));
  for (const p of PARTNERS) assert.ok(!html.includes(p.name), p.name);
});
test("MigrationExplorer calls no stage callback during server rendering", () => {
  const seen: Stage[] = [];
  renderToStaticMarkup(<MigrationExplorer onStageChange={(s) => seen.push(s)} onNavigate={() => {}} />);
  assert.deepEqual(seen, []);
});
test("ResultsStage renders the enterprise CTA by default", () => {
  const html = renderToStaticMarkup(<ResultsStage {...resultsProps} />);
  assert.ok(html.includes("Talk to Hybrid Cloud Works") && html.includes("vm1"));
});
test("ResultsStage with cta={false} renders no enterprise CTA", () => {
  const html = renderToStaticMarkup(<ResultsStage {...resultsProps} cta={false} />);
  assert.ok(!html.includes("Talk to Hybrid Cloud Works") && !html.includes("Need an assessment you can act on?"));
  assert.ok(html.includes("vm1"));
});
test("EnterpriseCta renders a button and no href when a host handles navigation", () => {
  const html = renderToStaticMarkup(<EnterpriseCta contactUrl="https://hybridcloudworks.com/contact" contactPath="/contact" onNavigate={() => {}} />);
  assert.ok(html.includes("<button") && !html.includes("href="));
});
test("EnterpriseCta renders an in-frame link when no host handles navigation", () => {
  const html = renderToStaticMarkup(<EnterpriseCta contactUrl="https://hybridcloudworks.com/contact" contactPath="/contact" />);
  assert.ok(html.includes('href="https://hybridcloudworks.com/contact"') && !html.includes("<button"));
});
test("LabApiClient.health returns the body as the typed envelope", async () => {
  const body: MigrationAddOnHealth = { ok: true, id: "migration", version: "0.3.0", edition: "demo", capabilities: ["assessments"], asOf: "2026-10-10T00:00:00.000Z", siteOrigins: ["https://hybridcloudworks.com", "https://www.hybridcloudworks.com"], turnstile: { required: true, siteKey: "1x00000000000000000000AA" }, workspace: "disabled", rulesLoaded: 35, azureConnectivity: "disabled-by-design" };
  const fake = (async (url: string) => {
    assert.equal(url, "/api/health");
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const h = await new LabApiClient({ baseUrl: "", fetchImpl: fake }).health();
  assert.equal(h.turnstile.siteKey, "1x00000000000000000000AA");
  assert.deepEqual(h.siteOrigins, body.siteOrigins);
  assert.equal(h.workspace, "disabled");
});

// The upload step exactly as it rendered before the "Use the sample" button existed (recorded from the build of `main` just before this change).
const UPLOAD_STEP_BEFORE_SAMPLE_BUTTON = '<section aria-labelledby="_R_0_-h" class="space-y-4"><h2 id="_R_0_-h" class="text-lg font-semibold">1. Upload an inventory</h2><p class="text-sm text-slate-600 dark:text-slate-300">Azure portal → <em>All resources</em> → <em>Export to CSV</em>, or <a class="underline" href="/api/sample.csv" download="">download a synthetic sample</a>.</p><div role="button" tabindex="0" aria-label="Drop a CSV file here or press Enter to choose a file" class="rounded-xl border-2 border-dashed p-8 text-center cursor-pointer ">Drop <code>resources.csv</code> here, or <label for="_R_0_" class="underline cursor-pointer">choose a file</label>.<input id="_R_0_" type="file" accept=".csv,text/csv" class="sr-only"/></div></section>';

test("UploadStep without sampleButton renders exactly what it rendered before the button existed", () => {
  assert.equal(renderToStaticMarkup(<UploadStep sampleUrl="/api/sample.csv" onFile={() => {}} />), UPLOAD_STEP_BEFORE_SAMPLE_BUTTON);
  assert.equal(renderToStaticMarkup(<UploadStep sampleUrl="/api/sample.csv" onFile={() => {}} sampleButton={false} />), UPLOAD_STEP_BEFORE_SAMPLE_BUTTON);
  const explorer = renderToStaticMarkup(<MigrationExplorer partners={false} />);
  assert.ok(!explorer.includes("Use the sample") && !explorer.includes("<button"), "the explorer shows no sample button unless asked");
});

test("UploadStep with sampleButton adds a real button named Use the sample and keeps the file input and the download link", () => {
  const html = renderToStaticMarkup(<UploadStep sampleUrl="/api/sample.csv" onFile={() => {}} sampleButton />);
  const button = /<button type="button"[^>]*>Use the sample<\/button>/.exec(html);
  assert.ok(button, "a <button type=button> whose name is its text");
  assert.ok(!button[0].includes('disabled=""'), "enabled until it is pressed");
  assert.ok(html.includes("Loads the synthetic sample here, with no download."));
  assert.ok(html.includes('<input id="_R_0_" type="file" accept=".csv,text/csv" class="sr-only"/>'), "the file input is unchanged");
  assert.ok(html.includes('href="/api/sample.csv" download=""'), "the download link stays");
  const explorer = renderToStaticMarkup(<MigrationExplorer apiBaseUrl="https://labs-api.example" partners={false} sampleButton />);
  assert.ok(/<button type="button"[^>]*>Use the sample<\/button>/.test(explorer), "MigrationExplorer passes the prop on");
  assert.ok(!explorer.includes("Run assessment"), "the questions stay hidden until a file or the sample is loaded");
});

/** A fetch that records each call and answers when the test says so. */
function controlledFetch() {
  const calls: string[] = [];
  const answers: Array<(r: Response | Error) => void> = [];
  const fetchImpl = ((url: string) => { calls.push(url); return new Promise<Response>((resolve, reject) => answers.push((r) => (r instanceof Error ? reject(r) : resolve(r)))); }) as unknown as typeof fetch;
  return { calls, answers, fetchImpl };
}

test("createSampleLoader hands the sample to onFile as a .csv File, the handler a chosen file goes to", async () => {
  const csv = "NAME,TYPE,RESOURCE ID\nhcw-sample-vm,Virtual machine,/subscriptions/00000000-0000-0000-0000-000000000001/x\n";
  const { calls, answers, fetchImpl } = controlledFetch();
  const files: File[] = [];
  const busy: boolean[] = [];
  const errors: Array<string | null> = [];
  const load = createSampleLoader({ url: "/api/sample.csv", fetchImpl, onFile: (f) => files.push(f), onBusy: (b) => busy.push(b), onError: (m) => errors.push(m) });
  const done = load();
  assert.deepEqual(busy, [true], "busy while the request is in flight");
  assert.equal(files.length, 0);
  answers[0](new Response(csv, { status: 200, headers: { "content-type": "text/csv; charset=utf-8" } }));
  await done;
  assert.deepEqual(calls, ["/api/sample.csv"]);
  assert.equal(files.length, 1);
  assert.ok(files[0] instanceof File);
  assert.equal(files[0].name, SAMPLE_FILE_NAME);
  assert.ok(/\.csv$/i.test(files[0].name), "passes the same .csv check as a chosen file");
  assert.equal(files[0].size, Buffer.byteLength(csv), "its real size, so the same size limit applies");
  assert.equal(await files[0].text(), csv);
  assert.deepEqual(busy, [true, false]);
  assert.deepEqual(errors, [null], "no error reported");
});

test("createSampleLoader reports a plain error when the sample cannot be fetched, hands nothing over, and can be tried again", async () => {
  const { calls, answers, fetchImpl } = controlledFetch();
  const files: File[] = [];
  const busy: boolean[] = [];
  const errors: Array<string | null> = [];
  const load = createSampleLoader({ url: "/api/sample.csv", fetchImpl, onFile: (f) => files.push(f), onBusy: (b) => busy.push(b), onError: (m) => errors.push(m) });
  const refused = load();
  answers[0](new Response("no", { status: 503 }));
  await refused;
  const offline = load();
  answers[1](new TypeError("network down"));
  await offline;
  assert.deepEqual(errors, [null, SAMPLE_ERROR, null, SAMPLE_ERROR]);
  assert.equal(files.length, 0, "nothing reaches the file handler");
  assert.deepEqual(busy, [true, false, true, false], "the button is released after each failure");
  assert.ok(!/turnstile|cloudflare|azure|hostinger|coder/i.test(SAMPLE_ERROR), "no vendor name in what the visitor reads");
  const third = load();
  answers[2](new Response("NAME,TYPE\na,b\n", { status: 200 }));
  await third;
  assert.equal(calls.length, 3);
  assert.equal(files.length, 1, "a later press works");
});

test("createSampleLoader starts one request when the button is pressed twice", async () => {
  const { calls, answers, fetchImpl } = controlledFetch();
  const files: File[] = [];
  const load = createSampleLoader({ url: "/api/sample.csv", fetchImpl, onFile: (f) => files.push(f) });
  const first = load();
  const second = load();
  assert.equal(calls.length, 1, "the second press starts nothing");
  answers[0](new Response("NAME,TYPE\na,b\n", { status: 200 }));
  await Promise.all([first, second]);
  assert.equal(calls.length, 1);
  assert.equal(files.length, 1, "the sample is handed over once");
});

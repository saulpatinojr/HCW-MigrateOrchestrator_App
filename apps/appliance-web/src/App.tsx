import { useEffect, useState } from "react";
import type { Assessment, ResourceDecisionRecord } from "@amo/domain";
import { DecisionTable, DecisionDetail, WavePlanView, PoweredBy } from "@amo/ui";
import { Places } from "./Places.js";
import { account, ready, signIn, signInError, signOut } from "./auth.js";
import { api } from "./api.js";

type Scopes = Awaited<ReturnType<typeof api.scopes>>;

export default function App() {
  const [me, setMe] = useState<{ oid: string; level: string; roles: string[] } | null>(null);
  const [scopes, setScopes] = useState<Scopes | null>(null);
  const [list, setList] = useState<Awaited<ReturnType<typeof api.list>>>([]);
  const [current, setCurrent] = useState<Assessment | null>(null);
  const [selected, setSelected] = useState<ResourceDecisionRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ source: "", destination: "", destinationRegion: "", destinationResourceGroup: "", targetRgId: "", collection: "", note: "" });
  const canExecute = me?.level === "controlled-execution" || me?.level === "destructive-execution";

  useEffect(() => {
    ready.then(async () => {
      if (signInError) setError(signInError);
      if (!account()) return;
      try { setMe(await api.me()); setList(await api.list()); setScopes(await api.scopes()); } catch (e) { setError((e as Error).message); }
    });
  }, []);

  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => { setBusy(true); setError(null); try { return await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  const open = async (id: string) => run(async () => setCurrent((await api.get(id)).assessment));
  const create = () => run(async () => {
    const { assessmentId } = await api.create(form.source, { destinationRegion: form.destinationRegion || null, destinationResourceGroup: form.destinationResourceGroup || null, desiredOperation: form.destinationRegion ? "region-relocation" : "subscription-move" }, form.destination || undefined);
    setList(await api.list());
    await open(assessmentId);
  });
  const validate = () => current && run(async () => { const r = await api.validateMove(current.id, form.targetRgId); alert(r.results.map((x) => `${x.sourceResourceGroup}: ${x.ok ? "OK" : x.errors.map((e) => e.code).join(", ")}`).join("\n")); await open(current.id); });
  const approve = (operation: string) => run(async () => { await api.approve(operation, form.collection, form.note); alert(`Recorded ${operation} approval for ${form.collection}`); });
  const mover = (action: string) => current && run(async () => {
    const col = { subscriptionId: form.source, resourceGroup: form.collection.split("/")[0] ?? "", name: form.collection.split("/")[1] ?? form.collection };
    const r = await api.mover(action, col, current.decisions.filter((d) => d.recommendedTool === "azure-resource-mover" && d.resourceId).map((d) => d.resourceId!));
    alert(`${action}: ${r.accepted ? "accepted" : "refused"} — ${r.reason}`);
  });

  if (!account()) return (
    <main className="space-y-6" style={{ maxWidth: 640 }}>
      <section className="space-y-6">
        <img className="size-16" src="/logo.svg" alt="Hybrid Cloud Works" width={64} height={64} />
        <h1 className="mb-6">Azure Migration Orchestrator</h1>
        <p className="text-slate-600">Sign in with Microsoft Entra ID. Access requires an assigned app role: Migration.Read is assess only, Migration.Plan adds move validation and planning, and execution needs a higher role and recorded approvals.</p>
        {error && <p role="alert" className="rounded-lg border border-red-700 p-3 text-red-700">{error}</p>}
        <button onClick={signIn}>Sign in</button>
      </section>
      <PoweredBy compact />
    </main>
  );

  return (
    <>
    <Places assessmentOpen={!!current} />
    <main className="space-y-6">
      <header className="bar">
        <div className="brand"><img src="/logo.svg" alt="Hybrid Cloud Works" width={56} height={56} /><h1>Azure Migration Orchestrator</h1></div>
        <div className="flex flex-wrap items-center gap-3 text-sm">{me ? <><span className="text-slate-500">{me.oid.slice(0, 8)}…</span> <span className="badge status">{me.level}</span></> : null} <button className="secondary" onClick={signOut}>Sign out</button></div>
      </header>
      {error && <p role="alert" className="rounded-lg border border-red-700 p-3 text-red-700">{error}</p>}

      <section id="assess" className="space-y-4">
        <h2>New assessment</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <label className="flex flex-col gap-1">Source subscription
            <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option value="">Select…</option>
              {scopes?.subscriptions.map((s) => <option key={s.subscriptionId} value={s.subscriptionId}>{s.name}{s.delegated ? " (Lighthouse-delegated)" : ""}</option>)}
            </select></label>
          <label className="flex flex-col gap-1">Destination subscription (optional)
            <select value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })}>
              <option value="">Same as source</option>
              {scopes?.subscriptions.map((s) => <option key={s.subscriptionId} value={s.subscriptionId}>{s.name}{s.delegated ? " (Lighthouse-delegated)" : ""}</option>)}
            </select></label>
          <label className="flex flex-col gap-1">Destination region (for region relocation)<input value={form.destinationRegion} onChange={(e) => setForm({ ...form, destinationRegion: e.target.value })} placeholder="westus3" /></label>
          <label className="flex flex-col gap-1">Destination resource group<input value={form.destinationResourceGroup} onChange={(e) => setForm({ ...form, destinationResourceGroup: e.target.value })} /></label>
        </div>
        <p className="text-xs text-slate-500">{scopes ? `${scopes.subscriptions.length} subscriptions visible (${scopes.delegatedCount} delegated). Cross-tenant intent is derived from the subscriptions' directories.` : "Loading scopes…"}</p>
        <button disabled={busy || !form.source} onClick={create}>Discover and assess (read-only)</button>
      </section>

      <section id="assessments">
        <h2>Assessments</h2>
        <ul className="divide-y divide-slate-200 text-sm">{list.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2"><button className="link" onClick={() => open(a.id)}>{a.id.slice(0, 8)}…</button><span>{a.operation}, {a.resourceCount} resources, {new Date(a.createdAt).toLocaleString()}</span></li>)}</ul>
      </section>

      {current && (
        <>
          <section className="space-y-4">
            <h2>Assessment {current.id.slice(0, 8)}…: {current.summary.resourceCount} resources, {current.summary.unknownCount} need validation, authenticated: {String(current.authenticated)}</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1">Target resource group ID (ARM validateMoveResources)<input className="w-[32rem]" value={form.targetRgId} onChange={(e) => setForm({ ...form, targetRgId: e.target.value })} placeholder="/subscriptions/…/resourceGroups/rg-dest" /></label>
              <button disabled={busy || !form.targetRgId} className="secondary" onClick={validate}>Validate move (evidence)</button>
            </div>
          </section>
          <div id="resources"><DecisionTable decisions={current.decisions} onSelect={setSelected} /></div>
          <DecisionDetail decision={selected} onClose={() => setSelected(null)} />
          <div id="waves"><WavePlanView plan={current.wavePlan} decisions={current.decisions} /></div>
          <section id="execution" className="space-y-4">
            <h2>Execution: Azure Resource Mover (approval-gated)</h2>
            {!canExecute && <p className="text-amber-700">Your level is {me?.level}. Recording approvals and running Resource Mover require the Migration.Execute app role.</p>}
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1">Move collection (rg/name)<input value={form.collection} onChange={(e) => setForm({ ...form, collection: e.target.value })} placeholder="rg-mover/mc1" /></label>
              <label className="flex flex-col gap-1">Approval note (change record)<input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="CAB-123" /></label>
              <button disabled={!canExecute || busy} className="secondary" onClick={() => approve("production-deploy")}>Record approval: initiate move</button>
              <button disabled={!canExecute || busy} className="secondary" onClick={() => approve("data-cutover")}>Record approval: commit</button>
            </div>
            <div className="flex flex-wrap gap-3">
              {["prepare", "initiateMove", "commit", "discard"].map((a) => <button key={a} disabled={!canExecute || busy} className={a === "discard" ? "border-red-700" : undefined} onClick={() => mover(a)}>{a}</button>)}
            </div>
            <p className="text-xs text-slate-500">Every action is audited. A refusal shows the gate's reason (missing level or approval). <em>discard</em> is the rollback path.</p>
          </section>
        </>
      )}
      <PoweredBy compact />
    </main>
    </>
  );
}

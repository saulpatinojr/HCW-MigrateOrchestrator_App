import { useCallback, useId, useMemo, useRef, useState, type DragEvent, type ChangeEvent } from "react";
import { previewCsv, type CsvPreview } from "../preview.js";
import { createSampleLoader } from "../sample.js";

export interface UploadStepProps {
  sampleUrl: string;
  maxBytes?: number;
  onFile: (csv: string, fileName: string) => void;
  /** Optional Turnstile slot rendered by whoever mounts the explorer: the AddOn's pane app, which owns the widget script and token (ADR-0030). Keeps the widget script out of this package. */
  turnstile?: React.ReactNode;
  /** Show a "Use the sample" button that fetches sampleUrl and hands the sample to the same reader a chosen file goes to
   *  (same .csv and size checks, same preview, same onFile). Default false: without it the step renders as it always has. */
  sampleButton?: boolean;
  /** Used only by the sample button, to fetch sampleUrl. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
}

export function UploadStep({ sampleUrl, maxBytes = 5 * 1024 * 1024, onFile, turnstile, sampleButton = false, fetchImpl }: UploadStepProps) {
  const [preview, setPreview] = useState<(CsvPreview & { fileName: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const inputId = useId();
  // Counts every file handed to `read`, so a sample that arrives after the visitor chose a file of their own is dropped.
  const picks = useRef(0);
  const picksAtSampleStart = useRef(0);

  const read = useCallback((f: File | undefined) => {
    if (!f) return;
    picks.current += 1;
    if (!/\.csv$/i.test(f.name)) return setError("Please choose a .csv file.");
    if (f.size > maxBytes) return setError(`File exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`);
    setError(null);
    const r = new FileReader();
    r.onload = () => {
      const text = String(r.result);
      const name = f.name.replace(/[^\w .()-]/g, "_");
      setPreview({ ...previewCsv(text), fileName: name });
      onFile(text, name);
    };
    r.readAsText(f);
  }, [maxBytes, onFile]);

  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]); };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => read(e.target.files?.[0]);
  // The sample arrives as a File and goes to `read`, the function a chosen or dropped file goes to: nothing is skipped.
  const loadSample = useMemo(() => createSampleLoader({
    url: sampleUrl,
    fetchImpl,
    onFile: (f) => { if (picks.current === picksAtSampleStart.current) read(f); },
    onBusy: (busy) => { if (busy) picksAtSampleStart.current = picks.current; setSampleBusy(busy); },
    onError: (message) => { if (message === null || picks.current === picksAtSampleStart.current) setError(message); },
  }), [sampleUrl, fetchImpl, read]);

  return (
    <section aria-labelledby={`${inputId}-h`} className="space-y-4">
      <h2 id={`${inputId}-h`} className="text-lg font-semibold">1. Upload an inventory</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">Azure portal → <em>All resources</em> → <em>Export to CSV</em>, or <a className="underline" href={sampleUrl} download>download a synthetic sample</a>.</p>
      {sampleButton && (
        <p className="flex flex-wrap items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
          <button type="button" className="rounded-lg border border-sky-700 px-4 py-2 text-sky-700 disabled:opacity-50" disabled={sampleBusy} aria-describedby={`${inputId}-s`} onClick={() => { void loadSample(); }}>{sampleBusy ? "Loading the sample…" : "Use the sample"}</button>
          <span id={`${inputId}-s`}>Loads the synthetic sample here, with no download.</span>
        </p>
      )}
      <div
        role="button" tabIndex={0}
        aria-label="Drop a CSV file here or press Enter to choose a file"
        className={`rounded-xl border-2 border-dashed p-8 text-center cursor-pointer ${over ? "bg-slate-50 dark:bg-slate-800" : ""}`}
        onDragEnter={(e) => { e.preventDefault(); setOver(true); }} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") document.getElementById(inputId)?.click(); }}
      >
        Drop <code>resources.csv</code> here, or <label htmlFor={inputId} className="underline cursor-pointer">choose a file</label>.
        <input id={inputId} type="file" accept=".csv,text/csv" className="sr-only" onChange={onChange} />
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {preview && (
        <div className="space-y-2">
          <p className="text-sm text-slate-600 dark:text-slate-300">{preview.fileName}: {preview.rowCount} data rows, {preview.headers.length}+ columns (showing up to 5 rows / 8 columns).</p>
          <div className="overflow-auto rounded-lg border max-h-72">
            <table className="w-full text-sm">
              <thead><tr>{preview.headers.map((h) => <th key={h} className="sticky top-0 bg-white dark:bg-slate-900 px-2 py-1 text-left">{h}</th>)}</tr></thead>
              <tbody>{preview.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="px-2 py-1 whitespace-nowrap border-t">{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {preview.warnings.length > 0 && <ul className="text-sm text-amber-700">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        </div>
      )}
      {turnstile}
    </section>
  );
}

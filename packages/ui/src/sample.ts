/** The name the built-in sample is given when it is loaded with the "Use the sample" button; the same name the lab API serves it under. */
export const SAMPLE_FILE_NAME = "sample-resources.csv";

/** What the visitor reads when the sample cannot be fetched. Plain words, no vendor name, and it says what still works. */
export const SAMPLE_ERROR = "The sample could not be loaded. Try again, or choose your own file.";

export interface SampleLoaderOptions {
  /** Where the sample CSV is served: the same address as the download link. */
  url: string;
  /** Defaults to the global fetch, read when the button is pressed and never at module evaluation. */
  fetchImpl?: typeof fetch;
  /** Receives the sample as a File. UploadStep passes the same function a chosen or dropped file goes to. */
  onFile: (file: File) => void;
  /** Called with true when a load starts and false when it ends, so the button can be disabled meanwhile. */
  onBusy?: (busy: boolean) => void;
  /** Called with null when a load starts and with SAMPLE_ERROR when it fails. */
  onError?: (message: string | null) => void;
}

/**
 * Builds the function behind the "Use the sample" button. It fetches the sample and hands it on as a File, so the
 * sample is checked, read and previewed exactly like a file the visitor chose. While one load is in flight a second
 * call does nothing (a double press starts one request, not two). A failed load reports SAMPLE_ERROR and leaves the
 * loader ready for another try.
 */
export function createSampleLoader({ url, fetchImpl, onFile, onBusy, onError }: SampleLoaderOptions): () => Promise<void> {
  let inFlight = false;
  return async () => {
    if (inFlight) return;
    inFlight = true;
    onBusy?.(true);
    onError?.(null);
    let file: File | null = null;
    try {
      const res = await (fetchImpl ?? globalThis.fetch)(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`sample request answered ${res.status}`);
      file = new File([await res.blob()], SAMPLE_FILE_NAME, { type: "text/csv" });
    } catch {
      onError?.(SAMPLE_ERROR);
    } finally {
      inFlight = false;
      onBusy?.(false);
    }
    if (file) onFile(file);
  };
}

// Lightweight upload tracker context shared between FormPage / CustomFormBlock and FileUploadField (lazy chunk).
// Kept free of API/router imports so lazy chunks can subscribe without pulling heavy dependencies.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

export interface FormUploadTracker {
  /** Number of individual file uploads currently in flight inside this form. */
  pendingUploads: number;
  /** Registers an in-flight upload's AbortController; call the returned function in `finally`. */
  beginUpload: (controller: AbortController) => () => void;
  /** Aborts every in-flight upload inside this form (used when the user confirms leaving). */
  abortAllUploads: () => void;
}

export const FormUploadTrackerContext = createContext<FormUploadTracker | null>(null);

export function useFormUploadTracker(): FormUploadTracker | null {
  return useContext(FormUploadTrackerContext);
}

export function useCreateUploadTracker(): FormUploadTracker {
  const controllersRef = useRef(new Set<AbortController>());
  const [pendingUploads, setPendingUploads] = useState(0);

  const beginUpload = useCallback((controller: AbortController) => {
    controllersRef.current.add(controller);
    setPendingUploads(controllersRef.current.size);
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      if (controllersRef.current.delete(controller)) {
        setPendingUploads(controllersRef.current.size);
      }
    };
  }, []);

  const abortAllUploads = useCallback(() => {
    const active = [...controllersRef.current];
    controllersRef.current.clear();
    setPendingUploads(0);
    for (const controller of active) {
      controller.abort();
    }
  }, []);

  return useMemo(
    () => ({ pendingUploads, beginUpload, abortAllUploads }),
    [pendingUploads, beginUpload, abortAllUploads],
  );
}

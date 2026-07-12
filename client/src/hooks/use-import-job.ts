"use client";

import * as React from "react";
import { streamUrl } from "@/lib/api";
import type {
  CrmRecord,
  ImportSummary,
  JobStatus,
  MappingProfile,
  ProgressPayload,
  SkippedRecord,
} from "@/lib/types";

export interface ImportJobState {
  status: JobStatus;
  progress: ProgressPayload;
  profile: MappingProfile | null;
  records: CrmRecord[];
  skipped: SkippedRecord[];
  summary: ImportSummary | null;
  error: string | null;
}

const emptyProgress: ProgressPayload = {
  processedRows: 0,
  totalRows: 0,
  batchesDone: 0,
  totalBatches: 0,
  imported: 0,
  skipped: 0,
};

type Action =
  | { type: "init"; payload: Partial<ImportJobState> }
  | { type: "profile"; payload: MappingProfile }
  | { type: "batch"; payload: { records: CrmRecord[]; skipped: SkippedRecord[] } }
  | { type: "progress"; payload: ProgressPayload }
  | { type: "done"; payload: ImportSummary }
  | { type: "error"; payload: string };

function reducer(state: ImportJobState, action: Action): ImportJobState {
  switch (action.type) {
    case "init":
      return { ...state, ...action.payload };
    case "profile":
      return { ...state, profile: action.payload };
    case "batch":
      return {
        ...state,
        records: [...state.records, ...action.payload.records],
        skipped: [...state.skipped, ...action.payload.skipped],
      };
    case "progress":
      return { ...state, progress: action.payload };
    case "done":
      return { ...state, status: "done", summary: action.payload };
    case "error":
      return { ...state, status: "error", error: action.payload };
  }
}

const initialState: ImportJobState = {
  status: "queued",
  progress: emptyProgress,
  profile: null,
  records: [],
  skipped: [],
  summary: null,
  error: null,
};

/**
 * Subscribe to a job's SSE stream. The `init` snapshot on every (re)connect
 * makes a mid-job page refresh or a single transport drop fully recoverable.
 */
export function useImportJob(jobId: string | null): ImportJobState {
  const [state, dispatch] = React.useReducer(reducer, initialState);

  React.useEffect(() => {
    if (!jobId) return;

    const es = new EventSource(streamUrl(jobId));
    let finished = false;
    let reconnects = 0;
    const MAX_RECONNECTS = 3;

    const parse = <T,>(e: MessageEvent): T => JSON.parse(e.data) as T;

    es.addEventListener("init", (e) => {
      const data = parse<{
        status: JobStatus;
        progress: ProgressPayload;
        profile: MappingProfile | null;
        records: CrmRecord[];
        skipped: SkippedRecord[];
      }>(e);
      // Replace (not append) — a reconnect delivers the full accumulated state.
      dispatch({ type: "init", payload: data });
    });
    es.addEventListener("profile", (e) =>
      dispatch({ type: "profile", payload: parse<MappingProfile>(e) }),
    );
    es.addEventListener("batch", (e) =>
      dispatch({
        type: "batch",
        payload: parse<{ records: CrmRecord[]; skipped: SkippedRecord[] }>(e),
      }),
    );
    es.addEventListener("progress", (e) =>
      dispatch({ type: "progress", payload: parse<ProgressPayload>(e) }),
    );
    es.addEventListener("done", (e) => {
      finished = true;
      dispatch({ type: "done", payload: parse<{ summary: ImportSummary }>(e).summary });
      es.close();
    });
    es.addEventListener("error", (e) => {
      // Application-level error event carries a payload.
      const anyEvent = e as MessageEvent;
      if (anyEvent.data) {
        finished = true;
        dispatch({
          type: "error",
          payload: parse<{ message: string }>(anyEvent).message,
        });
        es.close();
      }
    });

    // Transport-level failure (no data). Allow a few native reconnects; the
    // init snapshot re-syncs. Give up after MAX_RECONNECTS.
    es.onerror = () => {
      if (finished) return;
      if (es.readyState === EventSource.CLOSED || reconnects >= MAX_RECONNECTS) {
        finished = true;
        es.close();
        dispatch({
          type: "error",
          payload: "Lost connection to the import stream. Please try again.",
        });
        return;
      }
      reconnects += 1;
    };

    return () => es.close();
  }, [jobId]);

  return state;
}

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";

import type { HomeSnapshot } from "@/content/schema";
import { saveContentDraft } from "@/functions/content";

export type SaveState =
  | { kind: "saved"; at: string | null }
  | { kind: "saving"; at: string | null }
  | { kind: "unsaved"; at: string | null }
  | { kind: "error"; at: string | null }
  | { kind: "conflict"; reason: string; message: string };

export function useAutosave(
  form: UseFormReturn<HomeSnapshot>,
  revision: { id: string; editSeq: number },
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  const seq = useRef(revision.editSeq);
  const inFlight = useRef(false);
  const again = useRef(false);
  const [state, setState] = useState<SaveState>({ kind: "saved", at: null });

  useEffect(() => {
    seq.current = revision.editSeq;
  }, [revision.id, revision.editSeq]);

  const flush = useCallback(async () => {
    if (!enabled) return;
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    again.current = false;
    setState((current) => ({ kind: "saving", at: "at" in current ? current.at : null }));
    try {
      const result = await saveContentDraft({
        data: { revisionId: revision.id, editSeq: seq.current, snapshot: form.getValues() },
      });
      if (result.ok) {
        seq.current = result.editSeq;
        setState({ kind: again.current ? "unsaved" : "saved", at: result.updatedAt });
      } else {
        setState({ kind: "conflict", reason: result.reason, message: result.message });
        again.current = false;
      }
    } catch {
      setState((current) => ({ kind: "error", at: "at" in current ? current.at : null }));
    } finally {
      inFlight.current = false;
      if (again.current) void flush();
    }
  }, [enabled, form, revision.id]);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = form.watch(() => {
      setState((current) => (current.kind === "conflict" ? current : { kind: "unsaved", at: "at" in current ? current.at : null }));
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 1200);
    });
    return () => {
      sub.unsubscribe();
      clearTimeout(timer);
    };
  }, [enabled, flush, form]);

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (state.kind === "unsaved" || state.kind === "saving") event.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [state.kind]);

  return {
    state,
    flush,
    editSeq: () => seq.current,
    reload: () => queryClient.invalidateQueries({ queryKey: ["admin", "content", "editor"] }),
  };
}

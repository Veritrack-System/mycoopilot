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

const lastAt = (current: SaveState) => ("at" in current ? current.at : null);

export function useAutosave(
  form: UseFormReturn<HomeSnapshot>,
  revision: { id: string; editSeq: number },
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  const seq = useRef(revision.editSeq);
  /** True while the form holds edits the server has not stored yet. */
  const dirty = useRef(false);
  /** The save loop that is running now, if any. Every flush() call shares it. */
  const running = useRef<Promise<void> | null>(null);
  const [state, setState] = useState<SaveState>({ kind: "saved", at: null });
  /** Changes after every stored save, so a preview can reload on it. */
  const [savedSeq, setSavedSeq] = useState(revision.editSeq);

  useEffect(() => {
    seq.current = revision.editSeq;
    setSavedSeq(revision.editSeq);
  }, [revision.id, revision.editSeq]);

  /** Saves now. Resolves only after every edit made so far is stored (or the save failed). */
  const flush = useCallback((): Promise<void> => {
    if (!enabled) return Promise.resolve();
    if (running.current) return running.current;
    if (!dirty.current) return Promise.resolve();

    const run = (async () => {
      try {
        // Edits made while a request is out set `dirty` again, so the loop saves once more.
        while (dirty.current) {
          dirty.current = false;
          setState((current) => ({ kind: "saving", at: lastAt(current) }));
          const result = await saveContentDraft({
            data: { revisionId: revision.id, editSeq: seq.current, snapshot: form.getValues() },
          });
          if (!result.ok) {
            setState({ kind: "conflict", reason: result.reason, message: result.message });
            return;
          }
          seq.current = result.editSeq;
          setSavedSeq(result.editSeq);
          setState({ kind: dirty.current ? "saving" : "saved", at: result.updatedAt });
        }
      } catch {
        dirty.current = true;
        setState((current) => ({ kind: "error", at: lastAt(current) }));
      } finally {
        running.current = null;
      }
    })();
    running.current = run;
    return run;
  }, [enabled, form, revision.id]);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = form.watch(() => {
      dirty.current = true;
      setState((current) => (current.kind === "conflict" ? current : { kind: "unsaved", at: lastAt(current) }));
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
    savedSeq,
    editSeq: () => seq.current,
    reload: () => queryClient.invalidateQueries({ queryKey: ["admin", "content", "editor"] }),
  };
}

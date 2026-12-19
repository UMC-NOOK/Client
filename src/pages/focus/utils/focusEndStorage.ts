import type { FocusEndResult } from "../../../types/focus/focus";

type CompletedFocusEndResult = FocusEndResult & { outcome: "COMPLETED" };

type FocusEndState = {
  focusId: number;
  pageInput: string | null;
  isFinished: boolean | null;
  result: CompletedFocusEndResult | null;
};

const FOCUS_END_KEY = "focusEndState";

export function readFocusEndState(focusId: number | undefined): FocusEndState | null {
  const stored = sessionStorage.getItem(FOCUS_END_KEY);
  if (stored === null || focusId === undefined) return null;

  try {
    const state = JSON.parse(stored) as Partial<FocusEndState> | null;
    if (
      state === null ||
      state.focusId !== focusId ||
      !(state.pageInput === null || typeof state.pageInput === "string") ||
      !(state.isFinished === null || typeof state.isFinished === "boolean") ||
      !(state.result === null ||
        (state.result?.outcome === "COMPLETED" &&
          state.result.focusId === focusId &&
          typeof state.result.durationSec === "number" &&
          typeof state.result.bookId === "number" &&
          ["BEFORE", "READING", "FINISHED"].includes(state.result.readingStatus)))
    ) return null;

    return state as FocusEndState;
  } catch {
    return null;
  }
}

export function saveFocusEndDraft(
  focusId: number,
  draft: Pick<FocusEndState, "pageInput" | "isFinished">,
) {
  const result = readFocusEndState(focusId)?.result ?? null;
  sessionStorage.setItem(FOCUS_END_KEY, JSON.stringify({ focusId, ...draft, result }));
}

export function saveCompletedFocusEnd(result: CompletedFocusEndResult) {
  const draft = readFocusEndState(result.focusId);
  sessionStorage.setItem(FOCUS_END_KEY, JSON.stringify({
    focusId: result.focusId,
    pageInput: draft?.pageInput ?? null,
    isFinished: draft?.isFinished ?? null,
    result,
  }));
}

export function clearFocusEndState() {
  sessionStorage.removeItem(FOCUS_END_KEY);
}

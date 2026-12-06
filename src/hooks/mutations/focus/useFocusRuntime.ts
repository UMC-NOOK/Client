import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { patchFocusPause, postFocusResume } from "../../../api/focus";
import type { ActiveFocusResult, FocusStartResult } from "../../../types/focus/focus";
import { saveFocusSession } from "../../../pages/focus/utils/focusSessionStorage";
import { ACTIVE_FOCUS_QUERY_KEY, activeFocusQueryOptions } from "../../queries/focus/useActiveFocus";

export async function cacheOwnedFocus(client: QueryClient, session: FocusStartResult) {
  await client.cancelQueries({ queryKey: ACTIVE_FOCUS_QUERY_KEY });
  saveFocusSession(session);
  const { runSessionId, ...snapshot } = session;
  client.setQueryData<ActiveFocusResult>(activeFocusQueryOptions(runSessionId).queryKey, {
    runtimeVersion: 1,
    activeFocus: { ...snapshot, canContinue: true },
  });
}

export function useResumeFocus() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: ["focus", "resume"],
    mutationFn: postFocusResume,
    onSuccess: (session) => cacheOwnedFocus(client, session),
  });
}

export function usePauseFocus() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: ["focus", "pause"],
    mutationFn: patchFocusPause,
    onSuccess: (session) => cacheOwnedFocus(client, session),
  });
}

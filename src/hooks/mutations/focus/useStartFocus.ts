import { useMutation, useQueryClient } from "@tanstack/react-query";

import { postFocusStart } from "../../../api/focus";
import type { FocusStartRequest } from "../../../types/focus/focus";
import { ACTIVE_FOCUS_QUERY_KEY } from "../../queries/focus/useActiveFocus";

export function useStartFocus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["focus", "start"],
    mutationFn: (data: FocusStartRequest) => postFocusStart(data),
    onSuccess: async (session) => {
      await queryClient.cancelQueries({ queryKey: ACTIVE_FOCUS_QUERY_KEY });
      queryClient.setQueryData(ACTIVE_FOCUS_QUERY_KEY, {
        activeFocus: { ...session, elapsedSec: 0, expired: false },
      });
    },
  });
}

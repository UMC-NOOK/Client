import { useMutation, useQueryClient } from "@tanstack/react-query";

import { postFocusStart } from "../../../api/focus";
import type { FocusStartRequest } from "../../../types/focus/focus";
import { cacheOwnedFocus } from "./useFocusRuntime";

export function useStartFocus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["focus", "start"],
    mutationFn: (data: FocusStartRequest) => postFocusStart(data),
    onSuccess: (session) => cacheOwnedFocus(queryClient, session),
  });
}

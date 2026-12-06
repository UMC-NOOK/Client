import { queryOptions, useQuery } from "@tanstack/react-query";

import { getActiveFocus } from "../../../api/focus";
import { readFocusSession } from "../../../pages/focus/utils/focusSessionStorage";

export const ACTIVE_FOCUS_QUERY_KEY = ["focus", "active"] as const;

export function activeFocusQueryOptions(runSessionId = readFocusSession()?.runSessionId) {
  return queryOptions({
    queryKey: [...ACTIVE_FOCUS_QUERY_KEY, runSessionId ?? null],
    queryFn: ({ signal }) => getActiveFocus(signal, runSessionId),
    staleTime: 0,
    // 앱 공통 설정은 창 복귀 시 재조회를 끄지만, 포커스는 다른 기기 종료를 확인해야 한다.
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchOnMount: "always",
  });
}

export function useActiveFocus(enabled: boolean, poll = enabled) {
  return useQuery({
    ...activeFocusQueryOptions(),
    enabled,
    refetchInterval: enabled && poll ? 15_000 : false,
    refetchIntervalInBackground: false,
  });
}

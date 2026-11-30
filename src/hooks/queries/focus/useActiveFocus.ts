import { queryOptions, useQuery } from "@tanstack/react-query";

import { getActiveFocus } from "../../../api/focus";

export const ACTIVE_FOCUS_QUERY_KEY = ["focus", "active"] as const;

export function activeFocusQueryOptions() {
  return queryOptions({
    queryKey: ACTIVE_FOCUS_QUERY_KEY,
    queryFn: ({ signal }) => getActiveFocus(signal),
    staleTime: 0,
    // 앱 공통 설정은 창 복귀 시 재조회를 끄지만, 포커스는 다른 기기 종료를 확인해야 한다.
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchOnMount: "always",
  });
}

export function useActiveFocus(enabled: boolean) {
  return useQuery({
    ...activeFocusQueryOptions(),
    enabled,
    refetchInterval: enabled ? 15_000 : false,
    refetchIntervalInBackground: false,
  });
}

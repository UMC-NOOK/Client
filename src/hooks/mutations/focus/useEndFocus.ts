import { useMutation, useQueryClient } from "@tanstack/react-query";

import { postFocusEnd } from "../../../api/focus";
import type {
  ActiveFocusResult,
  FocusEndRequest,
} from "../../../types/focus/focus";
import { ACTIVE_FOCUS_QUERY_KEY } from "../../queries/focus/useActiveFocus";
import { saveCompletedFocusEnd } from "../../../pages/focus/utils/focusEndStorage";
import { readFocusSession } from "../../../pages/focus/utils/focusSessionStorage";

export function useEndFocus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["focus", "end"],
    mutationFn: (data: FocusEndRequest) => postFocusEnd(data),
    onSuccess: async (result, { focusId }) => {
      if (result.outcome === "COMPLETED" && readFocusSession()?.focusId === focusId) {
        // 상태 보정 재시도 중에는 서버의 종료 상태를 다른 기기 종료로 오인하지 않는다.
        saveCompletedFocusEnd({ ...result, outcome: "COMPLETED" });
      }
      // 종료 전 시작한 조회가 뒤늦게 도착해 활성 상태를 되살리지 않도록 취소한다.
      await queryClient.cancelQueries({ queryKey: ACTIVE_FOCUS_QUERY_KEY });
      queryClient.setQueriesData<ActiveFocusResult>(
        { queryKey: ACTIVE_FOCUS_QUERY_KEY },
        (current) =>
          current?.activeFocus?.focusId === focusId
            ? { runtimeVersion: 1, activeFocus: null }
            : current,
      );

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ACTIVE_FOCUS_QUERY_KEY,
          refetchType: "none",
        }),
        queryClient.invalidateQueries({
          queryKey: ["focus", "home"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["focus", "libraryBooks"],
        }),
        queryClient.invalidateQueries({ queryKey: ["library", "statusBooks"] }),
        queryClient.invalidateQueries({ queryKey: ["library", "statusCounts"] }),
        queryClient.invalidateQueries({ queryKey: ["libraryBooks"] }),
        queryClient.invalidateQueries({
          queryKey: ["bookDetail", "bookId", result.bookId],
        }),
        queryClient.invalidateQueries({
          queryKey: ["bookTimeline"],
        }),
      ]);
    },
  });
}

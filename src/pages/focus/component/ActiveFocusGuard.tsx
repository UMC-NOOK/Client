import { useIsMutating } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";

import { useActiveFocus } from "../../../hooks/queries/focus/useActiveFocus";
import { readFocusEndState } from "../utils/focusEndStorage";
import { clearFocusSession, readFocusSession } from "../utils/focusSessionStorage";
import { clearFocusSessionTimer } from "../utils/focusSessionTimer";
import FocusConfirmModal from "./FocusConfirmModal";

export default function ActiveFocusGuard() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const session = readFocusSession();
  const hasAccessToken = localStorage.getItem("accessToken") !== null;
  const isPublicPath = pathname === "/login" || pathname.includes("oauth") || pathname === "/kakao/callback";
  const hasActiveSession = session !== null && hasAccessToken && !isPublicPath;
  const isMutating = useIsMutating({ mutationKey: ["focus"] }) > 0;
  const hasCompletedEnd = readFocusEndState(session?.focusId)?.result != null;
  const activeQuery = useActiveFocus(hasActiveSession && !isMutating && !hasCompletedEnd);

  if (!hasActiveSession) return <Outlet />;

  const recordCreatePath = `/report/${session.bookId}/create`;
  const isAllowedPath =
    pathname === "/focus/session" || pathname === recordCreatePath;

  const endedElsewhere =
    activeQuery.isSuccess &&
    activeQuery.data.activeFocus?.focusId !== session.focusId &&
    !isMutating &&
    !hasCompletedEnd;

  // 기록 작성 중인 내용은 유지하고, 포커스 진행 화면으로 돌아왔을 때 종료를 안내한다.
  if (endedElsewhere && pathname !== recordCreatePath) {
    return (
      <FocusConfirmModal
        title="진행하던 포커스가 종료되었어요."
        description="다른 탭/기기에서 종료되었거나 새 포커스가 시작됐어요."
        rightLabel="확인"
        onConfirm={() => {
          clearFocusSession();
          clearFocusSessionTimer();
          navigate("/focus", { replace: true });
        }}
      />
    );
  }

  if (!isAllowedPath) {
    return <Navigate to="/focus/session" replace />;
  }

  return <Outlet />;
}

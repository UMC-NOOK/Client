import { useState } from "react";
import { useIsMutating } from "@tanstack/react-query";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";

import Solid from "../../../components/action/Button/Solid";
import { useActiveFocus } from "../../../hooks/queries/focus/useActiveFocus";
import { readFocusEndState } from "../utils/focusEndStorage";
import { clearFocusSession, readFocusSession } from "../utils/focusSessionStorage";
import FocusConfirmModal from "./FocusConfirmModal";
import FocusRecoveryModal from "./FocusRecoveryModal";

function AuthenticatedActiveFocusGuard() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const session = readFocusSession();
  const isMutating = useIsMutating({ mutationKey: ["focus"] }) > 0;
  const hasCompletedEnd = readFocusEndState(session?.focusId)?.result != null;
  const [entry, setEntry] = useState<{ checked: boolean; focusId: number | null }>({
    checked: session !== null, focusId: null,
  });
  const activeQuery = useActiveFocus(
    !isMutating && !hasCompletedEnd,
    session !== null || entry.focusId !== null,
  );

  // 진입 시 한 번 안내한다. 이후 시작 버튼에서는 별도로 최신 상태를 확인한다.
  // 렌더 중 조건부 조정으로 다른 화면이 보이기 전에 안내를 결정한다.
  if (!entry.checked && activeQuery.isSuccess && !isMutating) {
    setEntry({ checked: true, focusId: session ? null : activeQuery.data.activeFocus?.focusId ?? null });
  }
  if (entry.focusId !== null && activeQuery.isSuccess && !isMutating && activeQuery.data.activeFocus === null) {
    setEntry({ checked: true, focusId: null });
  }

  const active = activeQuery.data?.activeFocus;
  if (session) {
    const recordCreatePath = `/report/${session.bookId}/create`;
    const lostRun = activeQuery.isSuccess && !isMutating && !hasCompletedEnd &&
      (active?.focusId !== session.focusId || !active.canContinue);
    if (lostRun && pathname !== recordCreatePath) {
      const transferred = active?.focusId === session.focusId;
      return (
        <FocusConfirmModal
          title={transferred ? "다른 탭/기기에서 이어 읽고 있어요." : "진행하던 포커스가 종료되었어요."}
          description={transferred
            ? "이 화면의 진행을 마치고 포커스 홈으로 이동해요. 독서 기록은 종료하지 않아요."
            : "다른 탭/기기에서 종료되었거나 새 포커스가 시작됐어요."}
          rightLabel="확인"
          onConfirm={() => {
            clearFocusSession();
            setEntry({ checked: true, focusId: null });
            navigate("/focus", { replace: true });
          }}
        />
      );
    }
    if (!isMutating && pathname !== "/focus/session" && pathname !== recordCreatePath) {
      return <Navigate to="/focus/session" replace />;
    }
    return <Outlet key={pathname === "/focus/session" ? session.runSessionId : undefined} />;
  }

  if (entry.focusId !== null && active) {
    return (
      <FocusRecoveryModal
        focus={active}
        onChange={(next) => setEntry({ checked: true, focusId: next?.focusId ?? null })}
      />
    );
  }

  return (
    <>
      {activeQuery.isError && pathname !== "/focus/theme" && (
        <div className="mb-3 flex items-center justify-between gap-3" role="alert">
          <p className="text-body-13-r text-red-1">진행 중인 포커스를 확인하지 못했어요.</p>
          <Solid text="다시 확인" size="s" fullWidth={false} onClick={() => void activeQuery.refetch()} />
        </div>
      )}
      <Outlet />
    </>
  );
}

export default function ActiveFocusGuard() {
  const { pathname } = useLocation();
  const hasAccessToken = localStorage.getItem("accessToken") !== null;
  const isPublicPath = pathname === "/login" || pathname.includes("oauth") ||
    pathname === "/kakao/callback" || pathname.startsWith("/onboarding");
  return !hasAccessToken || isPublicPath ? <Outlet /> : <AuthenticatedActiveFocusGuard />;
}

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useEndFocus } from "../../../hooks/mutations/focus/useEndFocus";
import { useResumeFocus } from "../../../hooks/mutations/focus/useFocusRuntime";
import { activeFocusQueryOptions } from "../../../hooks/queries/focus/useActiveFocus";
import type { ActiveFocus } from "../../../types/focus/focus";
import { clearFocusSession } from "../utils/focusSessionStorage";
import { trackEvent } from "../../../utils/analytics";
import FocusConfirmModal from "./FocusConfirmModal";

type Props = {
  focus: ActiveFocus;
  onChange: (focus: ActiveFocus | null) => void;
  onStartNew?: () => Promise<void>;
  onBeforeNavigate?: () => void;
  blockNavigation?: boolean;
};

export default function FocusRecoveryModal({
  focus, onChange, onStartNew, onBeforeNavigate, blockNavigation = true,
}: Props) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { mutateAsync: resume } = useResumeFocus();
  const { mutateAsync: end } = useEndFocus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const locked = useRef(false);
  const allowNavigation = useRef(false);

  function prepareNavigation() {
    allowNavigation.current = true;
    onBeforeNavigate?.();
  }

  async function act(action: "resume" | "end" | "start") {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const { activeFocus: latest } = await client.fetchQuery(activeFocusQueryOptions());
      if (!latest) {
        onChange(null);
        return;
      }
      if (latest.focusId !== focus.focusId || latest.stateVersion !== focus.stateVersion || latest.expired !== focus.expired) {
        onChange(latest);
        setError("포커스 상태가 변경됐어요. 내용을 확인하고 다시 선택해주세요.");
        return;
      }
      if (action === "start") {
        await onStartNew?.();
      } else if (action === "resume") {
        await resume({ focusId: latest.focusId, expectedVersion: latest.stateVersion });
        prepareNavigation();
        navigate("/focus/session", { replace: true });
      } else {
        const result = await end({ focusId: latest.focusId, mode: "RECOVERY", expectedVersion: latest.stateVersion });
        if (result.outcome === "COMPLETED") trackEvent("focus_end", { duration_sec: result.durationSec });
        clearFocusSession();
        prepareNavigation();
        navigate("/focus", { replace: true, state: { focusEndOutcome: result.outcome } });
      }
    } catch {
      // 다른 기기가 먼저 권한/상태를 변경한 경우 최신 내용을 다시 보여준다.
      try {
        const { activeFocus } = await client.fetchQuery(activeFocusQueryOptions());
        onChange(activeFocus);
      } catch { /* 조회 실패도 현재 모달을 유지하고 재시도한다. */ }
      setError("처리 결과를 확인하지 못했어요. 다시 시도해주세요.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <FocusConfirmModal
      title={focus.expired ? "오래 진행 중인 포커스가 있어요." : "읽고 있던 포커스가 있어요."}
      description={focus.expired
        ? onStartNew
          ? "이전 포커스를 기록 없이 종료하고 새로 시작할게요."
          : "12시간이 지난 포커스가 있어요. 다음 포커스를 시작할 때 이전 포커스를 기록 없이 종료해요."
        : `${Math.floor(focus.readingElapsedSec / 3600)}시간 ${Math.floor(focus.readingElapsedSec % 3600 / 60)}분 읽었어요. 이어서 읽으면 이전 탭/기기의 진행 화면은 종료돼요.`}
      leftLabel="이어서 읽기"
      onCancel={focus.expired ? undefined : () => void act("resume")}
      rightLabel={focus.expired ? onStartNew ? "새로 시작" : "확인" : "여기서 종료"}
      onConfirm={() => {
        if (focus.expired && !onStartNew) onChange(null);
        else void act(focus.expired ? "start" : "end");
      }}
      busy={busy}
      errorMessage={error}
      blockNavigation={blockNavigation}
      allowNavigation={allowNavigation}
    />
  );
}

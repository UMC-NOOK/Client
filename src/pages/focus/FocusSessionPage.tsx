import { useCallback, useEffect, useRef, useState } from "react";
import { useBlocker, useNavigate } from "react-router-dom";

import pencilIcon from "../../assets/icons/pencil.svg";
import FAB from "../../components/action/Button/FAB";
import Solid from "../../components/action/Button/Solid";
import BookCover from "../../components/atomic/BookCover";
import MaskGradient from "../../components/layout/MaskGradient";
import { useEndFocus } from "../../hooks/mutations/focus/useEndFocus";
import { usePatchFocusBookStatus } from "../../hooks/mutations/focus/usePatchFocusBookStatus";
import { useGetBookDetailWithBookId } from "../../hooks/queries/bookInfo/useGetBookDetailWithBookId";
import { useLastFocusPage } from "../../hooks/queries/focus/useLastFocusPage";
import { useActiveFocus } from "../../hooks/queries/focus/useActiveFocus";
import type { FocusEndResult } from "../../types/focus/focus";
import FocusEndSheet from "./component/FocusEndSheet";
import FocusSessionBookInfo from "./component/FocusSessionBookInfo";
import { formatDurationHmsWithSpacing } from "./utils/formatDurationHms";
import {
  clearFocusSession,
  readFocusSession,
} from "./utils/focusSessionStorage";
import { findFocusTheme } from "./utils/focusThemes";
import { trackEvent } from "../../utils/analytics";
import { readStoredFocusThemeId } from "./utils/focusThemeStorage";
import { clearFocusEndState, readFocusEndState, saveFocusEndDraft } from "./utils/focusEndStorage";
import { getReadingElapsedSeconds } from "../../utils/focusRuntime";
import { usePauseFocus } from "../../hooks/mutations/focus/useFocusRuntime";

function getFocusEndErrorMessage(error: unknown) {
  if (typeof error === "object" && error !== null) {
    const response = error as {
      response?: { data?: { message?: unknown } };
    };
    if (typeof response.response?.data?.message === "string") {
      return response.response.data.message;
    }
  }

  return "포커스를 종료하지 못했어요. 다시 시도해주세요.";
}

export default function FocusSessionPage() {
  const navigate = useNavigate();
  const [session] = useState(readFocusSession);
  const [savedEndState] = useState(() => readFocusEndState(session?.focusId));
  const activeQuery = useActiveFocus(false);
  const { mutateAsync: endFocus, isPending: isEndPending } = useEndFocus();
  const { mutateAsync: pauseFocus, isPending: isPausePending } = usePauseFocus();
  const { mutateAsync: patchFocusBookStatus, isPending: isStatusPending } =
    usePatchFocusBookStatus();
  const { data: bookDetail } = useGetBookDetailWithBookId(
    session?.bookId ?? null,
    session !== null,
  );
  const { data: lastReadPage } = useLastFocusPage(bookDetail?.libraryId);

  // 테마 선택 화면과 같은 키를 읽어 마지막으로 시작한 테마 배경을 이어서 보여준다.
  const [themeId] = useState(readStoredFocusThemeId);
  const [imageError, setImageError] = useState(false);

  const active = activeQuery.data?.activeFocus;
  const snapshot = active?.focusId === session?.focusId ? active : null;
  const [now, setNow] = useState(Date.now);
  const [pageInputDraft, setPageInputDraft] = useState<string | null>(savedEndState?.pageInput ?? null);
  const [isFinishedDraft, setIsFinishedDraft] = useState<boolean | null>(savedEndState?.isFinished ?? null);
  const [completedEndResult, setCompletedEndResult] =
    useState<FocusEndResult | null>(savedEndState?.result ?? null);
  const sheetOpen = completedEndResult !== null || snapshot?.isPaused === true;
  const elapsedSeconds = completedEndResult?.durationSec ?? (snapshot
    ? getReadingElapsedSeconds(snapshot, activeQuery.dataUpdatedAt, now)
    : session?.readingElapsedSec ?? 0);
  const [submitError, setSubmitError] = useState<string>();
  const didCompleteSessionRef = useRef(false);
  const elapsedRef = useRef(elapsedSeconds);
  useEffect(() => { elapsedRef.current = elapsedSeconds; }, [elapsedSeconds]);
  useEffect(() => () => {
    if (session && !didCompleteSessionRef.current) {
      trackEvent("focus_exit", { elapsed_sec: elapsedRef.current });
    }
  }, [session]);

  // 임시 정책(PM 미확정): 완독 책으로 다시 포커스하면 종료 시트를 체크 상태로 열고,
  // 체크를 풀어 종료할 때 READING으로 되돌린다. 정책이 확정되거나 철회되면
  // 이 초기값과 handleSubmitEnd의 상태 보정 PATCH를 함께 재검토해야 한다.
  const isFinished =
    isFinishedDraft ?? bookDetail?.readingStatus === "FINISHED";
  // 마지막 포커스에서 비워 저장한 값도 그대로 복원하고, 취소한 입력은 버린다.
  const pageInput =
    pageInputDraft ??
    (typeof lastReadPage === "number" &&
    Number.isSafeInteger(lastReadPage) &&
    lastReadPage > 0
      ? String(lastReadPage)
      : "");
  const isSubmitting = isEndPending || isStatusPending || isPausePending;
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!sheetOpen || session === null) return;
    saveFocusEndDraft(session.focusId, { pageInput, isFinished });
  }, [sheetOpen, session, pageInput, isFinished]);

  // 서버가 준 실제 독서 시간을 표시용으로만 보간한다. 화면이 숨겨져도 서버 시간은 흐른다.
  useEffect(() => {
    if (!session || snapshot?.isPaused) return;
    const updateTime = () => setNow(Date.now());
    const timerId = window.setInterval(updateTime, 1000);
    window.addEventListener("pageshow", updateTime);
    document.addEventListener("visibilitychange", updateTime);
    return () => {
      window.clearInterval(timerId);
      window.removeEventListener("pageshow", updateTime);
      document.removeEventListener("visibilitychange", updateTime);
    };
  }, [session, snapshot?.isPaused]);

  const backgroundUrl = findFocusTheme(themeId)?.sessionBackgroundUrl;
  const pauseLock = useRef(false);
  const changePause = useCallback(async (isPaused: boolean) => {
    if (!session || !snapshot?.canContinue || activeQuery.isError ||
      isSubmitting || completedEndResult || pauseLock.current) return;
    pauseLock.current = true;
    setSubmitError(undefined);
    try {
      await pauseFocus({
        focusId: session.focusId, runSessionId: session.runSessionId,
        expectedVersion: snapshot.stateVersion, isPaused,
      });
      if (!isPaused) {
        clearFocusEndState();
        setPageInputDraft(null);
        setIsFinishedDraft(null);
      }
    } catch {
      setSubmitError("일시정지 상태를 변경하지 못했어요. 다시 시도해주세요.");
      await activeQuery.refetch();
    } finally {
      pauseLock.current = false;
    }
  }, [session, snapshot, activeQuery, isSubmitting, completedEndResult, pauseFocus]);
  const handleCloseSheet = useCallback(() => { void changePause(false); }, [changePause]);
  const handleOpenSheet = useCallback(() => { void changePause(true); }, [changePause]);

  const navigationBlocker = useBlocker(({ nextLocation }) => {
    const activeSession = readFocusSession();

    if (activeSession === null) return false;
    if (nextLocation.pathname === `/report/${activeSession.bookId}/create`) {
      return false;
    }

    if (sheetOpen) {
      handleCloseSheet();
    } else {
      handleOpenSheet();
    }

    return true;
  });

  useEffect(() => {
    if (navigationBlocker.state !== "blocked") return;

    const resetNavigation = navigationBlocker.reset;
    const taskId = window.setTimeout(() => {
      resetNavigation();
    }, 0);

    return () => window.clearTimeout(taskId);
  }, [navigationBlocker]);

  const handleSubmitEnd = () => {
    if (session === null || isSubmitting || submitLockRef.current ||
      (!completedEndResult && (!snapshot?.canContinue || !snapshot.isPaused || activeQuery.isError))) return;

    const page = pageInput ? Number(pageInput) : undefined;
    if (page !== undefined && !Number.isSafeInteger(page)) return;

    setSubmitError(undefined);
    submitLockRef.current = true;

    void (async () => {
      let endWasCompleted = completedEndResult !== null;

      try {
        // 종료 성공 후 상태 변경만 실패했다면 종료 요청을 반복하지 않는다.
        const endResult =
          completedEndResult ??
          (await endFocus({
            focusId: session.focusId,
            ...(page === undefined ? {} : { page }),
            isFinished,
            mode: "CURRENT_RUN",
            runSessionId: session.runSessionId,
            expectedVersion: snapshot!.stateVersion,
          }));

        if (
          endResult.outcome === "ALREADY_ENDED" ||
          endResult.outcome === "ABANDONED"
        ) {
          clearFocusSession();
          didCompleteSessionRef.current = true;
          navigate("/focus", {
            replace: true,
            state: { focusEndOutcome: endResult.outcome },
          });
          return;
        }

        if (completedEndResult === null) {
          setCompletedEndResult(endResult);
          endWasCompleted = true;
        }

        const desiredStatus = isFinished ? "FINISHED" : "READING";

        if (endResult.readingStatus !== desiredStatus) {
          await patchFocusBookStatus({
            bookId: session.bookId,
            readingStatus: desiredStatus,
          });
        }

        clearFocusSession();
        didCompleteSessionRef.current = true;
        trackEvent("focus_end", { duration_sec: endResult.durationSec });
        if (isFinished) trackEvent("book_complete");
        navigate("/focus", {
          replace: true,
          state: { focusEndOutcome: "COMPLETED" },
        });
      } catch (error) {
        if (!endWasCompleted) await activeQuery.refetch();
        setSubmitError(
          endWasCompleted
            ? "포커스는 종료했지만 독서 상태를 변경하지 못했어요. 다시 시도해주세요."
            : getFocusEndErrorMessage(error),
        );
      } finally {
        submitLockRef.current = false;
      }
    })();
  };

  if (session === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <div className="flex flex-col gap-1">
          <p className="text-body-16-b text-gray-90">
            진행 중인 포커스 정보가 없어요.
          </p>
          <p className="text-body-14-r text-gray-50">
            책을 선택하고 포커스를 시작해주세요.
          </p>
        </div>
        <Solid text="포커스 홈으로" onClick={() => navigate("/focus")} />
      </div>
    );
  }

  return (
    // AppShell의 좌우 패딩만 상쇄해 앱 전체 너비를 사용하고 상단까지 채운다.
    // 높이는 기존 main 영역과 같아서 문서 전체 높이나 다른 라우트에는 영향을 주지 않는다.
    <div className="relative -mx-4 -mt-[calc(env(safe-area-inset-top)+8px)] h-[calc(100dvh-env(safe-area-inset-bottom))] overflow-hidden bg-gradient-background">
      {backgroundUrl && !imageError && (
        <div aria-hidden className="absolute inset-0 overflow-hidden">
          <img
            src={backgroundUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            onError={() => setImageError(true)}
          />
          {/* 상단 검은 바의 원인은 오버레이가 아니라 AppShell padding 노출이었다.
              rotate 시 자동 너비가 깨졌던 이력이 있어 w-full을 명시한다. */}
          <div className="absolute left-0 top-0 h-20 w-full rotate-180">
            <MaskGradient width="full" height="full" />
          </div>
          {/* 둥근 트레이 모서리 아래로 밝은 배경이 비치지 않도록 마스크를 16px 겹친다. */}
          <div className="absolute bottom-20 left-0 h-20 w-full">
            <MaskGradient width="full" height="full" />
          </div>
        </div>
      )}
      {backgroundUrl && imageError && (
        <div className="absolute inset-0 flex items-center justify-center" aria-hidden>
          <p className="text-body-14-r text-gray-50">이미지를 불러오지 못했습니다</p>
        </div>
      )}

      <div className="absolute inset-x-0 top-49 flex flex-col items-center">
        <div className="flex flex-col items-center gap-3 py-3">
          <BookCover
            size="S"
            type="Image"
            imageUrl={bookDetail?.coverImageUrl}
          />
          <FocusSessionBookInfo
            title={session.bookTitle}
            author={session.author}
          />
        </div>
        <p className="w-56 text-center text-title-40-b tabular-nums text-gray-90">
          {formatDurationHmsWithSpacing(elapsedSeconds)}
        </p>
        {(activeQuery.isError || (!sheetOpen && submitError)) && !completedEndResult && (
          <div className="mt-3 flex flex-col items-center gap-2 px-4">
            <p role="alert" className="text-center text-body-13-r text-red-1">
              {submitError ?? "진행 상태를 확인하지 못했어요."}
            </p>
            <Solid text="다시 확인" size="s" fullWidth={false} onClick={() => void activeQuery.refetch()} />
          </div>
        )}
      </div>

      {/* 이 바깥 wrapper엔 좌우 padding을 주지 않는다 — wrapper에 padding을 걸면 트레이의
          w-full이 그 padding만큼 좁아진 영역 기준 100%가 돼서 화면 끝까지 안 채워진다.
          여백이 필요한 요소(연필 버튼)에만 개별로 px-4를 준다. */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4">
        <div className="flex items-center justify-end px-4">
          <FAB
            aria-label="기록 작성"
            size="l"
            variant="dark"
            icon={<img src={pencilIcon} alt="" className="h-6 w-6" />}
            onClick={() =>
              navigate(`/report/${session.bookId}/create`, {
                state: { bookTitle: session.bookTitle, bookId: session.bookId },
              })
            }
          />
        </div>

        <div className="w-full rounded-t-2xl bg-gray-15 px-4 pt-4 pb-8">
          <Solid
            text={isPausePending ? "일시정지 중..." : "포커스 종료하기"}
            disabled={isSubmitting || !snapshot?.canContinue || activeQuery.isError}
            variant="secondary"
            onClick={handleOpenSheet}
          />
        </div>
      </div>

      <FocusEndSheet
        open={sheetOpen}
        elapsedSeconds={elapsedSeconds}
        pageInput={pageInput}
        isFinished={isFinished}
        isSubmitting={isSubmitting}
        isSyncUnavailable={!completedEndResult && (activeQuery.isError || !snapshot?.canContinue)}
        isEndCompleted={completedEndResult !== null}
        submitError={submitError}
        onPageInputChange={setPageInputDraft}
        onFinishedChange={setIsFinishedDraft}
        onClose={handleCloseSheet}
        onSubmit={handleSubmitEnd}
      />
    </div>
  );
}

import axios from "axios";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useNavigate, useSearchParams } from "react-router-dom";

import closeIcon from "../../assets/icons/close.svg";
import Solid from "../../components/action/Button/Solid";
import Theme from "../../components/atomic/Theme";
import SectionHeader from "../../components/content/InformationText/SectionHeader";
import MaskGradient from "../../components/layout/MaskGradient";
import TopNavigation from "../../components/navigation/topnavigation/TopNavigation";
import { useStartFocus } from "../../hooks/mutations/focus/useStartFocus";
import { activeFocusQueryOptions } from "../../hooks/queries/focus/useActiveFocus";
import type { ActiveFocus } from "../../types/focus/focus";
import FocusRecoveryModal from "./component/FocusRecoveryModal";
import {
  findFocusTheme,
  FOCUS_THEMES,
  type FocusThemeId,
} from "./utils/focusThemes";
import {
  readStoredFocusThemeId,
  saveStoredFocusThemeId,
} from "./utils/focusThemeStorage";
import { trackEvent } from "../../utils/analytics";

function getThemeAnalyticsName(themeId: FocusThemeId | null) {
  if (themeId === 1) return "grass";
  if (themeId === 2) return "space";
  return "library";
}

function parseBookId(value: string | null) {
  if (value === null || !/^\d+$/.test(value)) return null;

  const bookId = Number(value);
  return Number.isSafeInteger(bookId) && bookId > 0 ? bookId : null;
}

function isFocusStartConflict(error: unknown) {
  if (axios.isAxiosError(error)) {
    const responseData = error.response?.data;
    const errorCode =
      typeof responseData === "object" && responseData !== null
        ? (responseData as { code?: unknown }).code
        : undefined;

    if (errorCode === "FOCUS-001") {
      return true;
    }
  }

  return false;
}

export default function FocusThemePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const bookId = parseBookId(searchParams.get("bookId"));
  const queryClient = useQueryClient();
  const {
    mutateAsync: startFocus,
    isPending: isStartPending,
  } = useStartFocus();
  const [candidate, setCandidate] = useState<ActiveFocus | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const actionLockRef = useRef(false);
  const allowNavigationRef = useRef(false);
  const isBusy = isChecking || isStartPending;
  const blocker = useBlocker(() => !allowNavigationRef.current && (isBusy || candidate !== null));

  useEffect(() => {
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);

  // 최근 선택한 테마를 로컬(localStorage)에서 읽어와 기본 선택한다. 서버에는 저장하지 않는다.
  const [selectedThemeId, setSelectedThemeId] = useState<FocusThemeId | null>(
    readStoredFocusThemeId,
  );
  const [imageError, setImageError] = useState(false);

  const selectTheme = useCallback((themeId: FocusThemeId | null) => {
    if (isBusy) return;
    setSelectedThemeId(themeId);
    setImageError(false);
  }, [isBusy]);

  const selectedOption = useMemo(
    () =>
      findFocusTheme(selectedThemeId),
    [selectedThemeId],
  );

  async function createSession(selectedBookId: number) {
    // mutation 성공 시 전역 guard가 진행 화면을 복원하므로 테마를 먼저 저장한다.
    saveStoredFocusThemeId(selectedThemeId);
    await startFocus({ bookId: selectedBookId });
    trackEvent("focus_start", { theme: getThemeAnalyticsName(selectedThemeId) });
    allowNavigationRef.current = true;
    navigate("/focus/session");
  }

  async function runAction(action: () => Promise<void>, failureMessage: string) {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setIsChecking(true);
    setActionError(undefined);
    try {
      await action();
    } catch (error) {
      if (isFocusStartConflict(error)) {
        try {
          const { activeFocus } = await queryClient.fetchQuery(activeFocusQueryOptions());
          setCandidate(activeFocus);
          if (!activeFocus) setActionError("진행 상태가 변경됐어요. 다시 시작해주세요.");
        } catch {
          setActionError("포커스 상태를 확인하지 못했어요. 다시 시도해주세요.");
        }
      } else {
        setActionError(failureMessage);
      }
    } finally {
      actionLockRef.current = false;
      setIsChecking(false);
    }
  }

  const handleStart = () => {
    if (bookId === null) return;
    void runAction(async () => {
      const { activeFocus } = await queryClient.fetchQuery(activeFocusQueryOptions());
      if (activeFocus) {
        setCandidate(activeFocus);
        return;
      }
      await createSession(bookId);
    }, "포커스 상태를 확인하거나 시작하지 못했어요. 다시 시도해주세요.");
  };

  return (
    // AppShell의 좌우 패딩만 상쇄해 배경과 하단 트레이를 앱 전체 너비로 펼친다.
    // h-full은 부모(AppShell Outlet)가 block이라 안 먹는다. 스크롤 없이 잘리는 게 정책이라
    // min-height가 아닌 고정 높이 + overflow-hidden.
    <div className="relative -mx-4 h-[calc(100dvh-8px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-hidden">
      <div className="relative bg-navy-1 px-4">
        <TopNavigation
          left={<img src={closeIcon} alt="닫기" className="h-6 w-6" />}
          onClickLeft={() => { if (!isBusy) navigate(-1); }}
        />
      </div>

      {/* 375×812 기준에서는 기존 684px 배경 영역을 유지하고, 더 긴 viewport에서는
          세션 화면처럼 영역과 이미지를 함께 늘려 object-cover로 채운다. */}
      <div className="absolute inset-x-0 top-10 bottom-20 overflow-hidden">
        {selectedOption && !imageError && (
          <div aria-hidden>
            <img
              src={selectedOption.selectBackgroundUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
              onError={() => setImageError(true)}
            />
            {/* MaskGradient는 width/height prop을 동적 조립해 Tailwind가 못 읽는다(design-system-in-code.md) — 높이는 이 래퍼가 담당 */}
            <div className="absolute inset-x-0 top-0 h-33 rotate-180">
              <MaskGradient width="full" height="full" />
            </div>
            <div className="absolute inset-x-0 bottom-0 h-33">
              <MaskGradient width="full" height="full" />
            </div>
          </div>
        )}

        {selectedOption && imageError && (
          // TODO: 디자인팀 미확정 임시 처리(텍스트 대체) — 정식 에러 화면 스펙 나오면 교체
          <div className="absolute inset-0 flex items-center justify-center" aria-hidden>
            <p className="text-body-14-r text-gray-50">이미지를 불러오지 못했습니다</p>
          </div>
        )}

        <div className="absolute inset-x-0 top-10 px-4">
          <SectionHeader size="20" top="포커스 테마를 선택해주세요." />
          {bookId === null && (
            <p className="mt-3 text-body-14-r text-gray-50">
              선택한 책 정보를 확인할 수 없어요. 이전 화면에서 다시 선택해주세요.
            </p>
          )}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-5">
        {selectedThemeId !== null && (
          <Solid
            text="테마 해제하기"
            variant="secondary"
            size="s"
            fullWidth={false}
            onClick={() => selectTheme(null)}
          />
        )}

        <div className="flex w-full items-center justify-center gap-4 px-12">
          {FOCUS_THEMES.map((option) => (
            <Theme
              key={option.themeId}
              imageUrl={option.thumbnailUrl}
              select={option.themeId === selectedThemeId}
              onClick={() => selectTheme(option.themeId)}
            />
          ))}
        </div>

        <div className="w-full rounded-t-2xl bg-gray-15 px-4 pt-4 pb-8">
          {actionError && candidate === null && (
            <p role="alert" className="mb-3 text-center text-body-14-r text-red-1">
              {actionError}
            </p>
          )}
          <Solid
            text={isBusy ? "포커스 확인 중..." : "포커스 시작하기"}
            variant={bookId === null || isBusy ? "disabled" : "primary"}
            onClick={handleStart}
            disabled={bookId === null || isBusy}
          />
        </div>
      </div>
      {candidate && (
        <FocusRecoveryModal
          focus={candidate}
          onChange={setCandidate}
          onStartNew={bookId === null ? undefined : () => createSession(bookId)}
          onBeforeNavigate={() => { allowNavigationRef.current = true; }}
          blockNavigation={false}
        />
      )}
    </div>
  );
}

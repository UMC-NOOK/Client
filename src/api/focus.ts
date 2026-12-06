import { api } from "./axios";
import { getBookTimelineAll, getBookTimelineAllDetail } from "./history";
import type BaseApiResponse from "../types/BaseApiResponse";
import type {
  ActiveFocusResult,
  FocusBookStatus,
  FocusEndRequest,
  FocusEndResult,
  FocusHomeResult,
  FocusLibraryBooksResult,
  FocusLibrarySort,
  FocusStartRequest,
  FocusStartResult,
  FocusResumeRequest,
  FocusPauseRequest,
} from "../types/focus/focus";

import { isFocusSnapshot, isOwnedFocus } from "../utils/focusRuntime";

const FOCUS_BASE = "/api/v1/focuses";
const LIBRARY_BOOKS_ENDPOINT = "/api/v1/library/books";

// 미확정 제안 계약: FOCUS_RUNTIME_API.md. 구 계약을 새 권한 응답으로 간주하지 않는다.
export async function getActiveFocus(
  signal?: AbortSignal,
  runSessionId?: string,
): Promise<ActiveFocusResult> {
  const response = await api.get<BaseApiResponse<ActiveFocusResult>>(
    `${FOCUS_BASE}/active`,
    { signal, headers: runSessionId ? { "X-Focus-Run-Session-Id": runSessionId } : undefined },
  );
  const result = response.data?.result;
  const active = result?.activeFocus;
  if (!response.data?.isSuccess || result?.runtimeVersion !== 1 ||
    !(active === null || (isFocusSnapshot(active) && typeof active.canContinue === "boolean"))) {
    throw new Error("포커스 동기화 응답을 확인하지 못했어요. 다시 시도해주세요.");
  }
  return result;
}

function requireOwnedFocus(response: BaseApiResponse<FocusStartResult>): FocusStartResult {
  if (!response.isSuccess || !isOwnedFocus(response.result)) {
    throw new Error("포커스 진행 정보를 확인하지 못했어요. 다시 확인해주세요.");
  }
  return response.result;
}

export async function postFocusResume(data: FocusResumeRequest): Promise<FocusStartResult> {
  const response = await api.post<BaseApiResponse<FocusStartResult>>(`${FOCUS_BASE}/resume`, data);
  const result = requireOwnedFocus(response.data);
  if (result.focusId !== data.focusId || result.isPaused) {
    throw new Error("이어서 읽기 결과가 요청과 다릅니다.");
  }
  return result;
}

export async function patchFocusPause(data: FocusPauseRequest): Promise<FocusStartResult> {
  const { focusId, ...body } = data;
  const response = await api.patch<BaseApiResponse<FocusStartResult>>(`${FOCUS_BASE}/${focusId}/pause`, body);
  const result = requireOwnedFocus(response.data);
  if (result.focusId !== focusId || result.runSessionId !== data.runSessionId || result.isPaused !== data.isPaused) {
    throw new Error("일시정지 결과가 요청과 다릅니다.");
  }
  return result;
}

export async function getLastFocusPage(libraryId: number): Promise<number | null> {
  let cursor: string | null = null;

  // 서재 요약의 page는 미입력 종료 시 이전 값을 유지하므로 마지막 포커스 원본을 읽는다.
  do {
    const timeline = await getBookTimelineAll(libraryId, cursor);
    const lastFocus = timeline.dateGroups
      .flatMap((group) => group.items)
      .find((item) => item.type === "FOCUS");

    if (lastFocus) {
      const result = await getBookTimelineAllDetail(libraryId, lastFocus.timelineId);
      if (result.type !== "FOCUS") {
        throw new Error("포커스 타임라인 상세 응답이 아닙니다.");
      }
      return result.detail.page;
    }

    cursor = timeline.hasNext ? timeline.nextCursor : null;
  } while (cursor !== null);

  return null;
}

export async function getFocusHome(params: {
  status: FocusBookStatus;
  cursor?: number;
  size?: number;
}): Promise<FocusHomeResult> {
  const response = await api.get<BaseApiResponse<FocusHomeResult>>(
    `${FOCUS_BASE}/home`,
    { params },
  );

  if (response.data?.result === undefined) {
    throw new Error("응답 result가 없습니다: /api/v1/focuses/home");
  }

  return response.data.result;
}

// 포커스 도서 선택 화면 목록/정렬 조회. report 도메인의 getLibraryBooks(record.ts)는
// 서버 enum과 어긋난 SortOption을 쓰고 있어 재사용하지 않는다.
export async function getFocusLibraryBooks(params: {
  sort: FocusLibrarySort;
  cursor?: string;
  size?: number;
}): Promise<FocusLibraryBooksResult> {
  const response = await api.get<BaseApiResponse<FocusLibraryBooksResult>>(
    LIBRARY_BOOKS_ENDPOINT,
    { params },
  );

  if (response.data?.result === undefined) {
    throw new Error(`응답 result가 없습니다: ${LIBRARY_BOOKS_ENDPOINT}`);
  }

  return response.data.result;
}

export async function postFocusStart(
  data: FocusStartRequest,
): Promise<FocusStartResult> {
  const response = await api.post<BaseApiResponse<FocusStartResult>>(
    `${FOCUS_BASE}/start`,
    data,
  );

  const result = requireOwnedFocus(response.data);
  if (result.bookId !== data.bookId) throw new Error("시작한 포커스의 책이 요청과 다릅니다.");
  return result;
}

export async function postFocusEnd(data: FocusEndRequest): Promise<FocusEndResult> {
  const response = await api.post<BaseApiResponse<FocusEndResult>>(`${FOCUS_BASE}/end`, data);
  const result = response.data?.result;
  if (!response.data?.isSuccess || !result ||
    !["COMPLETED", "ALREADY_ENDED", "ABANDONED"].includes(result.outcome) ||
    result.focusId !== data.focusId ||
    !Number.isSafeInteger(result.bookId) || result.bookId <= 0 ||
    !["BEFORE", "READING", "FINISHED"].includes(result.readingStatus) ||
    (result.outcome === "ABANDONED"
      ? result.durationSec !== null || result.endedAt !== null || result.durationText !== null
      : !Number.isFinite(result.durationSec) || result.durationSec < 0 || typeof result.endedAt !== "string")) {
    throw new Error("포커스 종료 결과를 확인하지 못했어요. 다시 확인해주세요.");
  }
  return result;
}

export async function deleteFocusRecord(focusId: number): Promise<void> {
  await api.delete(`${FOCUS_BASE}/${focusId}`);
}

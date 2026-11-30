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
} from "../types/focus/focus";

const FOCUS_BASE = "/api/v1/focuses";
const LIBRARY_BOOKS_ENDPOINT = "/api/v1/library/books";

export async function getActiveFocus(
  signal?: AbortSignal,
): Promise<ActiveFocusResult> {
  const response = await api.get<BaseApiResponse<ActiveFocusResult>>(
    `${FOCUS_BASE}/active`,
    { signal },
  );

  const result = response.data?.result;
  if (!response.data?.isSuccess || result == null || typeof result !== "object" || !("activeFocus" in result)) {
    throw new Error("진행 중 포커스 응답이 올바르지 않습니다.");
  }
  const active = result.activeFocus;
  if (active !== null && (
    typeof active !== "object" ||
    !Number.isSafeInteger(active.focusId) || active.focusId <= 0 ||
    !Number.isSafeInteger(active.bookId) || active.bookId <= 0 ||
    typeof active.bookTitle !== "string" || typeof active.author !== "string" ||
    typeof active.startedAt !== "string" || typeof active.expired !== "boolean" ||
    !Number.isFinite(active.elapsedSec) || active.elapsedSec < 0
  )) {
    throw new Error("진행 중 포커스 응답이 올바르지 않습니다.");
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

  if (response.data?.result === undefined) {
    throw new Error("응답 result가 없습니다: /api/v1/focuses/start");
  }

  return response.data.result;
}

export async function postFocusEnd(
  data: FocusEndRequest,
): Promise<FocusEndResult> {
  type LegacyFocusEndResult = Omit<
    Extract<FocusEndResult, { outcome: "COMPLETED" | "ALREADY_ENDED" }>,
    "outcome"
  >;
  const response = await api.post<BaseApiResponse<FocusEndResult | LegacyFocusEndResult>>(
    `${FOCUS_BASE}/end`,
    data,
  );

  if (response.data?.result === undefined) {
    throw new Error("응답 result가 없습니다: /api/v1/focuses/end");
  }

  const result = response.data.result;
  // 신규 계약 배포 전 정상 종료 응답도 기존 동작을 유지한다.
  return "outcome" in result ? result : { ...result, outcome: "COMPLETED" };
}

export async function deleteFocusRecord(focusId: number): Promise<void> {
  await api.delete(`${FOCUS_BASE}/${focusId}`);
}

import type { BookStatusType } from "../libraryInfo/library";

export type FocusBookStatus = BookStatusType;

export type FocusHomeBookItem = {
  bookId: number;
  title: string;
  author: string;
  coverUrl: string;
  todayFocusTime: string;
};

export type FocusHomeResult = {
  todayFocusTime: string;
  readingStatus: FocusBookStatus;
  books: {
    items: FocusHomeBookItem[];
    nextCursor: number | null;
    hasNext: boolean;
  };
};

// GET /api/v1/library/books의 실제 sort enum. report 도메인의 SortOption과는 값이 다르므로 공유하지 않는다.
export type FocusLibrarySort =
  | "RECENT_FOCUSED"
  | "RECORD_COUNT_DESC"
  | "RECORD_COUNT_ASC"
  | "ALPHABETICAL";

export type FocusLibraryListItem = {
  bookId: number;
  title: string;
  author: string;
  coverUrl: string;
  readingStatus: FocusBookStatus;
};

export type FocusLibraryBooksResult = {
  items: FocusLibraryListItem[];
  nextCursor: string | null; // 문자열 커서. focuses/home의 숫자 커서와 다르다
  hasNext: boolean;
};

export type FocusStartRequest = {
  bookId: number;
};

export type FocusIdentity = {
  focusId: number;
  bookId: number;
  bookTitle: string;
  author: string;
  startedAt: string;
};

// 제안 계약 v1. 확정/배포된 백엔드 계약이 아니다. FOCUS_RUNTIME_API.md 참고.
export type ActiveFocus = FocusIdentity & {
  elapsedSec: number;
  // 12시간 경과 여부이며, 종료 여부를 의미하지 않는다.
  expired: boolean;
  readingElapsedSec: number;
  isPaused: boolean;
  stateVersion: number;
  canContinue: boolean;
};

export type ActiveFocusResult = {
  runtimeVersion: 1;
  activeFocus: ActiveFocus | null;
};

export type FocusStartResult = Omit<ActiveFocus, "canContinue"> & {
  runSessionId: string;
};

export type FocusResumeRequest = {
  focusId: number;
  expectedVersion: number;
};

export type FocusPauseRequest = FocusResumeRequest & {
  runSessionId: string;
  isPaused: boolean;
};

export type FocusEndRequest = {
  focusId: number;
  expectedVersion: number;
} & ({
  mode: "CURRENT_RUN";
  runSessionId: string;
  page?: number;
  isFinished: boolean;
} | {
  mode: "RECOVERY";
});

type FocusEndResultBase = {
  focusId: number;
  bookId: number;
  startedAt: string;
  page: number | null;
  totalFocusSec: number;
  readingStatus: FocusBookStatus;
};

export type FocusEndResult = FocusEndResultBase &
  (
    | {
        outcome: "COMPLETED" | "ALREADY_ENDED";
        endedAt: string;
        durationSec: number;
        durationText: string;
      }
    | {
        outcome: "ABANDONED";
        endedAt: null;
        durationSec: null;
        durationText: null;
      }
  );

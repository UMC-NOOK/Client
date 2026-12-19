import type { ActiveFocus, FocusStartResult } from "../types/focus/focus";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonnegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isFocusSnapshot(value: unknown): value is Omit<ActiveFocus, "canContinue"> {
  return isRecord(value) &&
    Number.isSafeInteger(value.focusId) && (value.focusId as number) > 0 &&
    Number.isSafeInteger(value.bookId) && (value.bookId as number) > 0 &&
    typeof value.bookTitle === "string" && typeof value.author === "string" &&
    typeof value.startedAt === "string" && value.startedAt.length > 0 &&
    isNonnegativeNumber(value.elapsedSec) &&
    isNonnegativeNumber(value.readingElapsedSec) && value.readingElapsedSec <= value.elapsedSec &&
    typeof value.expired === "boolean" && typeof value.isPaused === "boolean" &&
    Number.isSafeInteger(value.stateVersion) && (value.stateVersion as number) >= 1;
}

export function isOwnedFocus(value: unknown): value is FocusStartResult {
  return isFocusSnapshot(value) && "runSessionId" in value &&
    typeof value.runSessionId === "string" && value.runSessionId.length > 0;
}

// 화면용 보간만 수행한다. 저장할 독서 시간은 서버가 계산한다.
export function getReadingElapsedSeconds(
  snapshot: Pick<ActiveFocus, "readingElapsedSec" | "isPaused">,
  receivedAt: number,
  now = Date.now(),
) {
  return Math.floor(snapshot.readingElapsedSec +
    (snapshot.isPaused ? 0 : Math.max(0, now - receivedAt) / 1000));
}

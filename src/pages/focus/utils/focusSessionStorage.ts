import type { FocusStartResult } from "../../../types/focus/focus";
import { clearFocusEndState } from "./focusEndStorage";

import { isOwnedFocus } from "../../../utils/focusRuntime";

const FOCUS_SESSION_KEY = "focusSession";

export function saveFocusSession(session: FocusStartResult) {
  if (readFocusSession()?.runSessionId !== session.runSessionId) clearFocusEndState();
  sessionStorage.setItem(FOCUS_SESSION_KEY, JSON.stringify(session));
  return session;
}

export function readFocusSession(): FocusStartResult | null {
  const stored = sessionStorage.getItem(FOCUS_SESSION_KEY);
  if (stored === null) return null;

  try {
    const parsed: unknown = JSON.parse(stored);
    return isOwnedFocus(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearFocusSession() {
  sessionStorage.removeItem(FOCUS_SESSION_KEY);
  clearFocusEndState();
}

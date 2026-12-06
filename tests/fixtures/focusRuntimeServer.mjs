// 제안 계약의 로컬 모의 서버. 실제 백엔드 구현/호환성을 보증하지 않는다.
export function createFocusRuntimeServer({ now = Date.now } = {}) {
  let active = null;
  let nextId = 60;
  let runNumber = 0;
  const ended = new Map();
  const requests = [];
  const reading = () => active.readingBase + (active.isPaused ? 0 : Math.max(0, now() - active.updatedAt) / 1000);
  function snapshot() {
    if (!active) return null;
    const elapsedSec = Math.floor(Math.max(0, now() - active.startedMs) / 1000);
    return {
      focusId: active.focusId, bookId: active.bookId, bookTitle: "이방인", author: "알베르 카뮈",
      startedAt: new Date(active.startedMs).toISOString(), elapsedSec,
      expired: elapsedSec >= 43200, readingElapsedSec: Math.floor(reading()),
      isPaused: active.isPaused, stateVersion: active.stateVersion,
    };
  }
  const owned = () => ({ ...snapshot(), runSessionId: active.runSessionId });
  const ok = (result) => ({ status: 200, data: { isSuccess: true, result } });
  const fail = (code) => ({ status: 409, data: { isSuccess: false, code, message: code } });
  function create(bookId = 77, elapsedSec = 0, isPaused = false) {
    active = {
      focusId: nextId++, bookId, startedMs: now() - elapsedSec * 1000,
      readingBase: elapsedSec, updatedAt: now(), isPaused, stateVersion: 1,
      runSessionId: `mock-run-${++runNumber}`,
    };
    return owned();
  }
  function finish(outcome, body = {}) {
    const snap = snapshot();
    const result = {
      focusId: snap.focusId, bookId: snap.bookId, startedAt: snap.startedAt,
      page: body.page ?? null, totalFocusSec: snap.readingElapsedSec,
      readingStatus: body.isFinished ? "FINISHED" : "READING", outcome,
      endedAt: outcome === "ABANDONED" ? null : new Date(now()).toISOString(),
      durationSec: outcome === "ABANDONED" ? null : snap.readingElapsedSec,
      durationText: outcome === "ABANDONED" ? null : `${snap.readingElapsedSec}초`,
    };
    ended.set(snap.focusId, result);
    active = null;
    return result;
  }
  function handle({ method = "GET", path, body = {}, headers = {} }) {
    requests.push({ method, path, body, headers });
    if (method === "GET" && path === "/api/v1/focuses/active") {
      const run = headers.get?.("X-Focus-Run-Session-Id") ?? headers["x-focus-run-session-id"] ?? headers["X-Focus-Run-Session-Id"];
      return ok({ runtimeVersion: 1, activeFocus: active ? { ...snapshot(), canContinue: run === active.runSessionId } : null });
    }
    if (method === "POST" && path === "/api/v1/focuses/start") {
      if (active && !snapshot().expired) return fail("FOCUS-001");
      if (active) finish("ABANDONED");
      return ok(create(body.bookId));
    }
    if (method === "POST" && path === "/api/v1/focuses/end" && ended.has(body.focusId)) {
      const result = ended.get(body.focusId);
      return ok({ ...result, outcome: result.outcome === "ABANDONED" ? "ABANDONED" : "ALREADY_ENDED" });
    }
    if (!active || (body.focusId !== undefined && body.focusId !== active.focusId)) return fail("FOCUS-STATE-CHANGED");
    const requiresRun = method === "PATCH" || body.mode === "CURRENT_RUN";
    if (requiresRun && body.runSessionId !== active.runSessionId) return fail("FOCUS-RUN-REPLACED");
    if (body.expectedVersion !== active.stateVersion) return fail("FOCUS-STATE-CHANGED");
    if (method === "POST" && path === "/api/v1/focuses/resume") {
      if (snapshot().expired) return fail("FOCUS-EXPIRED");
      active.readingBase = reading(); active.updatedAt = now(); active.isPaused = false;
      active.runSessionId = `mock-run-${++runNumber}`; active.stateVersion++;
      return ok(owned());
    }
    if (method === "PATCH" && path === `/api/v1/focuses/${active.focusId}/pause`) {
      if (active.isPaused !== body.isPaused) {
        active.readingBase = reading(); active.updatedAt = now(); active.isPaused = body.isPaused;
        active.stateVersion++;
      }
      return ok(owned());
    }
    if (method === "POST" && path === "/api/v1/focuses/end") {
      if (body.mode === "RECOVERY" && snapshot().expired) return fail("FOCUS-EXPIRED");
      return ok(finish("COMPLETED", body));
    }
    return { status: 404, data: { isSuccess: false } };
  }
  return {
    handle, requests,
    reset({ elapsedSec = 3600, isPaused = false, empty = false } = {}) {
      active = null; requests.length = 0; ended.clear();
      return empty ? null : create(77, elapsedSec, isPaused);
    },
    state: () => ({ active: active ? owned() : null, ended: [...ended.values()], requests }),
    takeover() { return handle({ method: "POST", path: "/api/v1/focuses/resume", body: { focusId: active.focusId, expectedVersion: active.stateVersion } }); },
    endElsewhere() { return active ? finish("COMPLETED") : null; },
    expire() { if (active) active.startedMs = now() - 43201 * 1000; },
  };
}

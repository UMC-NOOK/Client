import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import axios from "axios";
import { createFocusRuntimeServer } from "./fixtures/focusRuntimeServer.mjs";

const storage = () => {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key), clear: () => values.clear() };
};
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.window = new EventTarget();
let vite, api, focusApi, runtime, session, endState, hooks, queryOptions;
let clock = Date.UTC(2026, 11, 6);
const server = createFocusRuntimeServer({ now: () => clock });

before(async () => {
  vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true }, appType: "custom" });
  ({ api } = await vite.ssrLoadModule("/src/api/axios.ts"));
  focusApi = await vite.ssrLoadModule("/src/api/focus.ts");
  runtime = await vite.ssrLoadModule("/src/utils/focusRuntime.ts");
  session = await vite.ssrLoadModule("/src/pages/focus/utils/focusSessionStorage.ts");
  endState = await vite.ssrLoadModule("/src/pages/focus/utils/focusEndStorage.ts");
  queryOptions = await vite.ssrLoadModule("/src/hooks/queries/focus/useActiveFocus.ts");
  hooks = { ...await vite.ssrLoadModule("/src/hooks/mutations/focus/useFocusRuntime.ts"), ...await vite.ssrLoadModule("/src/hooks/mutations/focus/useStartFocus.ts"), ...await vite.ssrLoadModule("/src/hooks/mutations/focus/useEndFocus.ts") };
  api.defaults.adapter = async (config) => {
    const response = server.handle({ method: config.method.toUpperCase(), path: config.url, body: config.data ? JSON.parse(config.data) : {}, headers: config.headers });
    const result = { ...response, statusText: "Mock", headers: {}, config };
    if (response.status >= 400) throw new axios.AxiosError("Conflict", "ERR_BAD_REQUEST", config, null, result);
    return result;
  };
});
after(async () => { await vite?.close(); });
function mountMutations(client) {
  let mutations;
  function Probe() {
    mutations = { start: hooks.useStartFocus(), resume: hooks.useResumeFocus(), pause: hooks.usePauseFocus(), end: hooks.useEndFocus() };
    return null;
  }
  renderToString(createElement(QueryClientProvider, { client }, createElement(Probe)));
  return mutations;
}
function setup(options) {
  sessionStorage.clear();
  const current = server.reset(options);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { current, client, mutations: mountMutations(client) };
}

test("진행 중 없음과 구 계약/잘못된 응답 구분", async () => {
  setup({ empty: true });
  assert.deepEqual(await focusApi.getActiveFocus(), { runtimeVersion: 1, activeFocus: null });
  const adapter = api.defaults.adapter;
  for (const result of [{ activeFocus: null }, { runtimeVersion: 1, activeFocus: {} }]) {
    api.defaults.adapter = async (config) => ({ data: { isSuccess: true, result }, status: 200, config, headers: {} });
    await assert.rejects(focusApi.getActiveFocus());
  }
  api.defaults.adapter = adapter;
});

test("새 시작 > 저장된 진행 권한과 권한별 캐시 생성", async () => {
  const { client, mutations } = setup({ empty: true });
  const started = await mutations.start.mutateAsync({ bookId: 77 });
  assert.equal(session.readFocusSession().runSessionId, started.runSessionId);
  assert.equal(client.getQueryData(queryOptions.activeFocusQueryOptions(started.runSessionId).queryKey).activeFocus.canContinue, true);
  assert.equal((await focusApi.getActiveFocus(undefined, started.runSessionId)).activeFocus.canContinue, true);
  client.clear();
});

test("폰 > 컴 > 패드 이어 읽기 > 마지막 권한만 유효, 예전 종료/일시정지 거절", async () => {
  const { current: phone, client, mutations } = setup();
  const computer = await mutations.resume.mutateAsync({ focusId: phone.focusId, expectedVersion: phone.stateVersion });
  clock += 3600_000;
  const tablet = await mutations.resume.mutateAsync({ focusId: computer.focusId, expectedVersion: computer.stateVersion });
  assert.equal(tablet.focusId, phone.focusId);
  assert.equal(tablet.startedAt, phone.startedAt);
  assert.equal(tablet.readingElapsedSec, 7200);
  for (const old of [phone, computer]) {
    assert.equal((await focusApi.getActiveFocus(undefined, old.runSessionId)).activeFocus.canContinue, false);
    await assert.rejects(focusApi.postFocusEnd({ focusId: old.focusId, mode: "CURRENT_RUN", runSessionId: old.runSessionId, expectedVersion: old.stateVersion, isFinished: false }), (error) => error.response.data.code === "FOCUS-RUN-REPLACED");
    await assert.rejects(focusApi.patchFocusPause({ focusId: old.focusId, runSessionId: old.runSessionId, expectedVersion: old.stateVersion, isPaused: true }));
  }
  assert.equal((await focusApi.getActiveFocus(undefined, tablet.runSessionId)).activeFocus.canContinue, true);
  client.clear();
});

test("종료 시트 일시정지 > 새로고침 저장값 복원 > 다른 기기 이어 읽기 시 정지 시간 제외", async () => {
  const { current, client, mutations } = setup();
  session.saveFocusSession(current);
  const paused = await mutations.pause.mutateAsync({ focusId: current.focusId, runSessionId: current.runSessionId, expectedVersion: current.stateVersion, isPaused: true });
  clock += 300_000;
  const snapshot = (await focusApi.getActiveFocus(undefined, current.runSessionId)).activeFocus;
  assert.equal(snapshot.readingElapsedSec, 3600);
  assert.equal(snapshot.elapsedSec, 3900);
  assert.equal(session.readFocusSession().isPaused, true);
  assert.equal(runtime.getReadingElapsedSeconds(snapshot, clock - 10000, clock), 3600);
  const resumed = await mutations.resume.mutateAsync({ focusId: current.focusId, expectedVersion: paused.stateVersion });
  assert.equal(resumed.isPaused, false);
  clock += 60_000;
  assert.equal((await focusApi.getActiveFocus(undefined, resumed.runSessionId)).activeFocus.readingElapsedSec, 3660);
  client.clear();
});

test("일시정지 취소 > 재개 > 최종 독서 시간은 서버 계산, durationSec 전송 없음", async () => {
  const { current, client, mutations } = setup();
  const paused = await mutations.pause.mutateAsync({ focusId: current.focusId, runSessionId: current.runSessionId, expectedVersion: current.stateVersion, isPaused: true });
  clock += 120_000;
  const resumed = await mutations.pause.mutateAsync({ focusId: current.focusId, runSessionId: current.runSessionId, expectedVersion: paused.stateVersion, isPaused: false });
  clock += 60_000;
  const result = await mutations.end.mutateAsync({ focusId: current.focusId, mode: "CURRENT_RUN", runSessionId: current.runSessionId, expectedVersion: resumed.stateVersion, isFinished: false });
  assert.equal(result.durationSec, 3660);
  assert.equal(endState.readFocusEndState(current.focusId).result.outcome, "COMPLETED");
  assert.equal(server.requests.at(-1).body.durationSec, undefined);
  assert.equal(client.getQueryData(queryOptions.activeFocusQueryOptions(current.runSessionId).queryKey).activeFocus, null);
  client.clear();
});

test("동시 이어 읽기는 하나만 성공 > 버전 충돌 뒤 명시적 재선택 필요", async () => {
  const { current, client } = setup();
  const result = await Promise.allSettled([focusApi.postFocusResume({ focusId: current.focusId, expectedVersion: current.stateVersion }), focusApi.postFocusResume({ focusId: current.focusId, expectedVersion: current.stateVersion })]);
  assert.equal(result.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(result.filter((item) => item.status === "rejected").length, 1);
  client.clear();
});

test("복구 모달 여기서 종료 > 기존 탭 active=null > 중복 종료는 결과 유지", async () => {
  const { current, client, mutations } = setup();
  const result = await mutations.end.mutateAsync({ focusId: current.focusId, mode: "RECOVERY", expectedVersion: current.stateVersion });
  assert.equal(result.outcome, "COMPLETED");
  assert.equal((await focusApi.getActiveFocus(undefined, current.runSessionId)).activeFocus, null);
  const repeated = await mutations.end.mutateAsync({ focusId: current.focusId, mode: "CURRENT_RUN", runSessionId: current.runSessionId, expectedVersion: current.stateVersion, page: 999, isFinished: true });
  assert.equal(repeated.outcome, "ALREADY_ENDED");
  assert.equal(repeated.page, result.page);
  assert.equal(repeated.readingStatus, result.readingStatus);
  client.clear();
});

test("원래 탭의 12시간 이상 종료는 정상 기록 > 재접속 새 시작은 기존 포커스 비정상 종료", async () => {
  let { current, client, mutations } = setup({ elapsedSec: 43201 });
  let result = await mutations.end.mutateAsync({ focusId: current.focusId, mode: "CURRENT_RUN", runSessionId: current.runSessionId, expectedVersion: current.stateVersion, isFinished: false });
  assert.equal(result.durationSec, 43201); client.clear();
  ({ current, client, mutations } = setup({ elapsedSec: 43201 }));
  await assert.rejects(focusApi.postFocusResume({ focusId: current.focusId, expectedVersion: current.stateVersion }));
  const next = await mutations.start.mutateAsync({ bookId: 88 });
  assert.notEqual(next.focusId, current.focusId);
  result = await mutations.end.mutateAsync({ focusId: current.focusId, mode: "CURRENT_RUN", runSessionId: current.runSessionId, expectedVersion: current.stateVersion, isFinished: false });
  assert.equal(result.outcome, "ABANDONED"); assert.equal(result.durationSec, null);
  assert.equal(client.getQueryData(queryOptions.activeFocusQueryOptions(next.runSessionId).queryKey).activeFocus.focusId, next.focusId);
  client.clear();
});

test("표시 보간은 서버 독서 시간 기준 > 정지·음수 시간 차이·잘못된 저장값 처리", () => {
  assert.equal(runtime.getReadingElapsedSeconds({ readingElapsedSec: 120, isPaused: false }, 1000, 4500), 123);
  assert.equal(runtime.getReadingElapsedSeconds({ readingElapsedSec: 120, isPaused: false }, 1000, 0), 120);
  sessionStorage.setItem("focusSession", '{"focusId":60}');
  assert.equal(session.readFocusSession(), null);
});

test("이어서 읽기 중 새로고침용 권한 캐시 분리 > 옛 응답이 현재 권한을 덮지 않음", async () => {
  const { current, client, mutations } = setup();
  const oldKey = queryOptions.activeFocusQueryOptions(current.runSessionId).queryKey;
  client.setQueryData(oldKey, await focusApi.getActiveFocus(undefined, current.runSessionId));
  const next = await mutations.resume.mutateAsync({ focusId: current.focusId, expectedVersion: current.stateVersion });
  client.setQueryData(oldKey, await focusApi.getActiveFocus(undefined, current.runSessionId));
  const nextKey = queryOptions.activeFocusQueryOptions(next.runSessionId).queryKey;
  assert.equal(client.getQueryData(oldKey).activeFocus.canContinue, false);
  assert.equal(client.getQueryData(nextKey).activeFocus.canContinue, true);
  assert.equal(session.readFocusSession().runSessionId, next.runSessionId);
  client.clear();
});

test("일시정지는 서버 반영 후 응답 유실되어도 재조회로 복원 > 오래된 요청 재시도는 중복 가감 없음", async () => {
  const { current, client, mutations } = setup();
  const adapter = api.defaults.adapter;
  api.defaults.adapter = async (config) => {
    const response = await adapter(config);
    if (config.method === "patch") throw new Error("mock response lost");
    return response;
  };
  await assert.rejects(mutations.pause.mutateAsync({ focusId: current.focusId, runSessionId: current.runSessionId, expectedVersion: current.stateVersion, isPaused: true }));
  api.defaults.adapter = adapter;
  clock += 300_000;
  const latest = (await focusApi.getActiveFocus(undefined, current.runSessionId)).activeFocus;
  assert.equal(latest.isPaused, true); assert.equal(latest.readingElapsedSec, 3600);
  await assert.rejects(focusApi.patchFocusPause({ focusId: current.focusId, runSessionId: current.runSessionId, expectedVersion: current.stateVersion, isPaused: true }));
  const repeated = await focusApi.patchFocusPause({ focusId: current.focusId, runSessionId: current.runSessionId, expectedVersion: latest.stateVersion, isPaused: true });
  assert.equal(repeated.readingElapsedSec, 3600);
  client.clear();
});

test("활성 포커스가 남아 있는 옛 버전의 복구 종료는 현재 진행을 변경하지 않음", async () => {
  const { current, client } = setup();
  const next = await focusApi.postFocusResume({ focusId: current.focusId, expectedVersion: current.stateVersion });
  await assert.rejects(focusApi.postFocusEnd({ focusId: current.focusId, mode: "RECOVERY", expectedVersion: current.stateVersion }));
  assert.equal((await focusApi.getActiveFocus(undefined, next.runSessionId)).activeFocus.canContinue, true);
  assert.equal(server.state().ended.length, 0);
  client.clear();
});

test("종료 시트 입력 초안은 같은 진행 권한의 일시정지 갱신에서 유지 > 새 권한에서 제거", async () => {
  const { current, client, mutations } = setup();
  session.saveFocusSession(current);
  endState.saveFocusEndDraft(current.focusId, { pageInput: "72", isFinished: true });
  const paused = await mutations.pause.mutateAsync({ focusId: current.focusId, runSessionId: current.runSessionId, expectedVersion: current.stateVersion, isPaused: true });
  assert.equal(endState.readFocusEndState(current.focusId).pageInput, "72");
  await mutations.resume.mutateAsync({ focusId: current.focusId, expectedVersion: paused.stateVersion });
  assert.equal(endState.readFocusEndState(current.focusId), null);
  client.clear();
});

test("미만 조회 직후 12시간 경계를 넘은 복구 종료는 정상 기록하지 않고 재선택", async () => {
  const { current, client } = setup({ elapsedSec: 43199 });
  const snapshot = (await focusApi.getActiveFocus()).activeFocus;
  assert.equal(snapshot.expired, false);
  clock += 2000;
  await assert.rejects(focusApi.postFocusEnd({ focusId: current.focusId, mode: "RECOVERY", expectedVersion: snapshot.stateVersion }), (error) => error.response.data.code === "FOCUS-EXPIRED");
  assert.equal((await focusApi.getActiveFocus()).activeFocus.expired, true);
  assert.equal(server.state().ended.length, 0);
  client.clear();
});

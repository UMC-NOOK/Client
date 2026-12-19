// 실행: node scripts/focus-runtime-preview.mjs
// 실제 회원/백엔드에 접근하지 않는 제안 계약 UI 검증 전용 서버.
import { createServer } from "vite";
import { createFocusRuntimeServer } from "../tests/fixtures/focusRuntimeServer.mjs";

process.env.VITE_API_BASE_URL = "";
let offset = 0;
const mock = createFocusRuntimeServer({ now: () => Date.now() + offset });
let failNextPause = false;
let legacyActive = false;
const json = (res, value, status = 200) => {
  res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(value));
};
const success = (res, result) => json(res, { isSuccess: true, result });
const html = (res, value) => { res.setHeader("Content-Type", "text/html; charset=utf-8"); res.end(value); };
const vite = await createServer({
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  plugins: [{
    name: "focus-runtime-mock",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, "http://127.0.0.1:5173");
        if (url.pathname === "/__qa/start") {
          const scenario = url.searchParams.get("case") ?? "entry";
          failNextPause = false; legacyActive = scenario === "legacy";
          const owned = scenario === "join" ? null : mock.reset({
            empty: ["empty", "legacy", "start"].includes(scenario),
            elapsedSec: scenario.includes("expired") ? 43201 : 3600,
            isPaused: scenario === "paused",
          });
          const local = ["owned", "paused", "owned-expired"].includes(scenario) ? owned : null;
          const route = scenario === "start" || scenario === "expired-start" ? "/focus/theme?bookId=77" : local ? "/focus/session" : "/focus";
          html(res, `<script>localStorage.setItem('accessToken','local-mock-only');localStorage.setItem('onboardingCompleted','true');sessionStorage.clear();${local ? `sessionStorage.setItem('focusSession', ${JSON.stringify(JSON.stringify(local))});` : ""}location.replace(${JSON.stringify(route)});</script>`);
          return;
        }
        if (url.pathname === "/__qa/state") return json(res, mock.state());
        if (url.pathname === "/__qa/control") {
          html(res, '<h1>Local focus mock controls</h1><form action="/__qa/action"><button name="action" value="takeover">Take over</button><button name="action" value="end">End elsewhere</button><button name="action" value="expire">Expire</button><button name="action" value="advance">Advance 5 minutes</button><button name="action" value="fail-pause">Fail next pause</button></form><a href="/__qa/state">State</a>');
          return;
        }
        if (url.pathname === "/__qa/action") {
          const action = url.searchParams.get("action");
          if (action === "takeover") mock.takeover();
          if (action === "end") mock.endElsewhere();
          if (action === "expire") mock.expire();
          if (action === "advance") offset += 300000;
          if (action === "fail-pause") failNextPause = true;
          res.statusCode = 302; res.setHeader("Location", "/__qa/control"); res.end(); return;
        }
        if (!url.pathname.startsWith("/api/")) return next();
        let text = "";
        for await (const chunk of req) text += chunk;
        const body = text ? JSON.parse(text) : {};
        if (url.pathname === "/api/v1/auth/me") return success(res, { userId: 999999, nickname: "포커스 검증", profileImageUrl: null, onboardingCompleted: true });
        if (url.pathname === "/api/v1/focuses/active" && legacyActive) return success(res, { activeFocus: null });
        if (url.pathname.startsWith("/api/v1/focuses/") && !["/api/v1/focuses/home", "/api/v1/focuses/recent"].includes(url.pathname)) {
          if (req.method === "PATCH" && failNextPause) { failNextPause = false; return json(res, { isSuccess: false, code: "MOCK-FAIL" }, 503); }
          const response = mock.handle({ method: req.method, path: url.pathname, body, headers: req.headers });
          return json(res, response.data, response.status);
        }
        if (url.pathname === "/api/v1/focuses/home") return success(res, { todayFocusTime: "0분", readingStatus: "READING", books: { items: [], nextCursor: null, hasNext: false } });
        if (url.pathname === "/api/v1/focuses/recent") return success(res, { items: [], nextCursor: null, hasNext: false });
        if (url.pathname === "/api/v1/books/id/77") return success(res, { bookId: 77, libraryId: 900, title: "이방인", author: "알베르 카뮈", readingStatus: "READING", coverImageUrl: "", publisher: "검증용", description: "검증용" });
        if (url.pathname.includes("timeline")) return success(res, { dateGroups: [], items: [], nextCursor: null, hasNext: false });
        if (req.method === "PATCH") return success(res, {});
        return success(res, { items: [], nextCursor: null, hasNext: false });
      });
    },
  }],
});
await vite.listen();
console.log("Focus runtime mock: http://127.0.0.1:5173/__qa/start?case=entry");
console.log("Cases: empty, entry, owned, paused, start, expired, expired-start, owned-expired, legacy, join");

import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";

Object.assign(process.env, {
  APP_ORIGIN: "http://localhost:5173",
  PUBLIC_DEMO_ORIGIN: "",
  MAX_SESSIONS: "2",
  TRUST_ONE_PROXY: "false",
});
const { application } = await import("../dist/app.js");
const { publicAddress, resolverRules } = await import("../dist/services/network.js");
const { parseCommand } = await import("../dist/types/protocol.js");
const { settings } = await import("../dist/config/settings.js");
const origin = process.env.APP_ORIGIN;

test("private networks, control injection and unapproved destinations are blocked", async () => {
  for (const value of [
    "127.0.0.1",
    "10.1.2.3",
    "::1",
    "::ffff:127.0.0.1",
    "169.254.169.254",
    "168.63.129.16",
    "100.100.100.200",
    "172.16.1.2",
    "192.168.1.2",
    "fe80::1",
    "fd00::1",
  ])
    assert.equal(publicAddress(value), null);
  for (const origin of [
    "http://localhost",
    "https://localhost",
    "https://127.0.0.1",
    "https://[::1]",
    "https://user@host.test",
    "https://169.254.169.254",
    "https://host.test/other",
  ])
    await assert.rejects(resolverRules(origin));
  for (const value of [
    { type: "goto", url: "http://localhost" },
    { type: "key", key: "Control+L" },
    { type: "resize", width: 99999, height: 600 },
    { type: "click", x: -1, y: 0 },
    { type: "search", query: "a".repeat(121) },
    { type: "search", query: "bad\nquery" },
  ])
    assert.equal(parseCommand(JSON.stringify(value)), null);
  assert.deepEqual(parseCommand(JSON.stringify({ type: "search", query: "  sample  " })), { type: "search", query: "sample" });
});

async function running(t) {
  const { server, sessions } = application();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await sessions.shutdown();
    server.close();
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/browser";
  const call = (path, method = "GET", token = "", body, source = origin) =>
    fetch(base + path, {
      method,
      headers: {
        Origin: source,
        "content-type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: body && JSON.stringify(body),
      redirect: "manual",
    });
  const create = async () => {
    const r = await call("/sessions", "POST", "", { site: "demo" });
    assert.equal(r.status, 201);
    return r.json();
  };
  function connect(s, token = s.token, source = origin) {
    return new WebSocket(
      base.replace("http:", "ws:") + "/sessions/" + s.sessionId + "/stream",
      ["hub-v1", "auth." + token],
      { origin: source },
    );
  }
  return { create, call, connect, sessions, base };
}

test(
  "real sandboxed browsers, authenticated controls, isolation and teardown",
  { timeout: 45000 },
  async (t) => {
    const { create, call, connect, sessions } = await running(t);
    assert.equal((await call("/health")).status, 200);
    assert.equal(
      (await call("/sessions", "POST", "", { site: "demo" }, "https://other.test")).status,
      403,
    );
    for (const body of [
      { site: "youtube" },
      { site: "unapproved" },
      { site: "demo", url: "http://localhost" },
    ])
      assert.equal((await call("/sessions", "POST", "", body)).status, 400);
    const [a, b] = await Promise.all([create(), create()]);
    assert.notEqual(a.token, b.token);
    assert.equal(a.clientIp, null);
    assert.equal((await call("/sessions", "POST", "", { site: "demo" })).status, 503);
    const path = "/sessions/" + a.sessionId;
    assert.equal((await call(path, "GET", b.token)).status, 404);
    assert.equal((await call(path, "DELETE", b.token)).status, 404);
    assert.equal((await call(path, "GET", a.token)).status, 200);
    await assert.rejects(once(connect(a, b.token), "open"), /403/);
    await assert.rejects(once(connect(a, a.token, "https://other.test"), "open"), /403/);
    const ws = connect(a);
    const frames = [];
    ws.on("message", (data, binary) => {
      if (binary) frames.push(data);
    });
    await once(ws, "open");
    assert.equal(ws.protocol, "hub-v1");
    await assert.rejects(once(connect(a), "open"), /403/);
    const send = (cmd) => ws.send(JSON.stringify(cmd));
    const remote = sessions.authorized(a.sessionId, a.token).remote;
    const other = sessions.authorized(b.sessionId, b.token).remote;
    assert.notEqual(remote.browser, other.browser);
    const cdp = await remote.browser.newBrowserCDPSession();
    const args = (await cdp.send("Browser.getBrowserCommandLine")).arguments;
    assert(!args.includes("--no-sandbox"));
    const { page } = remote;
    const click = async (selector) => {
      const box = await page.locator(selector).boundingBox(),
        size = page.viewportSize();
      send({
        type: "click",
        x: (box.x + box.width / 2) / size.width,
        y: (box.y + box.height / 2) / size.height,
      });
    };
    await click("#add");
    await page.getByText("Clicks: 1").waitFor();
    await click("#note");
    for (const key of "hello") send({ type: "key", key });
    await page.waitForFunction(() => document.querySelector("#note").value === "hello");
    assert.equal(await other.page.locator("#note").inputValue(), "");
    await page.evaluate(() => {
      localStorage.setItem("test", "one");
      document.cookie = "test=one";
    });
    assert.deepEqual(
      await other.page.evaluate(() => [localStorage.getItem("test"), document.cookie]),
      [null, ""],
    );
    await click("header a");
    await page.waitForURL("**/demo/details");
    assert.equal((await other.state()).canBack, false);
    send({ type: "back" });
    await page.waitForURL("**/demo/");
    send({ type: "forward" });
    await page.waitForURL("**/demo/details");
    const reload = page.waitForEvent("load");
    send({ type: "refresh" });
    await reload;
    send({ type: "back" });
    await page.waitForURL("**/demo/");
    const beforeResize = frames.length;
    send({ type: "resize", width: 680, height: 420 });
    await page.waitForFunction(() => innerWidth === 680 && innerHeight === 420);
    send({ type: "scroll", delta: 320 });
    await page.waitForFunction(() => scrollY > 0);
    // The two-page navigation can return to precisely the first image. Wait
    // until Chromium has delivered the newly resized viewport.
    for (let i = 0; i < 30 && !frames.slice(beforeResize).some((f) => !f.equals(frames[0])); i++)
      await delay(100);
    assert(frames.length >= 2);
    assert.equal(frames[0].readUInt16BE(), 0xffd8);
    assert(!frames[0].equals(frames.at(-1)));
    assert.equal((await remote.state()).measurement, null);
    await assert.rejects(other.page.goto("http://127.0.0.1:4100/"), /BLOCKED/);
    const closed = once(ws, "close");
    assert.equal((await call(path, "DELETE", a.token)).status, 204);
    await closed;
    assert.equal(remote.browser.isConnected(), false);
    assert.equal((await call(path, "GET", a.token)).status, 404);
    assert(other.browser.isConnected());
  },
);

test("Middle East Eye accepts only the registered site and refuses unverified proxy routing", async (t) => {
  const { call, sessions } = await running(t);
  const calls = [];
  sessions.create = async (...args) => { calls.push(args); return null; };
  assert.equal((await call("/sessions", "POST", "", { site: "middle-east-eye" })).status, 503);
  assert.deepEqual(calls, [[false, "middle-east-eye"]]);
  const response = await call("/sessions", "POST", "", { site: "middle-east-eye", proxy: "singapore" });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "proxy_site_unsupported");
  assert.equal(calls.length, 1);
});

test("heartbeats remain available with a full control queue", { timeout: 15000 }, async (t) => {
  const { create, connect, sessions } = await running(t);
  const s = await create();
  const remote = sessions.authorized(s.sessionId, s.token).remote;
  let unblock;
  remote.input = () => new Promise((resolve) => { unblock = resolve; });
  t.after(() => unblock?.());
  const ws = connect(s);
  await once(ws, "open");
  const pong = new Promise((resolve, reject) => {
    ws.on("message", (data, binary) => {
      if (!binary && JSON.parse(data.toString()).type === "pong") resolve();
    });
    ws.once("close", (code) => reject(new Error(`closed before pong: ${code}`)));
  });
  for (let i = 0; i < 32; i++) ws.send(JSON.stringify({ type: "key", key: "a" }));
  ws.send(JSON.stringify({ type: "ping" }));
  await pong;
  const closed = once(ws, "close");
  ws.send(JSON.stringify({ type: "key", key: "b" }));
  assert.equal((await closed)[0], 1008);
});

test("reading, reconnecting and abandoned-session cleanup remain isolated", { timeout: 30000 }, async (t) => {
  const { create, call, connect, sessions } = await running(t);
  const previous = { grace: settings.reconnectGraceMs, heartbeat: settings.heartbeatMs, timeout: settings.heartbeatTimeoutMs };
  settings.reconnectGraceMs = 1500;
  settings.heartbeatMs = 150;
  settings.heartbeatTimeoutMs = 600;
  t.after(() => Object.assign(settings, { reconnectGraceMs: previous.grace, heartbeatMs: previous.heartbeat, heartbeatTimeoutMs: previous.timeout }));
  const [a, b] = await Promise.all([create(), create()]);
  const ws = connect(a), otherSocket = connect(b);
  await Promise.all([once(ws, "open"), once(otherSocket, "open")]);
  const remote = sessions.authorized(a.sessionId, a.token).remote;
  const other = sessions.authorized(b.sessionId, b.token).remote;
  await remote.page.evaluate(() => { document.cookie = "session=one"; });
  await delay(1900); // Beyond the test grace period, but a healthy reader remains connected.
  assert.equal(ws.readyState, WebSocket.OPEN);
  assert.equal((await call("/sessions/" + a.sessionId, "GET", a.token)).status, 200);
  const closed = once(ws, "close");
  ws.terminate();
  await closed;
  for (let i = 0; i < 30 && sessions.authorized(a.sessionId, a.token)?.socket; i++) await delay(20);
  assert.equal((await call("/sessions/" + a.sessionId, "GET", b.token)).status, 404);
  const resumed = connect(a);
  await once(resumed, "open");
  assert.equal(sessions.authorized(a.sessionId, a.token).remote, remote);
  assert.match(await remote.page.evaluate(() => document.cookie), /session=one/);
  assert.equal(await other.page.evaluate(() => document.cookie), "");
  const resumedClosed = once(resumed, "close");
  resumed.terminate();
  await resumedClosed;
  await delay(2200);
  assert.equal((await call("/sessions/" + a.sessionId, "GET", a.token)).status, 404);
  assert.equal(remote.browser.isConnected(), false);
  assert.equal(otherSocket.readyState, WebSocket.OPEN);
  assert.equal(other.browser.isConnected(), true);
  otherSocket.send(JSON.stringify({ type: "close" }));
});

test("unresponsive transport enters grace and explicit close releases the browser", { timeout: 15000 }, async (t) => {
  const { create, connect, sessions, base } = await running(t);
  const previous = { heartbeat: settings.heartbeatMs, timeout: settings.heartbeatTimeoutMs };
  settings.heartbeatMs = 100;
  settings.heartbeatTimeoutMs = 300;
  t.after(() => Object.assign(settings, { heartbeatMs: previous.heartbeat, heartbeatTimeoutMs: previous.timeout }));
  const s = await create();
  const remote = sessions.authorized(s.sessionId, s.token).remote;
  const stale = new WebSocket(base.replace("http:", "ws:") + "/sessions/" + s.sessionId + "/stream", ["hub-v1", "auth." + s.token], { origin, autoPong: false });
  await once(stale, "open");
  await once(stale, "close");
  for (let i = 0; i < 30 && sessions.authorized(s.sessionId, s.token)?.socket; i++) await delay(20);
  assert(sessions.authorized(s.sessionId, s.token));
  const resumed = connect(s);
  await once(resumed, "open");
  const closed = once(resumed, "close");
  resumed.send(JSON.stringify({ type: "close" }));
  await closed;
  for (let i = 0; i < 30 && remote.browser.isConnected(); i++) await delay(20);
  assert.equal(remote.browser.isConnected(), false);
  assert(!sessions.authorized(s.sessionId, s.token));
});

test("controlled origin serves the two demo documents and confirms requests without trusting client IP headers", async (t) => {
  const { base } = await running(t);
  const challenge = crypto.randomUUID();
  for (const path of ["/demo/", "/demo/details"]) {
    const response = await fetch(new URL(path, base), {
      headers: { "X-Demo-Challenge": challenge, "X-Forwarded-For": "untrusted" },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-demo-challenge"), challenge);
    assert.equal(response.headers.get("x-demo-peer"), null);
    assert.match(response.headers.get("content-security-policy"), /default-src 'none'/);
    assert.doesNotMatch(await response.text(), /type=["']password/);
  }
});

test("creation rate limit remains enforced", async (t) => {
  const { call } = await running(t);
  for (let i = 0; i < 8; i++)
    assert.equal((await call("/sessions", "POST", "", { site: "unknown" })).status, 400);
  assert.equal((await call("/sessions", "POST", "", { site: "demo" })).status, 429);
});

test("only a server configured proxy and a verified public Singapore result are allowed", async (t) => {
  const { proxyOptions, singaporeAddress } = await import("../dist/services/singapore.js");
  const env = {
    IPINFO_TOKEN: "test-only",
    HTTPS_PROXY: "http://user:pass%40word@127.0.0.1:9001",
    NO_PROXY: "localhost,127.0.0.1",
  };
  const { proxy } = await proxyOptions(env);
  assert.equal(proxy.server, "http://127.0.0.1:9001");
  assert.equal(proxy.password, "pass@word");
  const tls = await proxyOptions({ ...env, HTTPS_PROXY: "https://user:pass@1.1.1.1:8388" });
  assert.equal(tls.proxy.server, "https://1.1.1.1:8388");
  assert.equal(tls.rules, "EXCLUDE 1.1.1.1, MAP * ~NOTFOUND");
  for (const overrides of [
    { HTTPS_PROXY: "http://user:password@example.test:8388" },
    { HTTPS_PROXY: "https://example.test:8388" },
    { HTTP_PROXY: "http://another.test" },
    { NO_PROXY: "*" },
    { NO_PROXY: "api.ipinfo.io" },
    { IPINFO_TOKEN: "" },
  ])
    await assert.rejects(proxyOptions({ ...env, ...overrides }), { code: "proxy_config" });
  for (const data of [
    null,
    { ip: "127.0.0.1", country_code: "SG" },
    { ip: "1.1.1.1", country_code: "US" },
    { ip: "8.8.8.8", country_code: "SG" },
    { ip: "1.1.1.1", country_code: "SG", bogon: true },
  ])
    assert.throws(() => singaporeAddress(data, "1.1.1.1"));
  assert.equal(singaporeAddress({ ip: "1.1.1.1", country_code: "SG" }, "1.1.1.1"), "1.1.1.1");
  const { call } = await running(t);
  for (const proxy of ["http://localhost:3000", true, { server: "https://proxy.test" }]) {
    const result = await call("/sessions", "POST", "", { site: "demo", proxy });
    assert.equal(result.status, 400);
  }
});

test(
  "real Chromium uses authenticated CONNECT and refuses a session when the tunnel fails",
  { timeout: 25000 },
  async (t) => {
    const { createServer } = await import("node:http");
    const proxy = createServer();
    const destinations = [];
    let authenticated = false;
    proxy.on("connect", (req, socket) => {
      destinations.push(req.url);
      if (!req.headers["proxy-authorization"]) {
        socket.end(
          'HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="AI Hub"\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
        );
      } else {
        authenticated =
          req.headers["proxy-authorization"] ===
          "Basic " + Buffer.from("test:only").toString("base64");
        socket.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n");
      }
    });
    proxy.listen(0, "127.0.0.1");
    await once(proxy, "listening");
    const saved = { ...process.env };
    t.after(() => {
      proxy.close();
      process.env = saved;
    });
    const { call } = await running(t);
    const request = () => call("/sessions", "POST", "", { site: "demo", proxy: "singapore" });
    process.env.IPINFO_TOKEN = "";
    assert.deepEqual(await (await request()).json(), { code: "proxy_config" });
    Object.assign(process.env, {
      IPINFO_TOKEN: "local-test-only",
      SINGAPORE_PROXY_URL: "http://test:only@127.0.0.1:" + proxy.address().port,
      NO_PROXY: "localhost,127.0.0.1",
    });
    const result = await request();
    assert.equal(result.status, 503);
    assert.deepEqual(await result.json(), { code: "proxy_verification" });
    assert(destinations.includes("api.ipinfo.io:443"));
    assert(authenticated);
    assert.equal((await call("/health")).status, 200);
  },
);

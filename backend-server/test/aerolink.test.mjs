import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../dist/app.js";
import { sendMessages, isAeroLinkConfigured } from "../dist/services/aerolinkService.js";
import { chatRateLimit } from "../dist/middleware/chatRateLimit.js";

const settings = {
  AEROLINK_API_KEY: "server-secret",
  AEROLINK_BASE_URL: "https://www.aerolink.ink",
  AEROLINK_MODEL: "test-model-from-environment",
};
const history = [
  { role: "user", content: "Private question" },
  { role: "assistant", content: "Previous answer" },
  { role: "user", content: "Follow-up" },
];
const reply = () =>
  Response.json({
    type: "message",
    role: "assistant",
    content: [
      { type: "text", text: "One" },
      { type: "thinking", thinking: "internal" },
      { type: "text", text: "Two" },
    ],
  });
const send = (signal = new AbortController().signal) => sendMessages(history, signal);

function setup(t, gateway) {
  const initial = { ...process.env };
  Object.assign(process.env, settings, { AEROLINK_PROXY_URL: "" });
  t.after(() => {
    for (const key of [
      ...Object.keys(settings),
      "AEROLINK_PROXY_URL",
      "IPINFO_TOKEN",
      "SINGAPORE_EXIT_IP",
    ]) {
      if (initial[key] === undefined) delete process.env[key];
      else process.env[key] = initial[key];
    }
  });
  return t.mock.method(globalThis, "fetch", gateway).mock;
}

test("AeroLink Messages uses server configuration, strips extra fields and preserves history", async (t) => {
  const mock = setup(t, async () => reply());
  process.env.AEROLINK_BASE_URL += "/";
  const result = await sendMessages(
    history.map((m) => ({ ...m, other: "private" })),
    new AbortController().signal,
  );
  assert.equal(result, "One\nTwo");
  assert.equal(mock.callCount(), 1);
  const [url, options] = mock.calls[0].arguments;
  assert.equal(url, "https://www.aerolink.ink/v1/messages");
  assert.equal(options.method, "POST");
  assert.equal(options.redirect, "error");
  assert.deepEqual(options.headers, {
    "content-type": "application/json",
    "x-api-key": "server-secret",
    "anthropic-version": "2023-06-01",
  });
  assert.deepEqual(JSON.parse(options.body), {
    model: settings.AEROLINK_MODEL,
    max_tokens: 4096,
    messages: history,
  });
  assert.ok(options.signal instanceof AbortSignal);
});

test("missing settings and untrusted URLs never trigger a request", async (t) => {
  const mock = setup(t, async () => reply());
  for (const key of Object.keys(settings)) {
    process.env[key] = "  ";
    assert.equal(isAeroLinkConfigured(), false);
    await assert.rejects(send(), { status: 503, reason: "configuration" });
    Object.assign(process.env, settings);
  }
  for (const base of [
    "http://www.aerolink.ink",
    "https://www.aerolink.ink.example.com",
    "https://www.aerolink.ink@example.org",
    "https://www.aerolink.ink/v1",
    "https://127.0.0.1",
  ]) {
    process.env.AEROLINK_BASE_URL = base;
    await assert.rejects(send(), { status: 503 });
  }
  assert.equal(mock.callCount(), 0);
});

test("AeroLink LAT uses the verified Messages gateway with the configured model", async (t) => {
  const mock = setup(t, async () => reply());
  Object.assign(process.env, {
    AEROLINK_BASE_URL: "https://capi.aerolink.lat/",
    AEROLINK_API_KEY: "aero_live_example",
    AEROLINK_MODEL: "claude-sonnet-5-5",
  });
  assert.equal(isAeroLinkConfigured(), true);
  assert.equal(await send(), "One\nTwo");
  const [url, options] = mock.calls[0].arguments;
  assert.equal(url, "https://capi.aerolink.lat/v1/messages");
  assert.equal(options.redirect, "error");
  assert.equal(options.headers["x-api-key"], "aero_live_example");
  assert.equal(options.headers["anthropic-version"], "2023-06-01");
  assert.equal(options.headers.authorization, undefined);
  assert.equal(JSON.parse(options.body).model, "claude-sonnet-5-5");
  for (const base of ["http://capi.aerolink.lat", "https://capi.aerolink.lat.evil.test", "https://capi.aerolink.lat/v1", "https://aerolink.lat"]) {
    process.env.AEROLINK_BASE_URL = base;
    await assert.rejects(send(), { status: 503, reason: "configuration" });
  }
  assert.equal(mock.callCount(), 1);
});

test("gateway status mapping excludes private response bodies and handles Retry-After", async (t) => {
  let status;
  const mock = setup(
    t,
    async () =>
      new Response("server-secret Private question", { status, headers: { "retry-after": "17" } }),
  );
  for (const [upstream, expected, reason] of [
    [400, 400, "rejected"],
    [401, 401, "authentication"],
    [402, 402, "credits"],
    [403, 403, "forbidden"],
    [404, 404, "model"],
    [413, 413, "length"],
    [500, 502, "gateway"],
    [502, 502, "gateway"],
    [503, 503, "unavailable"],
    [504, 504, "timeout"],
    [429, 429, "limited"],
  ]) {
    status = upstream;
    await assert.rejects(send(), (error) => {
      assert.equal(error.status, expected);
      assert.equal(error.reason, reason);
      assert.doesNotMatch(error.message, /server-secret|Private question/);
      if (status === 429) assert.equal(error.retryAfter, 17);
      return true;
    });
  }
  assert.equal(mock.callCount(), 11);
});

test("invalid JSON, non-text replies and malformed message envelopes fail closed", async (t) => {
  let body;
  setup(t, async () => new Response(body));
  for (const value of [
    null,
    {},
    { content: [] },
    { content: [null] },
    { content: [{ type: "tool_use" }] },
    { content: [{ type: "text", text: "   " }] },
    { content: [{ type: "text", text: 42 }] },
    { role: "user", content: [{ type: "text", text: "echo" }] },
    { type: "error", content: [{ type: "text", text: "Private question" }] },
  ]) {
    body = JSON.stringify(value);
    await assert.rejects(send(), { status: 502, reason: "invalid" });
  }
  body = "<html>Error</html>";
  await assert.rejects(send(), { status: 502, reason: "invalid" });
});

test("timeout and caller cancellation abort the gateway without retrying", async (t) => {
  const mock = setup(
    t,
    (_, { signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }),
  );
  const deadline = new AbortController();
  const timeout = t.mock.method(AbortSignal, "timeout", () => deadline.signal);
  const pending = send();
  deadline.abort();
  await assert.rejects(pending, { status: 504, reason: "timeout" });
  assert.equal(timeout.mock.calls[0].arguments[0], 85000);
  timeout.mock.restore();
  const client = new AbortController();
  const cancelled = send(client.signal);
  client.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  await assert.rejects(send(client.signal), { name: "AbortError" });
  assert.equal(mock.callCount(), 2);
});

test("POST /api/chat validates history and isolates client overrides, gateway failures and logs", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  const request = globalThis.fetch;
  const logs = t.mock.method(console, "warn", () => {}).mock;
  const errors = t.mock.method(console, "error", () => {}).mock;
  let gateway = reply;
  const mock = setup(t, async () => gateway());
  const post = (messages = history, overrides = {}) =>
    request(base + "/chat", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: "Bearer browser-secret",
        "x-api-key": "client-secret",
      },
      body: JSON.stringify({ provider: "claude", messages, ...overrides }),
    });
  const state = async () => (await (await request(base + "/services")).json()).claude.state;
  delete process.env.AEROLINK_MODEL;
  assert.equal(await state(), "unconfigured");
  assert.equal((await post()).status, 503);
  Object.assign(process.env, settings);
  assert.equal((await post([])).status, 400);
  assert.equal((await post([{ role: "system", content: "bad" }])).status, 400);
  assert.equal((await post([{ role: "user", content: "  " }])).status, 400);
  assert.equal((await post(history.slice(0, 2))).status, 400);
  assert.equal((await post(Array(101).fill(history[0]))).status, 413);
  assert.equal((await post([{ role: "user", content: "x".repeat(100001) }])).status, 413);
  assert.equal((await post(history, { extra: "x".repeat(1_100_000) })).status, 413);
  assert.equal(mock.callCount(), 0);
  const success = await post(history, {
    model: "ignored",
    baseURL: "https://example.org",
    apiKey: "ignored",
  });
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { reply: "One\nTwo" });
  const [url, options] = mock.calls[0].arguments;
  assert.equal(url, "https://www.aerolink.ink/v1/messages");
  assert.equal(options.headers["x-api-key"], "server-secret");
  assert.equal(options.headers.authorization, undefined);
  assert.equal(JSON.parse(options.body).model, settings.AEROLINK_MODEL);
  assert.equal(await state(), "available");
  const status = await (await request(base + "/services")).json();
  assert.equal(status.claude.route, "direct");
  assert(Number.isFinite(status.claude.responseMs));
  const privateData = "Private question server-secret browser-secret Authorization";
  gateway = () => {
    throw new Error(privateData);
  };
  const failed = await post();
  assert.equal(failed.status, 502);
  assert.equal(await state(), "unavailable");
  gateway = () => new Response(privateData, { status: 429, headers: { "retry-after": "45" } });
  const limited = await post();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "45");
  assert.equal(await state(), "limited");
  assert.equal(errors.callCount(), 0);
  const output = JSON.stringify([
    logs.calls.map((call) => call.arguments),
    await failed.json(),
    await limited.json(),
  ]);
  assert.doesNotMatch(
    output,
    /server-secret|browser-secret|Authorization|Private question|x-api-key|reply/i,
  );
});

test("chat limiter enforces a rolling window and ignores forged X-Forwarded-For", (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const limiter = chatRateLimit();
  let allowed = 0;
  let limited = 0;
  const response = {
    set(name, value) {
      if (name === "Retry-After") assert.equal(value, "60");
      return this;
    },
    status(code) {
      assert.equal(code, 429);
      limited++;
      return this;
    },
    json() {},
  };
  function attempt(i) {
    limiter(
      {
        get: () => undefined,
        socket: { remoteAddress: "127.0.0.1" },
        headers: { "x-forwarded-for": String(i) },
      },
      response,
      () => allowed++,
    );
  }
  for (let i = 0; i < 13; i++) attempt(i);
  assert.equal(allowed, 12);
  assert.equal(limited, 1);
  now = 60000;
  attempt(14);
  assert.equal(allowed, 13);
});

test("only verified Singapore routing can send chat when an HTTPS proxy is selected", async (t) => {
  const { gatewayRoute } = await import("../dist/services/gatewayProxy.js");
  const mock = setup(t, async (url, opts) => {
    assert(opts.dispatcher);
    if (url === "https://api.ipinfo.io/lite/me") {
      assert.equal(opts.headers.Authorization, "Bearer test-token");
      assert(!opts.body);
      assert(!opts.headers["x-api-key"]);
      return Response.json({ ip: "1.1.1.1", country_code: "SG" });
    }
    assert.equal(url, "https://www.aerolink.ink/v1/messages");
    assert.equal(opts.headers.Authorization, undefined);
    return reply();
  });
  Object.assign(process.env, {
    AEROLINK_PROXY_URL: "https://user:test-secret@proxy.test:8388",
    IPINFO_TOKEN: "test-token",
    SINGAPORE_EXIT_IP: "1.1.1.1",
  });
  assert.equal(gatewayRoute(), "unverified");
  assert.deepEqual(await Promise.all([send(), send()]), ["One\nTwo", "One\nTwo"]);
  assert.equal(mock.callCount(), 3);
  assert.equal(gatewayRoute(), "verified");
  const dispatcher = mock.calls[0].arguments[1].dispatcher;
  assert(mock.calls.every(({ arguments: args }) => args[1].dispatcher === dispatcher));
});

test("bad settings, rate limits, IP mismatch and non-SG results block both chat and direct fallback", async (t) => {
  let body = { country_code: "US", ip: "1.1.1.1" };
  const mock = setup(t, async (url) => {
    assert.equal(url, "https://api.ipinfo.io/lite/me");
    return body
      ? Response.json(body)
      : new Response("", { status: 429, headers: { "Retry-After": "10" } });
  });
  process.env.IPINFO_TOKEN = "test-token";
  process.env.AEROLINK_PROXY_URL = "http://user:test@unsafe.test";
  await assert.rejects(send(), { status: 503, reason: "proxy" });
  assert.equal(mock.callCount(), 0);
  process.env.AEROLINK_PROXY_URL = "https://user:test@wrong-region.test";
  await assert.rejects(send(), { status: 503, reason: "proxy" });
  process.env.AEROLINK_PROXY_URL = "https://user:test@private-address.test";
  process.env.SINGAPORE_EXIT_IP = "";
  body = { country_code: "SG", ip: "127.0.0.1" };
  await assert.rejects(send(), { status: 503, reason: "proxy" });
  process.env.AEROLINK_PROXY_URL = "https://user:test@wrong-address.test";
  process.env.SINGAPORE_EXIT_IP = "8.8.8.8";
  body = { country_code: "SG", ip: "1.1.1.1" };
  await assert.rejects(send(), { status: 503, reason: "proxy" });
  process.env.AEROLINK_PROXY_URL = "https://user:test@limited.test";
  body = null;
  await assert.rejects(send(), { status: 503, reason: "proxy" });
  await assert.rejects(send(), { status: 503, reason: "proxy" });
  assert.equal(mock.callCount(), 4);
});

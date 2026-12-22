import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../dist/app.js";

test("server endpoints and provider failures", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const request = globalThis.fetch;
  const lookup = () => request(base + "/api/server-info");
  let provider;
  const mock = t.mock.method(globalThis, "fetch", (...args) =>
    provider(...args),
  );
  assert.equal((await request(base + "/api/health")).status, 200);
  assert.equal((await request(base + "/api/missing")).status, 404);
  assert.equal(mock.mock.callCount(), 0);
  for (const [status, implementation] of [
    [
      502,
      () => {
        throw Error("private details");
      },
    ],
    [502, () => new Response(null, { status: 503 })],
    [429, () => new Response(null, { status: 429 })],
    [502, () => new Response("bad json")],
    [502, () => Response.json({ success: false })],
    [502, () => Response.json({ success: true })],
    [
      504,
      (_, { signal }) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(signal.reason)),
        ),
    ],
  ]) {
    provider = implementation;
    const response = await lookup();
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), {
      success: false,
      message: "Unable to verify server location",
      status: "unknown",
    });
  }
  mock.mock.resetCalls();
  provider = async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    return Response.json({
      success: true,
      ip: "203.0.113.10",
      country: "India",
      country_code: "IN",
      city: "Mumbai",
      region: "Maharashtra",
      connection: { isp: "Example" },
      timezone: { id: "Asia/Kolkata" },
    });
  };
  const [first, second] = await Promise.all([lookup(), lookup()]);
  const fresh = await first.json();
  assert.equal(fresh.cached, false);
  assert.equal(fresh.isIndianIp, true);
  assert.equal((await second.json()).verifiedAt, fresh.verifiedAt);
  assert.deepEqual(await (await lookup()).json(), { ...fresh, cached: true });
  assert.equal(mock.mock.callCount(), 1);
  t.mock.method(Date, "now", () => Date.parse(fresh.verifiedAt) + 60001);
  assert.equal((await (await lookup()).json()).cached, false);
  assert.equal(mock.mock.callCount(), 2);
});

test("Claude chat validates input and uses only the server API key", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const request = globalThis.fetch;
  const original = process.env.ANTHROPIC_API_KEY;
  t.after(() => {
    if (original === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = original;
  });
  delete process.env.ANTHROPIC_API_KEY;
  const messages = [{ role: "user", content: "Hello" }];
  const send = (key, history = messages) => request(
    "http://127.0.0.1:" + server.address().port + "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key },
      body: JSON.stringify({ provider: "claude", messages: history }),
    });
  const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://api.anthropic.com/v1/messages");
    assert.deepEqual(JSON.parse(options.body).messages, messages);
    if (options.headers["x-api-key"] !== "test-key")
      return new Response("private details", { status: 401 });
    return Response.json({ content: [{ type: "text", text: "Hi" }] });
  });
  assert.equal((await send("client-key")).status, 503);
  process.env.ANTHROPIC_API_KEY = "test-key";
  assert.equal((await send("client-key", [])).status, 400);
  assert.equal(mock.mock.callCount(), 0);
  assert.deepEqual(await (await send("client-key")).json(), { reply: "Hi" });
  process.env.ANTHROPIC_API_KEY = "invalid";
  const denied = await send("other");
  assert.equal(denied.status, 401);
  assert.doesNotMatch(await denied.text(), /private details/);
  assert.equal(mock.mock.callCount(), 2);
});

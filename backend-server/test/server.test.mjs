import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../dist/app.js";

function configureIPinfo(t, token = "") {
  const original = process.env.IPINFO_TOKEN;
  process.env.IPINFO_TOKEN = token;
  t.after(() => {
    if (original === undefined) delete process.env.IPINFO_TOKEN;
    else process.env.IPINFO_TOKEN = original;
  });
}

test("server endpoints and provider failures", async (t) => {
  configureIPinfo(t);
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
  let now = Date.parse(fresh.verifiedAt) + 599999;
  t.mock.method(Date, "now", () => now);
  assert.equal((await (await lookup()).json()).cached, true);
  now++;
  assert.equal((await (await lookup()).json()).cached, false);
  assert.equal(mock.mock.callCount(), 2);

  now += 600000;
  provider = () => new Response(null, { status: 429 });
  const limited = await lookup();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "60");
  assert.deepEqual(await limited.json(), {
    success: false,
    message: "Unable to verify server location",
    status: "unknown",
  });
  assert.equal((await lookup()).status, 429);
  assert.equal((await request(base + "/api/health")).status, 200);
  assert.equal(mock.mock.callCount(), 4);

  process.env.IPINFO_TOKEN = "backend-secret";
  provider = () => Response.json({
    ip: "203.0.113.20",
    country: "Canada", country_code: "CA",
  });
  const verified = await request(base + "/api/server-info?ip=192.0.2.1", {
    headers: { "X-Forwarded-For": "192.0.2.1", "X-Real-IP": "192.0.2.1" },
  });
  const body = await verified.json();
  assert.equal(body.publicIp, "203.0.113.20");
  assert.equal(body.country, "Canada");
  for (const key of ["city", "region", "timezone", "isp"])
    assert.equal(Object.hasOwn(body, key), false);
  assert.doesNotMatch(JSON.stringify(body), /backend-secret/);
  const [url, options] = mock.mock.calls.at(-1).arguments;
  assert.equal(url, "https://api.ipinfo.io/lite/me");
  assert.deepEqual(options.headers, { Authorization: "Bearer backend-secret" });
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

test("server verification shares fallback, respects provider cooldowns and recovers", async (t) => {
  configureIPinfo(t);
  const { getServerInfo } = await import("../dist/services/serverService.js?fallback");
  let now = Date.UTC(2026, 0, 1);
  t.mock.method(Date, "now", () => now);
  const warnings = t.mock.method(console, "warn", () => {});
  const primary = "https://ipwho.is/";
  const fallback = "https://ipapi.co/json/";
  const calls = [];
  const limited = (delay) => new Response(null, {
    status: 429, headers: { "Retry-After": delay },
  });
  const responses = [
    limited("900"),
    Response.json({
      ip: "2001:db8::1", country_name: "Canada", country_code: "CA",
      region: "Ontario", city: "Toronto", org: "Example", timezone: "America/Toronto",
    }),
    limited(new Date(now + 720000).toUTCString()),
    Response.json({ error: true }),
    Response.json({
      success: true, ip: "203.0.113.10", country: "India", country_code: "IN",
      region: "Maharashtra", city: "Mumbai", connection: { isp: "Example" },
      timezone: { id: "Asia/Kolkata" },
    }),
  ];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(url);
    return responses.shift();
  });
  const [a, b] = await Promise.all([getServerInfo(), getServerInfo()]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, {
    publicIp: "2001:db8::1", country: "Canada", countryCode: "CA",
    region: "Ontario", city: "Toronto", isp: "Example", timezone: "America/Toronto",
    verifiedAt: new Date(now).toISOString(), success: true, status: "online",
    cached: false, isIndianIp: false,
  });
  assert.deepEqual(await getServerInfo(), { ...a, cached: true });
  assert.deepEqual(calls, [primary, fallback]);
  now += 600000;
  for (let i = 0; i < 2; i++)
    await assert.rejects(getServerInfo(), { code: 429, retryAfterSeconds: 120 });
  assert.deepEqual(calls, [primary, fallback, fallback]);
  now += 120000;
  await assert.rejects(getServerInfo(), { code: 502 });
  now += 180000;
  assert.equal((await getServerInfo()).isIndianIp, true);
  assert.deepEqual(calls, [primary, fallback, fallback, fallback, primary]);
  assert.equal(warnings.mock.callCount(), 3);
});

test("IPinfo Lite authenticates only self lookups, shares results and respects cooldown", async (t) => {
  configureIPinfo(t, "test-secret");
  const { getServerInfo } = await import("../dist/services/serverService.js?ipinfo");
  const warnings = t.mock.method(console, "warn", () => {});
  let now = Date.UTC(2026, 0, 1);
  t.mock.method(Date, "now", () => now);
  const endpoint = "https://api.ipinfo.io/lite/me";
  const calls = [];
  const fixture = {
    ip: "2001:db8::1",
    country: "Canada", country_code: "CA",
    asn: "AS64500", as_name: "Example", as_domain: "example.com",
    continent: "North America", continent_code: "NA",
  };
  const limited = (seconds) => new Response(null, {
    status: 429, headers: { "Retry-After": String(seconds) },
  });
  const responses = [
    Response.json(fixture), limited(120), limited(60), limited(60),
    limited(60), limited(60), Response.json(fixture),
  ];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url, options]);
    return responses.shift();
  });
  const [first, second] = await Promise.all([getServerInfo(), getServerInfo()]);
  assert.deepEqual(first, second);
  assert.deepEqual(first, {
    success: true, publicIp: fixture.ip, country: "Canada", countryCode: "CA",
    isp: "Example",
    status: "online", isIndianIp: false, cached: false, verifiedAt: new Date(now).toISOString(),
  });
  assert.deepEqual(await getServerInfo(), { ...first, cached: true });
  assert.equal(calls.length, 1);
  now += 600000;
  await assert.rejects(getServerInfo(), { code: 429, retryAfterSeconds: 60 });
  now += 60000;
  await assert.rejects(getServerInfo(), { code: 429, retryAfterSeconds: 60 });
  now += 60000;
  assert.equal((await getServerInfo()).publicIp, fixture.ip);
  const fallbacks = ["https://ipwho.is/", "https://ipapi.co/json/"];
  assert.deepEqual(calls.map(([url]) => url), [endpoint, endpoint, ...fallbacks, ...fallbacks, endpoint]);
  for (const [url, options] of calls) {
    assert.equal(options.redirect, "error");
    assert.deepEqual(options.headers, url === endpoint ? { Authorization: "Bearer test-secret" } : undefined);
  }
  assert.doesNotMatch(JSON.stringify(warnings.mock.calls), /test-secret/);
});

test("IPinfo Lite without a country falls back without combining locations", async (t) => {
  configureIPinfo(t, "backend-secret");
  const { getServerInfo } = await import("../dist/services/serverService.js?partial");
  t.mock.method(console, "warn", () => {});
  const responses = [
    { ip: "192.0.2.1", country_code: "CA", as_name: "Another network" },
    { success: true, ip: "203.0.113.10", country: "India", country_code: "IN",
      region: "Maharashtra", city: "Mumbai", connection: { isp: "Example" },
      timezone: { id: "Asia/Kolkata" } },
  ];
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json(responses.shift()));
  const result = await getServerInfo();
  assert.equal(result.publicIp, "203.0.113.10");
  assert.equal(result.countryCode, "IN");
  assert.equal(result.city, "Mumbai");
  assert.equal(result.region, "Maharashtra");
  assert.equal(result.timezone, "Asia/Kolkata");
  assert.equal(result.isp, "Example");
  assert.equal(mock.mock.calls[1].arguments[0], "https://ipwho.is/");
  assert.equal(mock.mock.calls[1].arguments[1].headers, undefined);
});

test("server verification accepts partial optional fields from fallback providers", async (t) => {
  configureIPinfo(t);
  const { getServerInfo } = await import("../dist/services/serverService.js?optional");
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({
    success: true, ip: "203.0.113.10", country: "India", country_code: "IN",
    region: " Maharashtra ", city: " ", timezone: null, connection: { isp: "Example" },
  }));
  const result = await getServerInfo();
  assert.equal(result.region, "Maharashtra");
  assert.equal(result.city, undefined);
  assert.equal(result.timezone, undefined);
  assert.equal(mock.mock.callCount(), 1);
});

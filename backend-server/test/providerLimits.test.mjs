import test from "node:test";
import assert from "node:assert/strict";
import { latest } from "../dist/services/newsService.js";
import { searchVideos } from "../dist/services/youtubeService.js";

test("news timeouts and rate limits are not cached as stories", async (t) => {
  process.env.MEE_FEED_AUTHORIZED = "true";
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const controller = new AbortController();
  const timer = t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const mock = t.mock.method(globalThis, "fetch", async (_, { signal }) => {
    controller.abort();
    throw signal.reason;
  });
  await assert.rejects(latest(), { code: 504 });
  timer.mock.restore();
  mock.mock.mockImplementation(
    () => new Response(null, { status: 429, headers: { "Retry-After": "30" } }),
  );
  await assert.rejects(latest(), { code: 429, retryAfterSeconds: 30 });
  now += 5000;
  await assert.rejects(latest(), { code: 429, retryAfterSeconds: 25 });
  assert.equal(mock.mock.callCount(), 2);
  now += 25000;
  mock.mock.mockImplementation(
    () => new Response('<rss version="2.0"><channel><title>Test</title></channel></rss>'),
  );
  assert.deepEqual(await latest(), []);
  assert.equal(mock.mock.callCount(), 3);
});

test("search budget counts upstream calls, while the chart and cached results remain accessible", async (t) => {
  process.env.YOUTUBE_API_KEY = "test";
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ items: [] }));
  for (let i = 0; i < 100; i++) {
    await searchVideos("term " + i, "");
    now += 2000;
  }
  await assert.rejects(searchVideos("more", ""), { code: 429 });
  assert.deepEqual(await searchVideos("term 1", ""), { items: [] });
  assert.deepEqual(await searchVideos("", ""), { items: [] });
  assert.equal(mock.mock.callCount(), 101);
  now += 86_400_000;
  await searchVideos("more", "");
  assert.equal(mock.mock.callCount(), 102);
});

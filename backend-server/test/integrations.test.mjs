import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../dist/app.js";

const news = "/news/middle-east-eye";
const id = "123456789ab";
const channelId = "UC" + "x".repeat(22);
const video = {
  id,
  snippet: {
    title: "Sample title",
    channelId,
    channelTitle: "One",
    publishedAt: "2025-01-01T00:00:00Z",
    thumbnails: { medium: { url: "https://i.ytimg.com/vi/123456789ab/mqdefault.jpg" } },
  },
  statistics: { viewCount: "35000" },
  status: { embeddable: true, privacyStatus: "public", uploadStatus: "processed" },
};
const feed = `<?xml version="1.0"?><rss version="2.0"><channel><title>Test</title>
<item><title>A &amp; B</title><link>https://www.middleeasteye.net/news/story</link>
<pubDate>Wed, 02 Dec 2026 12:00:00 GMT</pubDate>
<description><![CDATA[<article><h2>A &amp; B</h2><div class="field-field-subhead">
<strong>Short</strong> summary<script>secret</script></div>
<img src="https://www.middleeasteye.net/sites/default/files/image.jpg" onerror="secret">
<p>private body</p></article>]]></description></item>
<item><title>Other</title><link>https://www.middleeasteye.net/live-blog/other</link>
<description><![CDATA[<p>Another lead</p><img src="https://example.com/tracker.png">]]></description></item>
<item><title>External</title><link>https://example.com/other</link></item>
</channel></rss>`;

async function setup(t, upstream) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  const request = globalThis.fetch;
  const mock = t.mock.method(globalThis, "fetch", upstream);
  const env = { ...process.env };
  t.after(() => {
    for (const key of ["YOUTUBE_API_KEY", "MEE_FEED_AUTHORIZED", "MEE_IMAGES_AUTHORIZED"]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  });
  process.env.YOUTUBE_API_KEY = "backend-key";
  process.env.MEE_FEED_AUTHORIZED = "true";
  process.env.MEE_IMAGES_AUTHORIZED = "false";
  return { get: (path, options) => request(base + path, options), mock: mock.mock };
}

test("service status and health never call providers or reveal keys, CORS remains scoped", async (t) => {
  const { get, mock } = await setup(t, () => {
    throw Error("unexpected request");
  });
  delete process.env.MEE_FEED_AUTHORIZED;
  delete process.env.YOUTUBE_API_KEY;
  const response = await get("/services", {
    headers: { Origin: "https://ai-hub-tau-neon.vercel.app" },
  });
  assert.equal(
    response.headers.get("access-control-allow-origin"),
    "https://ai-hub-tau-neon.vercel.app",
  );
  const status = await response.json();
  assert.equal(status.youtube.state, "unconfigured");
  assert.equal(status["middle-east-eye"].state, "permission");
  assert.equal((await get(news)).status, 503);
  assert.equal((await get("/youtube/search")).status, 503);
  const health = await get("/health", { headers: { Origin: "https://example.com" } });
  assert.equal(health.status, 200);
  assert.equal(health.headers.has("access-control-allow-origin"), false);
  assert.equal(mock.callCount(), 0);
});

test("news rejects unsafe XML, sanitizes and shares a ten-minute feed, gates thumbnails", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { get, mock } = await setup(t, async (url, options) => {
    assert.equal(url.href, "https://www.middleeasteye.net/rss");
    assert.equal(options.redirect, "error");
    if (mock.callCount() === 0) return new Response("<!DOCTYPE rss>" + feed);
    return new Response(feed);
  });
  assert.equal((await get(news)).status, 502);
  const [a, b] = await Promise.all([get(news), get(news)]);
  const data = await a.json();
  assert.deepEqual(data, await b.json());
  assert.equal(data.items.length, 2);
  const first = data.items[0];
  assert.equal(first.title, "A & B");
  assert.equal(first.summary, "Short summary");
  assert.equal(first.category, "News");
  assert.equal(first.publishedAt, "2026-12-02T12:00:00.000Z");
  assert.equal(data.items[1].summary, "Another lead");
  assert.doesNotMatch(JSON.stringify(data), /secret|private body|<|example.com|thumbnail/);
  assert.deepEqual(await (await get(news + "/" + first.id)).json(), first);
  assert.equal((await get(news + "/" + "f".repeat(24))).status, 404);
  assert.equal((await get(news + "/invalid")).status, 400);
  now += 599999;
  await get(news);
  assert.equal(mock.callCount(), 2);
  now++;
  await get(news);
  assert.equal(mock.callCount(), 3);
  process.env.MEE_IMAGES_AUTHORIZED = "true";
  const images = await (await get(news)).json();
  assert.match(images.items[0].thumbnail, /image.jpg$/);
  assert.equal(images.items[1].thumbnail, undefined);
  process.env.MEE_FEED_AUTHORIZED = "false";
  assert.equal((await get(news + "/" + first.id)).status, 503);
});

test("YouTube uses only fixed Google routes, batches metadata, supports paging and channel uploads", async (t) => {
  const { get, mock } = await setup(t, async (url, options) => {
    assert.equal(url.origin, "https://youtube.googleapis.com");
    assert.equal(options.headers["X-Goog-Api-Key"], "backend-key");
    assert.equal(options.redirect, "error");
    assert.doesNotMatch(url.href, /backend-key/);
    const resource = url.pathname.split("/").pop();
    const params = url.searchParams;
    if (resource === "search") {
      assert.equal(params.get("videoEmbeddable"), "true");
      assert.equal(params.get("q"), "a & b");
      assert.equal(params.get("pageToken"), "NEXT");
      return Response.json({
        items: [{ id: { videoId: id } }, { id: { videoId: "xxxxxxxxxxx" } }],
        prevPageToken: "PREV",
      });
    }
    if (resource === "channels")
      return Response.json({
        items: [
          {
            id: channelId,
            snippet: { title: "One" },
            contentDetails: { relatedPlaylists: { uploads: "uploads" } },
          },
        ],
      });
    if (resource === "playlistItems") {
      assert.equal(params.get("playlistId"), "uploads");
      return Response.json({ items: [{ contentDetails: { videoId: id } }] });
    }
    assert.equal(resource, "videos");
    if (params.get("chart") === "mostPopular")
      return Response.json({ items: [video], nextPageToken: "PAGE" });
    if (params.get("id") === "xxxxxxxxxxx") return Response.json({ items: [] });
    return Response.json({
      items: [video, { ...video, id: "xxxxxxxxxxx", status: { embeddable: false } }],
    });
  });
  for (const path of [
    "/youtube/videos/bad",
    "/youtube/channels/invalid",
    "/youtube/search?pageToken=%26",
    "/youtube/search?q=a&q=b",
  ])
    assert.equal((await get(path)).status, 400);
  assert.equal(mock.callCount(), 0);
  const search = "/youtube/search?q=a%20%26%20b&pageToken=NEXT";
  const [a, b] = await Promise.all([get(search), get(search)]);
  const page = await a.json();
  assert.deepEqual(page, await b.json());
  assert.equal(page.prevPageToken, "PREV");
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].views, "35000");
  assert.equal(page.items[0].channelTitle, "One");
  assert.doesNotMatch(JSON.stringify(page), /backend-key/);
  await get(search);
  assert.equal(mock.callCount(), 2);
  assert.equal(mock.calls[1].arguments[0].searchParams.get("id"), id + ",xxxxxxxxxxx");
  assert.equal((await (await get("/youtube/search")).json()).nextPageToken, "PAGE");
  assert.deepEqual(await (await get("/youtube/videos/" + id)).json(), page.items[0]);
  assert.equal((await get("/youtube/videos/xxxxxxxxxxx")).status, 404);
  const channel = await (await get("/youtube/channels/" + channelId)).json();
  assert.deepEqual(channel.videos, page.items);
  assert.equal((await (await get("/services")).json()).youtube.state, "available");
});

test("provider errors are isolated, quota limits stop requests and health stays up", async (t) => {
  let attempts = 0;
  const { get, mock } = await setup(t, async () => {
    if (!attempts++) throw Error("backend-key");
    return Response.json(
      { error: { message: "backend-key", errors: [{ reason: "quotaExceeded" }] } },
      { status: 403, headers: { "retry-after": "120" } },
    );
  });
  const error = await get("/youtube/search?q=quota");
  assert.equal(error.status, 502);
  assert.doesNotMatch(await error.text(), /backend-key/);
  const limited = await get("/youtube/search?q=quota");
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "120");
  assert.equal((await get("/youtube/search?q=different")).status, 429);
  assert.equal((await (await get("/services")).json()).youtube.state, "limited");
  assert.equal((await get("/health")).status, 200);
  assert.equal(mock.callCount(), 2);
});

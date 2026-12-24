import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const article = {
  id: "a".repeat(24),
  title: "First headline",
  source: "Middle East Eye",
  category: "News",
  summary: "The permitted feed excerpt.",
  publishedAt: "2026-01-01T00:00:00Z",
};
const video = {
  id: "123456789ab",
  title: "Sample film",
  channelTitle: "Example channel",
  channelId: "UC" + "a".repeat(22),
  views: "3200",
  thumbnail: null,
  publishedAt: "2026-02-01T00:00:00Z",
};

test("Middle East Eye occupies the viewport and provides a fading return link", async (t) => {
  const browser = await chromium.launch({ chromiumSandbox: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.host === "hub.test" && /^\/assets\/[\w.-]+$/.test(url.pathname))
      return route.fulfill({ path: "dist" + url.pathname });
    if (url.host === "hub.test" && route.request().resourceType() === "document")
      return route.fulfill({ path: "dist/index.html" });
    return route.abort();
  });
  for (const viewport of [{ width: 390, height: 840 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await page.goto("https://hub.test/browse/middle-east-eye");
    const main = page.locator("main");
    await main.waitFor();
    const box = await main.boundingBox();
    assert.deepEqual(box, { x: 0, y: 0, ...viewport });
    assert.equal(await page.locator("nav").count(), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), true);
    const back = page.getByRole("link", { name: "Back to AI Hub" });
    assert.equal(await back.getAttribute("href"), "/");
    await page.waitForTimeout(3400);
    assert.equal(await back.evaluate((element) => getComputedStyle(element).opacity), "0");
  }
});

test("portal navigation, authorized news, debounced YouTube results and embed failure", async (t) => {
  const browser = await chromium.launch({ chromiumSandbox: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const searches = [];
  // Intercept every request, including the IFrame API. No web server or real keys required.
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (url.host === "hub.test" && /^\/assets\/[\w.-]+$/.test(path))
      return route.fulfill({ path: "dist" + path });
    if (url.host === "hub.test" && route.request().resourceType() === "document")
      return route.fulfill({ path: "dist/index.html" });
    if (path === "/iframe_api")
      return route.fulfill({
        contentType: "application/javascript",
        body: `window.YT={Player: class {
        constructor(frame, options) {
          options.events.onReady();
          options.events.onError({data:101});
        }
        destroy(){}
      }}; window.onYouTubeIframeAPIReady();`,
      });
    if (path.startsWith("/embed/")) return route.fulfill({ body: "", contentType: "text/html" });
    const reply = (json, status = 200) =>
      route.fulfill({ json, status, headers: { "Access-Control-Allow-Origin": "*" } });
    const api = path.replace(/^.*?\/api\//, "/");
    if (api === "/services")
      return reply({ youtube: { state: "ready" }, claude: { state: "available" } });
    if (api === "/health") return reply({ success: true });
    if (api === "/server-info") return reply({ success: false }, 502);
    if (api === "/news/middle-east-eye")
      return reply({
        items: [
          article,
          ...Array.from({ length: 9 }, (_, i) => ({
            ...article,
            id: String(i),
            category: "Opinion",
            title: "Other " + i,
          })),
        ],
      });
    if (api === "/news/middle-east-eye/" + article.id) return reply(article);
    if (api === "/youtube/search") {
      const q = url.searchParams.get("q");
      if (q) searches.push(q);
      return reply(
        url.searchParams.has("pageToken")
          ? { items: [{ ...video, title: "Next film" }], prevPageToken: "PREV" }
          : { items: [video], nextPageToken: "NEXT" },
      );
    }
    if (api === "/youtube/videos/" + video.id) return reply(video);
    if (api === "/youtube/channels/" + video.channelId)
      return reply({
        title: video.channelTitle,
        videos: [video, { ...video, id: "xyz12345678", title: "Other film" }],
      });
    return route.abort();
  });
  const by = (role, name) => page.getByRole(role, { name, exact: true });
  const fits = async () =>
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  await page.goto("https://hub.test/");
  assert.equal(await by("link", "Open Remote Browser").count(), 0);
  assert.equal(await by("button", "Browser").count(), 0);
  await by("button", "News").click();
  assert.equal(await by("link", "Open YouTube").count(), 0);
  await page.getByTitle("Toggle theme").click();
  assert.equal(await by("link", "Open Middle East Eye").getAttribute("href"), "/browse/middle-east-eye");
  assert.equal(page.context().pages().length, 1);
  await page.goto("https://hub.test/news/middle-east-eye");
  await by("button", "Load more").click();
  await page.getByText("Other 8").waitFor();
  await by("button", "News").click();
  await by("searchbox", "Search this feed").fill("first");
  await page.getByText("First headline").click();
  await page.getByText("The permitted feed excerpt.").waitFor();
  assert.match(page.url(), /middle-east-eye\?article=/);
  assert.equal(await page.locator(".portal.light").count(), 1);
  await fits();
  await by("link", "Back to latest news").click();
  await by("link", "Home").click();
  await by("button", "Video").click();
  await by("searchbox", "Search tools and services").fill("youtube");
  assert(await by("button", "Open YouTube").isDisabled());
  await by("searchbox", "Search tools and services").fill("");
  await page.goto("https://hub.test/browse/demo");
  await page.getByText("Page not found").waitFor();
  await fits();
  assert.equal(page.context().pages().length, 1);
  await page.goto("https://hub.test/youtube");
  const input = by("searchbox", "Search YouTube videos");
  await input.pressSequentially("ocean", { delay: 30 });
  await page.getByText("Results for “ocean”").waitFor();
  await by("link", "Next").click();
  await page.getByText("Next film").click();
  await page.getByText("The owner has disabled embedded playback.").waitFor();
  await page.getByText("Other film").waitFor();
  assert.match(
    await page.locator("iframe").getAttribute("src"),
    /^https:\/\/www.youtube.com\/embed\/123456789ab\?/,
  );
  assert.deepEqual(searches, ["ocean", "ocean"]);
  await fits();
  assert.equal(page.context().pages().length, 1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await by("link", "Server Status").click();
  assert.equal(await by("link", "Open remote browser").count(), 0);
  await page.getByText("Location unavailable").waitFor();
  await page.getByText("Server Connected").first().waitFor();
  await fits();
  await page.goto("https://hub.test/chat/youtube");
  await page.getByText("This assistant is unavailable").waitFor();
  await page.goto("https://hub.test/chat/claude");
  await by("textbox", "Message").waitFor();
  assert.deepEqual(errors, []);
});

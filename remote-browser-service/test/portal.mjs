import express from "express";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

test("AI Hub uses a live remote session and retains its own URL", { timeout: 60000 }, async (t) => {
  const ui = express();
  const client = ui.listen(0, "127.0.0.1");
  await once(client, "listening");
  t.after(() => client.close());
  const origin = "http://127.0.0.1:" + client.address().port;
  Object.assign(process.env, {
    APP_ORIGIN: origin,
    PUBLIC_DEMO_ORIGIN: "",
    IPINFO_TOKEN: "",
    MAX_SESSIONS: "1",
    TRUST_ONE_PROXY: "false",
  });
  const { application } = await import("../dist/app.js");
  const { server, sessions } = application();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await sessions.shutdown();
    server.close();
  });
  const service = "http://127.0.0.1:" + server.address().port;
  const out = await mkdtemp(join(tmpdir(), "hub-portal-"));
  t.after(() => rm(out, { recursive: true, force: true }));
  execFileSync("node", ["node_modules/vite/bin/vite.js", "build", "--outDir", out], {
    cwd: "../frontent",
    env: { ...process.env, VITE_BROWSER_URL: service, VITE_API_URL: "/api" },
  });
  const browser = await chromium.launch({ chromiumSandbox: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
  const errors = [];
  let scrollCommands = 0;
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      if (typeof payload !== "string") return;
      try {
        if (JSON.parse(payload).type === "scroll") scrollCommands++;
      } catch {
        // Ignore non-JSON frames.
      }
    });
  });
  page.on("pageerror", (e) => errors.push(e.name));
  page.setDefaultTimeout(8000);
  ui.use("/api", (_req, res) => res.json({ success: true }));
  ui.use(express.static(out));
  ui.get("/browse/demo", (_req, res) => res.sendFile(join(out, "index.html")));
  ui.get("/browse/middle-east-eye", (_req, res) => res.sendFile(join(out, "index.html")));
  const path = origin + "/browse/demo";
  await page.goto(path);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const created = page.waitForResponse(
    (r) => r.url() === service + "/api/browser/sessions" && r.request().method() === "POST",
  );
  await button("Start session").click();
  const { sessionId, token } = await (await created).json();
  const remote = sessions.authorized(sessionId, token).remote;
  const img = page.getByAltText("Live Chromium viewport");
  await img.waitFor();
  await page.waitForFunction(() => document.querySelector("img")?.naturalWidth > 0);
  await img.evaluate(async (element) => {
    for (let i = 0; i < 40; i++) {
      element.dispatchEvent(new WheelEvent("wheel", { deltaY: 1, bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  });
  await page.waitForTimeout(150);
  assert(scrollCommands > 0 && scrollCommands <= 6, `wheel burst sent ${scrollCommands} commands`);
  const rect = await img.boundingBox();
  await remote.page.waitForFunction((w) => Math.abs(innerWidth - w) < 2, rect.width);
  await page.waitForFunction(
    (w) => Math.abs(document.querySelector("img").naturalWidth - w) < 2,
    rect.width,
  );
  const click = async (selector) => {
    const box = await remote.page.locator(selector).boundingBox();
    const size = remote.page.viewportSize();
    await img.click({
      position: {
        x: (rect.width * (box.x + box.width / 2)) / size.width,
        y: (rect.height * (box.y + box.height / 2)) / size.height,
      },
    });
  };
  await click("#add");
  await remote.page.getByText("Clicks: 1").waitFor();
  await click("#note");
  await page.keyboard.type("hello");
  await remote.page.waitForFunction(() => document.querySelector("#note").value === "hello");
  await click("header a");
  await button("Back").click();
  await button("Forward").click();
  await page.getByText("Page two · Test site").waitFor();
  await button("Refresh").click();
  await button("Fullscreen").click();
  await page.waitForFunction(() => Boolean(document.fullscreenElement));
  await button("Exit fullscreen").click();
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.equal(page.url(), path);
  await page.getByText(/^\d+ ms$/).waitFor();
  await page.getByRole("link", { name: "Server Status", exact: true }).click();
  await page.getByText("Disconnected", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Open remote browser" }).click();
  await img.waitFor();
  await page.getByTitle("Settings").click();
  const toggle = page.getByRole("switch", { name: "Singapore proxy" });
  const refused = page.waitForResponse(
    (r) => r.url() === service + "/api/browser/sessions" && r.status() === 503,
  );
  await toggle.click();
  assert.deepEqual((await refused).request().postDataJSON(), { site: "demo", proxy: "singapore" });
  await button("Close settings").click();
  await page
    .getByRole("alert")
    .filter({ hasText: /Singapore proxy settings/ })
    .waitFor();
  assert(!sessions.authorized(sessionId, token));
  assert(!remote.browser.isConnected());
  await page.getByTitle("Settings").click();
  await toggle.click();
  await button("Close settings").click();
  await button("Start session").click();
  await img.waitFor();
  // Stub only the IPinfo document for the UI success path. The proxy address
  // cannot reach the internet. Chromium, the frames and both restarts are real.
  const launch = chromium.launch.bind(chromium);
  const scoped = t.mock.method(chromium, "launch", async (options) => {
    const instance = await launch(options);
    const context = instance.newContext.bind(instance);
    t.mock.method(instance, "newContext", async (options) => {
      const result = await context(options);
      if (options.javaScriptEnabled === false) {
        await result.route("https://api.ipinfo.io/lite/me", (route) =>
          route.fulfill({ json: { ip: "1.1.1.1", country_code: "SG" } }),
        );
      }
      return result;
    });
    return instance;
  });
  Object.assign(process.env, {
    SINGAPORE_PROXY_URL: "http://test:only@127.0.0.1:1",
    SINGAPORE_EXIT_IP: "1.1.1.1",
    IPINFO_TOKEN: "test-only",
    NO_PROXY: "localhost,127.0.0.1",
  });
  await page.getByTitle("Settings").click();
  await toggle.click();
  await button("Close settings").click();
  await page.getByText(/Singapore proxy connected/).waitFor();
  await page
    .getByRole("log")
    .getByText(/Singapore verified by IPinfo/)
    .waitFor();
  assert.equal(scoped.mock.calls[0].arguments[0].proxy.server, "http://127.0.0.1:1");
  assert.doesNotMatch(await page.locator("body").innerText(), /test-only|127\.0\.0\.1:1/);
  await page.getByRole("link", { name: "Server Status", exact: true }).click();
  await page.getByText("Connected", { exact: true }).waitFor();
  await page.getByRole("link", { name: "Open remote browser" }).click();
  await page.getByTitle("Settings").click();
  await toggle.click();
  await button("Close settings").click();
  await img.waitFor();
  assert.equal(scoped.mock.calls.at(-1).arguments[0].proxy, undefined);
  await button("Close session").click();
  await button("Start session").waitFor();
  const restarted = page.waitForResponse(
    (r) => r.url() === service + "/api/browser/sessions" && r.request().method() === "POST",
  );
  await button("Start session").click();
  const next = await (await restarted).json();
  await img.waitFor();
  await sessions.end(sessions.authorized(next.sessionId, next.token), "Session expired");
  await page.getByRole("alert").filter({ hasText: /time limit/ }).waitFor();
  await button("Try again").waitFor();
  await onceIfConnected(remote.browser);
  assert(!sessions.authorized(sessionId, token));
  const siteStarts = [];
  await page.route(service + "/api/browser/sessions", async (route) => {
    if (route.request().method() === "OPTIONS")
      return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
    siteStarts.push(route.request().postDataJSON());
    return route.fulfill({ status: 503, json: {}, headers: { "Access-Control-Allow-Origin": origin } });
  });
  await page.goto(origin);
  await page.getByRole("link", { name: "Open Middle East Eye", exact: true }).click();
  await page.getByRole("alert").waitFor();
  assert.deepEqual(siteStarts, [{ site: "middle-east-eye" }]);
  assert.deepEqual(errors, []);
});

async function onceIfConnected(browser) {
  if (browser.isConnected()) await once(browser, "disconnected");
}

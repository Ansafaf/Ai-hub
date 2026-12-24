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
  execFileSync("node", ["node_modules/vite/bin/vite.js", "build", "--mode", "development", "--outDir", out], {
    cwd: "../frontent",
    env: { ...process.env, NODE_ENV: "development", VITE_BROWSER_URL: service, VITE_API_URL: "/api" },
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
  page.on("pageerror", (e) => errors.push(e.stack || e.message));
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
  await remote.page.evaluate(() => { document.cookie = "reconnect=kept"; });
  sessions.authorized(sessionId, token).socket.terminate();
  await page.getByRole("status").filter({ hasText: "Reconnecting" }).waitFor();
  await page.getByRole("status").filter({ hasText: "Connected" }).waitFor();
  assert.equal(sessions.authorized(sessionId, token).remote, remote);
  assert.match(await remote.page.evaluate(() => document.cookie), /reconnect=kept/);
  await page.getByTitle("Settings").click();
  const toggle = page.getByRole("switch", { name: "Singapore proxy" });
  const refused = page.waitForResponse(
    (r) => r.url() === service + "/api/browser/sessions" && r.status() === 503,
  );
  await toggle.click();
  assert.deepEqual((await refused).request().postDataJSON(), { site: "demo", proxy: "singapore" });
  await button("Close settings").click();
  await page.getByRole("alert").filter({ hasText: /Singapore proxy settings/ }).waitFor();
  assert(!sessions.authorized(sessionId, token));
  await page.getByTitle("Settings").click();
  await toggle.click();
  await button("Close settings").click();
  const restarted = page.waitForResponse(
    (r) => r.url() === service + "/api/browser/sessions" && r.request().method() === "POST",
  );
  await button("Start session").click();
  const next = await (await restarted).json();
  await img.waitFor();
  const nextRemote = sessions.authorized(next.sessionId, next.token).remote;
  await page.getByRole("link", { name: "Server Status", exact: true }).click();
  await page.getByText("Disconnected", { exact: true }).waitFor();
  for (let i = 0; i < 50 && sessions.authorized(next.sessionId, next.token); i++)
    await page.waitForTimeout(50);
  assert(!sessions.authorized(next.sessionId, next.token));
  await onceIfConnected(nextRemote.browser);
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

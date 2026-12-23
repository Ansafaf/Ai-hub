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
  page.on("pageerror", (e) => errors.push(e.name));
  page.setDefaultTimeout(8000);
  ui.use("/api", (_req, res) => res.json({ success: true }));
  ui.use(express.static(out));
  ui.get("/browse/demo", (_req, res) => res.sendFile(join(out, "index.html")));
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
  await button("Close session").click();
  await button("Start session").waitFor();
  await onceIfConnected(remote.browser);
  assert(!sessions.authorized(sessionId, token));
  assert.deepEqual(errors, []);
});

async function onceIfConnected(browser) {
  if (browser.isConnected()) await once(browser, "disconnected");
}

import { chromium } from "playwright";
import type { Command } from "../types/protocol.js";
import { settings, sites } from "../config/settings.js";
import { home, protectPage, type Measurement } from "./demo.js";
import { resolverRules } from "./network.js";
import { proxyOptions, ProxyFailure, verifyExit } from "./singapore.js";
import { trackWebsite } from "./websiteStatus.js";

export async function launchBrowser(singapore = false, site: "demo" | "middle-east-eye" = "demo") {
  const external = site === "middle-east-eye";
  if (external && singapore) throw Error("Proxy mode is unavailable for this site");
  const target = external ? sites["middle-east-eye"].origin : settings.publicOrigin;
  const directRules = await resolverRules(target);
  const tunnel = singapore ? await proxyOptions() : undefined;
  const browser = await chromium.launch({
    chromiumSandbox: true,
    proxy: tunnel?.proxy,
    timeout: 15000,
    args: [
      "--enable-automation",
      ...(tunnel ? [] : ["--no-proxy-server"]),
      "--disable-quic",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      "--host-resolver-rules=" + (tunnel?.rules ?? directRules),
    ],
    env: { PATH: process.env.PATH ?? "", HOME: "/tmp", LANG: "C.UTF-8" },
  });
  try {
    const exit = tunnel ? await verifyExit(browser) : null;
    async function recheck() {
      if (!exit) return;
      const next = await verifyExit(browser);
      if (next.ip !== exit.ip) throw new ProxyFailure("proxy_verification");
      Object.assign(exit, next);
    }
    const context = await browser.newContext({
      viewport: { width: 1024, height: 600 },
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    if (external) {
      await context.addInitScript(() => {
        Object.defineProperty(window, "RTCPeerConnection", { value: undefined, configurable: false });
        Object.defineProperty(window, "webkitRTCPeerConnection", { value: undefined, configurable: false });
      });
    }
    await context.routeWebSocket("**/*", (socket) => socket.close());
    const page = await context.newPage();
    context.on("page", (popup) => void popup.close().catch(() => {}));
    page.setDefaultTimeout(6000);
    const cdp = await context.newCDPSession(page);
    let measurement: Measurement = null;
    if (external) {
      await context.route("**/*", async (route) => {
        const request = route.request();
        let allowed = false;
        try {
          const url = new URL(request.url());
          allowed = url.origin === target && request.method() === "GET" && !url.username && !url.password && request.resourceType() !== "media";
        } catch { /* Invalid URLs are blocked. */ }
        if (allowed) await route.continue();
        else await route.abort("blockedbyclient");
      });
    } else {
      await protectPage(cdp, (value) => {
        if (exit && value?.ip && value.ip !== exit.ip) throw new ProxyFailure("proxy_verification");
        measurement = value;
      });
    }
    const websiteStatus = external ? trackWebsite(page, site) : undefined;
    try {
      await page.goto(external ? target : home, { waitUntil: "domcontentloaded" });
    } catch (error) {
      if (!external || page.isClosed()) throw error;
      if (error instanceof Error && error.name === "TimeoutError") websiteStatus?.timeout();
      else if (!websiteStatus?.current()) throw error;
    }
    async function state() {
      const { currentIndex, entries } = await cdp.send("Page.getNavigationHistory");
      return {
        type: "state",
        canBack: currentIndex > 0 && entries[currentIndex - 1]?.url !== "about:blank",
        canForward: currentIndex < entries.length - 1,
        measurement,
        title: await page.title(),
        ...page.viewportSize(),
      };
    }
    async function input(cmd: Command) {
      const size = page.viewportSize()!;
      try { switch (cmd.type) {
        case "resize": {
          const { width, height } = cmd;
          await page.setViewportSize({ width, height });
          if (
            !(await page.evaluate(
              ([w, h]) => innerWidth === w && innerHeight === h,
              [width, height],
            ))
          ) {
            await cdp.send("Emulation.setDeviceMetricsOverride", {
              width,
              height,
              deviceScaleFactor: 1,
              mobile: false,
            });
          }
          break;
        }
        case "click":
          await page.mouse.click(cmd.x * (size.width - 1), cmd.y * (size.height - 1));
          break;
        case "scroll":
          await page.mouse.move(size.width / 2, size.height / 2);
          await page.mouse.wheel(0, cmd.delta);
          break;
        case "key": {
          if (/^[^\p{C}]$/u.test(cmd.key)) {
            if (await page.locator(external ? "input[type=search]:focus, input[name=keys]:focus" : "#note[type=text]:focus").count())
              await page.keyboard.insertText(cmd.key);
          } else await page.keyboard.press(cmd.key);
          break;
        }
        case "search":
          if (external) {
            const url = new URL("/search/content", target);
            url.searchParams.set("keys", cmd.query);
            await page.goto(url.href, { waitUntil: "domcontentloaded" });
          }
          break;
        case "back":
          if ((await state()).canBack) await page.goBack();
          break;
        case "forward":
          if ((await state()).canForward) await page.goForward();
          break;
        case "refresh":
          await page.reload();
          break;
      } } catch (error) {
        if (external && error instanceof Error && error.name === "TimeoutError" && ["search", "back", "forward", "refresh"].includes(cmd.type)) websiteStatus?.timeout();
        throw error;
      }
    }
    return { browser, page, state, input, exit, recheck, continuous: external, websiteStatus };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export type Remote = Awaited<ReturnType<typeof launchBrowser>>;

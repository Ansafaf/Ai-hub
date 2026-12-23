import { chromium } from "playwright";
import type { Command } from "../types/protocol.js";
import { settings } from "../config/settings.js";
import { home, protectPage, type Measurement } from "./demo.js";
import { resolverRules } from "./network.js";

export async function launchBrowser() {
  const rules = await resolverRules(settings.publicOrigin);
  const browser = await chromium.launch({
    chromiumSandbox: true,
    timeout: 15000,
    args: [
      "--enable-automation",
      "--no-proxy-server",
      "--disable-quic",
      "--host-resolver-rules=" + rules,
    ],
    env: { PATH: process.env.PATH ?? "", HOME: "/tmp", LANG: "C.UTF-8" },
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1024, height: 600 },
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    const page = await context.newPage();
    context.on("page", (popup) => void popup.close().catch(() => {}));
    page.setDefaultTimeout(6000);
    const cdp = await context.newCDPSession(page);
    let measurement: Measurement = null;
    await protectPage(cdp, (value) => {
      measurement = value;
    });
    await page.goto(home);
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
      switch (cmd.type) {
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
            if (await page.locator("#note[type=text]:focus").count())
              await page.keyboard.insertText(cmd.key);
          } else await page.keyboard.press(cmd.key);
          break;
        }
        case "back":
          if ((await state()).canBack) await page.goBack();
          break;
        case "forward":
          if ((await state()).canForward) await page.goForward();
          break;
        case "refresh":
          await page.reload();
          break;
      }
    }
    return { browser, page, state, input };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export type Remote = Awaited<ReturnType<typeof launchBrowser>>;

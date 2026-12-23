import { isIPv4 } from "node:net";
import type { Browser } from "playwright";
import { publicAddress, resolverRules } from "./network.js";

export class ProxyFailure extends Error {
  constructor(readonly code: "proxy_config" | "proxy_verification" | "proxy_limited") {
    super(code);
  }
}

export async function proxyOptions(env = process.env) {
  try {
    const raw = env.SINGAPORE_PROXY_URL?.trim() || env.HTTPS_PROXY?.trim();
    if (!raw || !env.IPINFO_TOKEN?.trim()) throw Error();
    const url = new URL(raw);
    const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
    const bypass = (env.NO_PROXY ?? "localhost,127.0.0.1")
      .split(",")
      .map((host) => host.trim())
      .filter(Boolean);
    if (
      (!env.SINGAPORE_PROXY_URL && env.HTTP_PROXY && env.HTTP_PROXY !== raw) ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      !url.username ||
      !url.password ||
      bypass.some((host) => !["localhost", "127.0.0.1"].includes(host))
    )
      throw Error();
    const username = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    if (username.includes(":") || /[\r\n]/.test(username + password)) throw Error();
    // A server-managed loopback client is permitted as a proxy endpoint only.
    // Chromium cannot resolve destination hosts itself while using CONNECT.
    let rules: string;
    if (local) {
      rules = "MAP localhost 127.0.0.1, EXCLUDE 127.0.0.1, MAP * ~NOTFOUND";
    } else if (isIPv4(url.hostname) && publicAddress(url.hostname)) {
      rules = "EXCLUDE " + url.hostname + ", MAP * ~NOTFOUND";
    } else {
      rules = await resolverRules("https://" + url.hostname);
    }
    return { proxy: { server: url.origin, username, password, bypass: bypass.join(",") }, rules };
  } catch {
    throw new ProxyFailure("proxy_config");
  }
}

export function singaporeAddress(data: unknown, expected = process.env.SINGAPORE_EXIT_IP?.trim()) {
  if (
    typeof data === "object" &&
    data &&
    "country_code" in data &&
    data.country_code === "SG" &&
    "ip" in data &&
    typeof data.ip === "string" &&
    !("error" in data) &&
    !("bogon" in data && data.bogon)
  ) {
    const ip = publicAddress(data.ip);
    if (ip && (!expected || ip === expected)) return ip;
  }
  throw new ProxyFailure("proxy_verification");
}

const endpoint = "https://api.ipinfo.io/lite/me";
let retryAfter = 0;

// Run inside the same Chromium process and through the same proxy as the demo.
// This page is never streamed. The guest has no access to the IPinfo credential.
export async function verifyExit(browser: Browser) {
  if (Date.now() < retryAfter) throw new ProxyFailure("proxy_limited");
  const context = await browser.newContext({
    javaScriptEnabled: false,
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    cdp.on("Fetch.requestPaused", ({ requestId, request, resourceType, redirectedRequestId }) => {
      const allowed =
        request.url === endpoint &&
        request.method === "GET" &&
        resourceType === "Document" &&
        !redirectedRequestId;
      const action = allowed
        ? cdp.send("Fetch.continueRequest", {
            requestId,
            headers: [
              { name: "Authorization", value: "Bearer " + process.env.IPINFO_TOKEN?.trim() },
            ],
          })
        : cdp.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
      void action.catch(() => {});
    });
    const start = performance.now();
    const response = await page.goto(endpoint, { timeout: 8000 });
    if (response?.status() === 429) {
      const raw = response.headers()["retry-after"] ?? "";
      const delay = /^\d+$/.test(raw) ? Number(raw) * 1000 : Date.parse(raw) - Date.now();
      retryAfter = Date.now() + Math.max(1000, delay || 60000);
      throw new ProxyFailure("proxy_limited");
    }
    if (response?.status() !== 200 || response.url() !== endpoint) throw Error();
    const ip = singaporeAddress(await response.json());
    return { ip, elapsed: Math.round(performance.now() - start), checkedAt: Date.now() };
  } catch (error) {
    if (error instanceof ProxyFailure) throw error;
    throw new ProxyFailure("proxy_verification");
  } finally {
    await context.close().catch(() => {});
  }
}

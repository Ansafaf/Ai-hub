import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { ProxyAgent } from "undici";

// Only AeroLink and this IPinfo self-check use this dispatcher. Ordinary server
// location checks, news, and YouTube must retain their own network path.
type Route = {
  url: string;
  agent: ProxyAgent;
  verifiedUntil: number;
  retryAt: number;
  checking?: Promise<void>;
};
let route: Route | undefined;

function getRoute(raw: string) {
  if (route?.url === raw) return route;
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    !url.username ||
    !url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    decodeURIComponent(url.username).includes(":") ||
    /[\r\n]/.test(decodeURIComponent(url.username + url.password))
  )
    throw Error("Invalid gateway proxy settings");
  if (route) void route.agent.close().catch(() => {});
  route = { url: raw, agent: new ProxyAgent(url.href), verifiedUntil: 0, retryAt: 0 };
  return route;
}

async function check(current: Route, token: string) {
  const options = {
    dispatcher: current.agent,
    signal: AbortSignal.timeout(6000),
    redirect: "error" as const,
    headers: { Authorization: "Bearer " + token },
  };
  const response = await fetch("https://api.ipinfo.io/lite/me", options);
  if (!response.ok) {
    if (response.status === 429) {
      const raw = response.headers.get("retry-after") || "";
      const ms = /^\d+$/.test(raw) ? Number(raw) * 1000 : Date.parse(raw) - Date.now();
      current.retryAt = Date.now() + Math.max(1000, ms || 60_000);
    }
    await response.body?.cancel();
    throw Error();
  }
  const data = await response.json();
  const expected = process.env.SINGAPORE_EXIT_IP?.trim();
  if (
    !data ||
    data.country_code !== "SG" ||
    data.error ||
    data.bogon ||
    typeof data.ip !== "string" ||
    !isIP(data.ip) ||
    (expected && data.ip !== expected)
  )
    throw Error();
  const ip = ipaddr.process(data.ip);
  if (
    ip.range() !== "unicast" ||
    ip.toString() === "168.63.129.16" ||
    (ip.kind() === "ipv6" && !ip.match(ipaddr.parse("2000::"), 3))
  )
    throw Error();
  current.verifiedUntil = Date.now() + 60_000;
}

export async function gatewayTransport() {
  const raw = process.env.AEROLINK_PROXY_URL?.trim();
  if (!raw) return {};
  const token = process.env.IPINFO_TOKEN?.trim();
  if (!token) throw Error();
  const current = getRoute(raw);
  if (Date.now() < current.retryAt) throw Error();
  if (Date.now() >= current.verifiedUntil) {
    current.checking ??= check(current, token)
      .catch(() => {
        if (!current.retryAt || current.retryAt < Date.now()) current.retryAt = Date.now() + 5000;
        throw Error();
      })
      .finally(() => {
        delete current.checking;
      });
    await current.checking;
  }
  return { dispatcher: current.agent };
}

export function gatewayRoute() {
  const raw = process.env.AEROLINK_PROXY_URL?.trim();
  if (!raw) return "direct";
  return route?.url === raw && Date.now() < route.verifiedUntil ? "verified" : "unverified";
}

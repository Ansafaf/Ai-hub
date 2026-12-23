import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

// Metadata, private, loopback, shared, link-local and reserved ranges are excluded.
export function publicAddress(value?: string): string | null {
  if (!value || !isIP(value)) return null;
  const ip = ipaddr.process(value);
  if (ip.range() !== "unicast" || ip.toString() === "168.63.129.16") return null;
  if (ip.kind() === "ipv6" && !ip.match(ipaddr.parse("2000::"), 3)) return null;
  return ip.toString();
}

export async function resolverRules(origin: string) {
  if (!origin) return "MAP * ~NOTFOUND";
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    url.protocol !== "https:" ||
    url.port ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(url.hostname)
  )
    throw Error("Invalid public origin");
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  const first = addresses[0];
  if (!first || addresses.some(({ address }) => !publicAddress(address)))
    throw Error("Public origin must resolve only to public IPv4 addresses");
  // Pin this session's destination. Chromium never re-resolves the approved name.
  return "MAP " + url.hostname + " " + first.address + ", MAP * ~NOTFOUND";
}

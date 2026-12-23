// Run on the proxy host. No network calls and no credentials in CLI arguments.
import { writeFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import { isAbsolute } from "node:path";

function required(key) {
  const value = process.env[key]?.trim();
  if (!value) throw new Error("Missing " + key);
  return value;
}
const output = required("V2RAY_CONFIG");
const cert = required("TLS_CERT_FILE");
const key = required("TLS_KEY_FILE");
const password = required("PROXY_PASSWORD");
const bind = process.env.PROXY_BIND || "127.0.0.1";
if (
  ![cert, key, output].every(isAbsolute) ||
  !isIPv4(bind) ||
  !/^[A-Za-z0-9_-]{32,128}$/.test(password)
) {
  throw new Error(
    "Use absolute paths, an IPv4 bind address and a 32–128 character base64url password.",
  );
}

const domains = ["full:api.ipinfo.io", "full:www.aerolink.ink"];
if (process.env.PUBLIC_DEMO_ORIGIN) {
  const url = new URL(process.env.PUBLIC_DEMO_ORIGIN);
  if (
    url.origin !== process.env.PUBLIC_DEMO_ORIGIN ||
    url.protocol !== "https:" ||
    url.port ||
    !/^[a-z0-9.-]+[.][a-z]{2,}$/.test(url.hostname)
  )
    throw new Error("Invalid public demo origin.");
  domains.push("full:" + url.hostname);
}

const config = {
  log: { loglevel: "none", access: "none" },
  inbounds: [
    {
      listen: bind,
      port: 8388,
      protocol: "http",
      settings: { accounts: [{ user: "aihub", pass: password }], allowTransparent: false },
      streamSettings: {
        network: "tcp",
        security: "tls",
        tlsSettings: {
          alpn: ["http/1.1"],
          certificates: [{ certificateFile: cert, keyFile: key }],
        },
      },
    },
  ],
  // The first outbound also handles unmatched requests. Default to denial.
  outbounds: [
    { protocol: "blackhole", tag: "deny", settings: {} },
    { protocol: "freedom", tag: "internet", settings: {} },
  ],
  routing: {
    domainStrategy: "AsIs",
    rules: [
      { type: "field", domain: domains, network: "tcp", port: "443", outboundTag: "internet" },
      { type: "field", network: "tcp,udp", outboundTag: "deny" },
    ],
  },
};
writeFileSync(output, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });

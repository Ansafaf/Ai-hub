import { isIP } from "node:net";
import { VerificationError, type ServerInfo } from "../types/server.types.js";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new VerificationError(502);
  return value as Record<string, unknown>;
}
function required(value: unknown) {
  if (typeof value !== "string" || !value.trim())
    throw new VerificationError(502);
  return value.trim();
}

const CACHE_MS = 10 * 60_000;
const TIMEOUT_MS = 4_000; // Two attempts fit the client's 10-second timeout.
const providers = ["https://ipwho.is/", "https://ipapi.co/json/"] as const;
type Provider = (typeof providers)[number];
const retryAt = new Map<Provider, number>();

function retryDelay(header: string | null) {
  const value = header?.trim() ?? "";
  if (/^\d+$/.test(value)) {
    const ms = Number(value) * 1000;
    if (Number.isSafeInteger(ms)) return ms;
  } else if (value.endsWith("GMT")) {
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) return Math.max(0, timestamp - Date.now());
  }
  return 60_000;
}

function normalize(provider: Provider, body: unknown): ServerInfo {
  const data = record(body);
  const primary = provider === providers[0];
  if (data.error || data.success === false || (primary && data.success !== true))
    throw new VerificationError(502);
  const publicIp = required(data.ip);
  const countryCode = required(data.country_code);
  if (!isIP(publicIp) || !/^[A-Z]{2}$/.test(countryCode))
    throw new VerificationError(502);
  return {
    success: true,
    publicIp,
    country: required(primary ? data.country : data.country_name),
    countryCode,
    region: required(data.region),
    city: required(data.city),
    isp: required(primary ? record(data.connection).isp : data.org),
    timezone: required(primary ? record(data.timezone).id : data.timezone),
    isIndianIp: countryCode === "IN",
    status: "online",
    verifiedAt: new Date(Date.now()).toISOString(),
  };
}

async function lookup(provider: Provider): Promise<ServerInfo> {
  const started = performance.now();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let failure = "network error";
  try {
    const response = await fetch(provider, { signal, redirect: "error" });
    if (!response.ok) {
      failure = `HTTP ${response.status}`;
      void response.body?.cancel().catch(() => {});
      if (response.status === 429) {
        const delay = retryDelay(response.headers.get("retry-after"));
        retryAt.set(provider, Date.now() + delay);
        failure += `, retry in ${delay}ms`;
        throw new VerificationError(429);
      }
      throw new VerificationError(502);
    }
    failure = "invalid JSON";
    const body: unknown = await response.json();
    failure = "invalid location data";
    return normalize(provider, body);
  } catch (error) {
    const code = error instanceof VerificationError ? error.code : signal.aborted ? 504 : 502;
    console.warn("IP verification failed", {
      provider: new URL(provider).hostname,
      attempt: provider === providers[0] ? "primary" : "fallback",
      reason: code === 504 ? "timeout" : failure,
      status: code,
      elapsedMs: Math.round(performance.now() - started),
    });
    throw new VerificationError(code);
  }
}

async function verify(): Promise<ServerInfo> {
  let failure: VerificationError | undefined;
  for (const provider of providers) {
    if ((retryAt.get(provider) ?? 0) > Date.now()) continue;
    try {
      return await lookup(provider);
    } catch (error) {
      if (!(error instanceof VerificationError)) throw error;
      if (error.code !== 429) failure = error;
    }
  }
  // Only rate-limit the client when neither provider could accept the lookup.
  if (failure) throw failure;
  const earliest = Math.min(...retryAt.values());
  throw new VerificationError(429, Math.max(1, Math.ceil((earliest - Date.now()) / 1000)));
}

let cached: ServerInfo | undefined;
let pending: Promise<ServerInfo> | undefined;
export async function getServerInfo() {
  if (cached && Date.now() - Date.parse(cached.verifiedAt) < CACHE_MS)
    return { ...cached, cached: true };
  // Concurrent refreshes share a single lookup, including its failure.
  pending ??= verify()
    .then((info) => {
      cached = info;
      return info;
    })
    .finally(() => {
      pending = undefined;
    });
  return { ...(await pending), cached: false };
}

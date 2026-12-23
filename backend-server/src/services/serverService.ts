import { isIP } from "node:net";
import { VerificationError, type ServerInfo } from "../types/server.types.js";

function record(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
}
function optionalText(value: unknown) {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}
function required(value: unknown) {
  const text = optionalText(value);
  if (!text) throw new VerificationError(502);
  return text;
}

const CACHE_MS = 10 * 60_000;
const TIMEOUT_MS = 3_000; // Three attempts fit the client's 10-second timeout.
const IPINFO = "https://api.ipinfo.io/lite/me";
const IPWHO = "https://ipwho.is/";
const IPAPI = "https://ipapi.co/json/";
type Provider = typeof IPINFO | typeof IPWHO | typeof IPAPI;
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
  if (!data || data.error || data.bogon || data.success === false ||
      (provider === IPWHO && data.success !== true))
    throw new VerificationError(502);
  const publicIp = required(data.ip);
  const countryCode = required(data.country_code);
  if (!isIP(publicIp) || !/^[A-Z]{2}$/.test(countryCode))
    throw new VerificationError(502);
  // Lite provides country-level location. Never fill gaps from another lookup.
  const region = optionalText(data.region);
  const city = optionalText(data.city);
  const timezone = optionalText(
    provider === IPWHO ? record(data.timezone)?.id : data.timezone,
  );
  const isp = optionalText(
    provider === IPINFO ? data.as_name :
    provider === IPWHO ? record(data.connection)?.isp : data.org,
  );
  return {
    success: true,
    publicIp,
    country: required(provider === IPAPI ? data.country_name : data.country),
    countryCode,
    ...(region && { region }),
    ...(city && { city }),
    ...(isp && { isp }),
    ...(timezone && { timezone }),
    isIndianIp: countryCode === "IN",
    status: "online",
    verifiedAt: new Date(Date.now()).toISOString(),
  };
}

async function lookup(provider: Provider, primary: Provider): Promise<ServerInfo> {
  const started = performance.now();
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let failure = "network error";
  // Only the self-lookup receives credentials. Never forward inbound request headers.
  const token = provider === IPINFO ? process.env.IPINFO_TOKEN?.trim() : undefined;
  try {
    const response = await fetch(provider, {
      signal,
      redirect: "error",
      ...(token && { headers: { Authorization: `Bearer ${token}` } }),
    });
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
      attempt: provider === primary ? "primary" : "fallback",
      reason: code === 504 ? "timeout" : failure,
      status: code,
      elapsedMs: Math.round(performance.now() - started),
    });
    throw new VerificationError(code);
  }
}

async function verify(): Promise<ServerInfo> {
  const primary = process.env.IPINFO_TOKEN?.trim() ? IPINFO : IPWHO;
  const providers: Provider[] = primary === IPINFO ? [IPINFO, IPWHO, IPAPI] : [IPWHO, IPAPI];
  let failure: VerificationError | undefined;
  for (const provider of providers) {
    if ((retryAt.get(provider) ?? 0) > Date.now()) continue;
    try {
      return await lookup(provider, primary);
    } catch (error) {
      if (!(error instanceof VerificationError)) throw error;
      if (error.code !== 429) failure = error;
    }
  }
  // Only rate-limit the client when no provider could accept the lookup.
  if (failure) throw failure;
  const earliest = Math.min(...providers.map((provider) => retryAt.get(provider) ?? Date.now()));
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

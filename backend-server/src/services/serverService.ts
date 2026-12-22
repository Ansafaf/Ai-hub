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

async function verify(): Promise<ServerInfo> {
  const signal = AbortSignal.timeout(5000);
  let body: unknown;
  try {
    const response = await fetch("https://ipwho.is/", {
      signal,
      redirect: "error",
    });
    if (!response.ok)
      throw new VerificationError(response.status === 429 ? 429 : 502);
    body = await response.json();
  } catch (error) {
    if (error instanceof VerificationError) throw error;
    throw new VerificationError(signal.aborted ? 504 : 502);
  }
  const data = record(body);
  if (data.success !== true) throw new VerificationError(502);
  const publicIp = required(data.ip);
  const countryCode = required(data.country_code);
  if (!isIP(publicIp) || !/^[A-Z]{2}$/.test(countryCode))
    throw new VerificationError(502);
  return {
    success: true,
    publicIp,
    country: required(data.country),
    countryCode,
    region: required(data.region),
    city: required(data.city),
    isp: required(record(data.connection).isp),
    timezone: required(record(data.timezone).id),
    isIndianIp: countryCode === "IN",
    status: "online",
    verifiedAt: new Date().toISOString(),
  };
}

let cached: ServerInfo | undefined;
let pending: Promise<ServerInfo> | undefined;
export async function getServerInfo() {
  if (cached && Date.now() - Date.parse(cached.verifiedAt) < 60_000)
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

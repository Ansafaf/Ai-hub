import api from "./api";
export async function serverHealth(signal: AbortSignal) {
  const { data } = await api.get<{ success: boolean }>("/health", {
    signal,
    timeout: 10000,
  });
  if (data?.success !== true) throw Error("Invalid health response");
}

export interface ServerInfo {
  publicIp: string;
  country: string;
  countryCode: string;
  region?: string;
  city?: string;
  timezone?: string;
  isp?: string;
}
export async function serverInfo(signal: AbortSignal): Promise<ServerInfo> {
  const { data } = await api.get<
    ServerInfo & { status: string; success: boolean }
  >("/server-info", { signal, timeout: 10000 });
  if (
    data?.success !== true ||
    data.status !== "online" ||
    ![data.publicIp, data.country, data.countryCode].every(
      (x) => typeof x === "string" && x.trim(),
    )
  )
    throw Error("Unable to verify");
  return data;
}

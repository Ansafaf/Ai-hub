import api from "./api";
export const demo = import.meta.env.VITE_USE_MOCK === "true";
export interface ServerInfo {
  publicIp: string;
  country: string;
  countryCode: string;
  region: string;
}
export async function serverInfo(signal: AbortSignal): Promise<ServerInfo> {
  if (demo) {
    await new Promise((resolve) => setTimeout(resolve, 550));
    return {
      publicIp: "203.0.113.10",
      country: "India",
      countryCode: "IN",
      region: "Mumbai",
    };
  }
  const { data } = await api.get<
    ServerInfo & { status: string; success: boolean }
  >("/server-info", { signal, timeout: 10000 });
  if (
    data?.success !== true ||
    data.status !== "online" ||
    ![data.publicIp, data.country, data.region, data.countryCode].every(
      (x) => typeof x === "string" && x.trim(),
    )
  )
    throw Error("Unable to verify");
  return data;
}

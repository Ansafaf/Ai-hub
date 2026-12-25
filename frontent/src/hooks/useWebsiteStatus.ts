import { useCallback, useEffect, useState } from "react";

type Entry = { status: "available" | "unavailable"; expires: number };
export type WebsiteStatuses = Record<string, Entry>;
const key = "website-availability";
const lifetime = 5 * 60 * 1000;

function read(): WebsiteStatuses {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(key) || "{}");
    if (!data || typeof data !== "object" || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([, value]) =>
      value && typeof value === "object" && (value.status === "available" || value.status === "unavailable") &&
      typeof value.expires === "number" && value.expires > Date.now() && value.expires <= Date.now() + lifetime,
    ));
  } catch { return {}; }
}

export function useWebsiteStatus() {
  const [statuses, setStatuses] = useState<WebsiteStatuses>(read);
  const update = useCallback((websiteId: string, status: Entry["status"]) => {
    setStatuses((previous) => ({ ...previous, [websiteId]: { status, expires: Date.now() + lifetime } }));
  }, []);
  useEffect(() => {
    try { sessionStorage.setItem(key, JSON.stringify(statuses)); } catch { /* Storage may be unavailable. */ }
    const next = Math.min(...Object.values(statuses).map((entry) => entry.expires));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setStatuses((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([, entry]) => entry.expires > Date.now())),
    ), Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [statuses]);
  return { statuses, update };
}

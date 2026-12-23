import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import api from "../services/api";

export interface ServiceStatus {
  state: "ready" | "available" | "unavailable" | "limited" | "unconfigured" | "permission" | "demo";
  checkedAt?: string;
  responseMs?: number;
  route?: "direct" | "verified" | "unverified";
}

function message(error: unknown) {
  if (isAxiosError(error)) {
    if (error.code === "ECONNABORTED" || error.response?.status === 504)
      return "The request timed out. Please try again.";
    if (error.response?.status === 429) return "Request limit reached. Please try again later.";
    const text = error.response?.data?.message;
    if (typeof text === "string") return text;
  }
  return "Couldn’t reach this service. Please try again.";
}

export function useResource<T>(path: string | null) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    path: string;
    version: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.get<T>(path, { signal, timeout: 25000 }).then(
      ({ data }) => {
        if (signal.aborted) return;
        if (!data || typeof data !== "object") {
          setResult({ path, version, error: "The backend returned an invalid response." });
          return;
        }
        setResult({ path, version, data });
      },
      (error) => {
        if (!signal.aborted) setResult({ path, version, error: message(error) });
      },
    );
    return () => controller.abort();
  }, [path, version]);
  const current = result?.path === path && result.version === version ? result : undefined;
  return {
    data: current?.data,
    error: current?.error,
    loading: Boolean(path && !current),
    retry: () => setVersion((v) => v + 1),
  };
}

export function useServices() {
  const result = useResource<Record<string, ServiceStatus>>("/services");
  if (import.meta.env.VITE_USE_MOCK === "true" && result.data) {
    const data: Record<string, ServiceStatus> = { ...result.data, claude: { state: "demo" } };
    return { ...result, data };
  }
  return result;
}

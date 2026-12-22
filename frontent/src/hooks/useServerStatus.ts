import { isAxiosError } from "axios";
import { useState, useEffect } from "react";
import { serverHealth, serverInfo, type ServerInfo } from "../services/serverService";

type State = {
  status: "Checking" | "Server Connected" | "Unable to verify";
  checking: boolean;
  info?: ServerInfo;
  locationError?: string;
  latency?: number;
  time?: Date;
};

const initial: State = { status: "Checking", checking: true };

function locationMessage(error: unknown) {
  if (isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 429) return "Location requests are rate limited. Try again later.";
    if (status === 502) return "The location service could not verify the server IP.";
    if (status === 504 || error.code === "ECONNABORTED" || error.code === "ETIMEDOUT")
      return "The location lookup timed out.";
  }
  return "Could not retrieve the server location.";
}

export function useServerStatus() {
  const [state, set] = useState<State>(initial);
  const [revision, update] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const start = performance.now();
    // Publish health immediately, even while the location provider is retrying.
    const health = serverHealth(signal).then(
      () => {
        if (!signal.aborted)
          set({
            status: "Server Connected",
            checking: true,
            latency: Math.round(performance.now() - start),
            time: new Date(),
          });
      },
      () => {
        if (!signal.aborted) set({ status: "Unable to verify", checking: true });
      },
    );
    Promise.allSettled([health, serverInfo(signal)]).then(([, location]) => {
      if (signal.aborted) return;
      set((current) => ({
        ...current,
        checking: false,
        ...(location.status === "fulfilled"
          ? { info: location.value }
          : { locationError: locationMessage(location.reason) }),
      }));
    });
    return () => controller.abort();
  }, [revision]);
  return {
    state,
    refresh() {
      set(initial);
      update((n) => n + 1);
    },
  };
}
export type Server = ReturnType<typeof useServerStatus>;

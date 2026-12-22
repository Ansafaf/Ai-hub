import { useState, useEffect } from "react";
import { demo, serverInfo, type ServerInfo } from "../services/serverService";
type State =
  | { status: "Unknown" | "Checking" | "Unable to verify" }
  | {
      status: "Server Connected" | "Demo Data";
      info: ServerInfo;
      latency: number;
      time: Date;
    };
export function useServerStatus() {
  const [state, set] = useState<State>({ status: "Checking" });
  const [revision, update] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const start = performance.now();
    serverInfo(controller.signal)
      .then((info) => {
        if (!controller.signal.aborted)
          set({
            status: demo ? "Demo Data" : "Server Connected",
            info,
            latency: Math.round(performance.now() - start),
            time: new Date(),
          });
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ status: "Unable to verify" });
      });
    return () => controller.abort();
  }, [revision]);
  return {
    state,
    refresh() {
      set({ status: "Checking" });
      update((n) => n + 1);
    },
  };
}
export type Server = ReturnType<typeof useServerStatus>;

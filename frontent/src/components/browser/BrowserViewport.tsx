import { useEffect, useRef } from "react";
import type { Control } from "../../hooks/useRemoteBrowser";

const keys = new Set([
  "Backspace",
  "Delete",
  "Tab",
  "Enter",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);
export default function BrowserViewport({
  frame,
  send,
}: {
  frame: string;
  send: (cmd: Control) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current!;
    let timer: number;
    let wheelTimer = 0;
    let delta = 0;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        const scale = Math.min(1, 1440 / element.clientWidth, 900 / element.clientHeight);
        send({
          type: "resize",
          width: Math.max(320, Math.round(element.clientWidth * scale)),
          height: Math.max(240, Math.round(element.clientHeight * scale)),
        });
      }, 100);
    });
    observer.observe(element);
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      delta +=
        event.deltaY *
        (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      if (!wheelTimer)
        wheelTimer = window.setTimeout(() => {
          send({ type: "scroll", delta: Math.max(-1200, Math.min(1200, delta)) });
          wheelTimer = 0;
          delta = 0;
        }, 100);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(wheelTimer);
      element.removeEventListener("wheel", wheel);
    };
  }, [send]);
  return (
    <div
      ref={ref}
      className="relative flex-1 min-h-[240px] bg-black outline-offset-[-3px] focus-visible:outline-violet-500"
      tabIndex={0}
      aria-label="Interactive remote browser. Press Escape to release keyboard focus."
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.currentTarget.blur();
          return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (keys.has(event.key) || /^[^\p{C}]$/u.test(event.key)) {
          event.preventDefault();
          send({ type: "key", key: event.key });
        }
      }}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true });
        const rect = event.currentTarget.getBoundingClientRect();
        send({
          type: "click",
          x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
          y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
        });
      }}
    >
      <img
        className="absolute inset-0 w-full h-full select-none cursor-pointer"
        alt="Live Chromium viewport"
        draggable={false}
        src={frame}
      />
    </div>
  );
}

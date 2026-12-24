import { useEffect, useRef } from "react";
import { Keyboard } from "lucide-react";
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
  touchScroll = false,
  active = true,
}: {
  frame: string;
  send: (cmd: Control) => void;
  touchScroll?: boolean;
  active?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const touch = useRef<{ y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const touchDelta = useRef(0);
  const touchTimer = useRef<number | undefined>(undefined);
  const keyboard = useRef<HTMLInputElement>(null);
  const sendText = (value: string) => {
    for (const character of value) {
      if (/^[^\p{C}]$/u.test(character)) send({ type: "key", key: character });
    }
  };
  useEffect(() => () => window.clearTimeout(touchTimer.current), []);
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
  }, [send, active]);
  return (
    <div
      ref={ref}
      className={"relative flex-1 min-h-0 bg-black outline-offset-[-3px] focus-visible:outline-violet-500 " + (touchScroll ? "touch-none" : "min-h-[240px]")}
      tabIndex={0}
      aria-label="Interactive remote browser. Press Escape to release keyboard focus."
      onTouchStart={touchScroll ? (event) => {
        suppressClick.current = false;
        if (event.touches.length === 1) touch.current = { y: event.touches[0].clientY, moved: false };
      } : undefined}
      onTouchMove={touchScroll ? (event) => {
        if (!touch.current || event.touches.length !== 1) return;
        const y = event.touches[0].clientY;
        const delta = touch.current.y - y;
        if (Math.abs(delta) > 2) {
          touch.current.moved = true;
          touch.current.y = y;
          touchDelta.current += delta;
          if (!touchTimer.current) touchTimer.current = window.setTimeout(() => {
            send({ type: "scroll", delta: Math.max(-1200, Math.min(1200, touchDelta.current)) });
            touchDelta.current = 0;
            touchTimer.current = undefined;
          }, 100);
        }
      } : undefined}
      onTouchEnd={touchScroll ? () => {
        suppressClick.current = touch.current?.moved ?? false;
        touch.current = null;
      } : undefined}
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
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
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
      <div className="remote-mobile-keyboard absolute bottom-3 right-3 z-10">
        <button
          type="button"
          aria-label="Open keyboard for remote input"
          className="grid place-items-center w-11 h-11 rounded-full bg-black/70 text-white shadow-lg"
          onClick={(event) => {
            event.stopPropagation();
            keyboard.current?.focus({ preventScroll: true });
          }}
        >
          <Keyboard size={20} />
        </button>
        <input
          ref={keyboard}
          aria-label="Remote website text input"
          className="absolute bottom-0 right-0 w-4 h-4 opacity-0 text-base"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter" || event.key === "Backspace" || event.key === "Delete") {
              event.preventDefault();
              send({ type: "key", key: event.key });
            } else if (event.key === "Escape") {
              event.currentTarget.blur();
            }
          }}
          onInput={(event) => {
            const native = event.nativeEvent as InputEvent;
            if (native.isComposing) return;
            const input = event.currentTarget;
            if (native.inputType === "deleteContentBackward") send({ type: "key", key: "Backspace" });
            else if (native.inputType === "deleteContentForward") send({ type: "key", key: "Delete" });
            else sendText(input.value);
            input.value = "";
          }}
          onCompositionEnd={(event) => {
            event.stopPropagation();
            sendText(event.currentTarget.value);
            event.currentTarget.value = "";
          }}
        />
      </div>
    </div>
  );
}

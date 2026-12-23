import { ArrowLeft, ArrowRight, Maximize, Minimize, RotateCw, X } from "lucide-react";
import type { Control } from "../../hooks/useRemoteBrowser";

interface Props {
  canBack: boolean;
  canForward: boolean;
  title: string;
  fullscreen: boolean;
  toggle: () => void;
  send: (cmd: Control) => void;
  close: () => void;
}

export default function BrowserToolbar({
  canBack,
  canForward,
  title,
  fullscreen,
  toggle,
  send,
  close,
}: Props) {
  return (
    <div className="flex items-center flex-wrap gap-1 border-b border-line bg-side px-2 py-2 text-sm">
      <button
        aria-label="Back"
        title="Back"
        disabled={!canBack}
        className="disabled:opacity-35"
        onClick={() => send({ type: "back" })}
      >
        <ArrowLeft />
      </button>
      <button
        aria-label="Forward"
        title="Forward"
        disabled={!canForward}
        className="disabled:opacity-35"
        onClick={() => send({ type: "forward" })}
      >
        <ArrowRight />
      </button>
      <button aria-label="Refresh" title="Refresh" onClick={() => send({ type: "refresh" })}>
        <RotateCw />
      </button>
      <span className="hidden sm:block truncate text-muted mx-3">{title}</span>
      <button
        className="ml-auto"
        aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
        title="Toggle fullscreen"
        onClick={toggle}
      >
        {fullscreen ? <Minimize /> : <Maximize />}
      </button>
      <button className="flex gap-1 items-center" aria-label="Close session" onClick={close}>
        <X />
        <span className="hidden sm:inline">Close session</span>
      </button>
    </div>
  );
}

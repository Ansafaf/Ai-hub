import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Maximize, Minimize, RotateCw, X } from "lucide-react";
import type { Control } from "../../hooks/useRemoteBrowser";
import { useState } from "react";

interface Props {
  canBack: boolean;
  canForward: boolean;
  title: string;
  fullscreen: boolean;
  toggle: () => void;
  send: (cmd: Control) => void;
  close: () => void;
  search?: boolean;
}

export default function BrowserToolbar({
  canBack,
  canForward,
  title,
  fullscreen,
  toggle,
  send,
  close,
  search = false,
}: Props) {
  const [query, setQuery] = useState("");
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
      {search && (
        <>
          <button aria-label="Scroll up" title="Scroll up" onClick={() => send({ type: "scroll", delta: -500 })}>
            <ArrowUp />
          </button>
          <button aria-label="Scroll down" title="Scroll down" onClick={() => send({ type: "scroll", delta: 500 })}>
            <ArrowDown />
          </button>
        </>
      )}
      <span className="hidden sm:block truncate text-muted mx-3">{title}</span>
      {search && (
        <form className="flex gap-1 items-center" onSubmit={(event) => {
          event.preventDefault();
          const value = query.trim();
          if (value) send({ type: "search", query: value });
        }}>
          <input aria-label="Search Middle East Eye" className="min-w-0 w-36 px-2 py-1 bg-surface rounded" maxLength={120} value={query} onChange={(event) => setQuery(event.target.value)} />
          <button type="submit" className="secondary compact">Search</button>
        </form>
      )}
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

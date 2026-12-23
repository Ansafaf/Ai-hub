import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { useTheme } from "../hooks/useTheme";
import type { RemoteBrowser } from "../hooks/useRemoteBrowser";
export default function SettingsModal({
  theme,
  close,
  clear,
  browser,
}: {
  theme: ReturnType<typeof useTheme>;
  close: () => void;
  clear: () => void;
  browser?: RemoteBrowser;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={close}
      aria-label="Settings"
      className="m-auto w-96 rounded-2xl p-6 bg-main text-inherit backdrop:bg-black/60"
    >
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl">Settings</h2>
        <button title="Close settings" onClick={close}>
          <X />
        </button>
      </div>
      Theme
      <div className="flex gap-2 mt-2 mb-6">
        {["Dark", "Light"].map((name, i) => (
          <button
            className="flex-1 border border-line aria-pressed:border-accent"
            key={name}
            aria-pressed={theme.light === !!i}
            onClick={() => theme.setLight(!!i)}
          >
            {name}
          </button>
        ))}
      </div>
      {browser && (
        <section className="border-t border-line py-5">
          <div className="flex items-center justify-between gap-3">
            <span>Singapore proxy</span>
            <button
              type="button"
              role="switch"
              aria-label="Singapore proxy"
              aria-checked={browser.proxy.enabled}
              disabled={browser.proxy.switching}
              onClick={browser.proxy.toggle}
              className={`w-11 h-6 p-0.5! rounded-full! transition-colors disabled:opacity-50 ${
                browser.proxy.enabled ? "bg-violet-600" : "bg-slate-500"
              }`}
            >
              <span className={`block size-5 bg-white rounded-full transition-transform ${
                browser.proxy.enabled ? "translate-x-5" : ""
              }`} />
            </button>
          </div>
          <p className="mt-2 text-xs text-muted leading-relaxed">
            Remote browser only. {browser.phase === "connected"
              ? "Switching restarts this session and clears its page and history."
              : "Applies to your next session in this tab."} Claude uses the server’s own settings.
          </p>
        </section>
      )}
      <button
        className="text-accent"
        onClick={() => {
          if (confirm("Permanently clear all conversation history?")) {
            clear();
            close();
          }
        }}
      >
        Clear conversation history
      </button>
    </dialog>
  );
}

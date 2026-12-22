import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { useTheme } from "../hooks/useTheme";
export default function SettingsModal({
  theme,
  close,
  clear,
}: {
  theme: ReturnType<typeof useTheme>;
  close: () => void;
  clear: () => void;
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

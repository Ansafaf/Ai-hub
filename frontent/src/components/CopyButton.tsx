import { useState } from "react";
import { Copy, Check } from "lucide-react";
export default function CopyButton({
  text,
  label,
}: {
  text: string;
  label: string;
}) {
  const [done, set] = useState(false);
  return (
    <button
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set(true);
          setTimeout(() => set(false), 1800);
        } catch {
          prompt("Copy text", text);
        }
      }}
    >
      {done ? <Check size={16} /> : <Copy size={16} />}
    </button>
  );
}

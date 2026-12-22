import { Link } from "react-router-dom";
import { ArrowUpRight, LockKeyhole } from "lucide-react";
import type { Tool } from "../../data/aiTools";
export default function ToolCard({ tool: t }: { tool: Tool }) {
  return (
    <article className="panel flex flex-col gap-4 transition hover:-translate-y-1 hover:border-violet-400/60">
      <div className="flex items-center gap-3">
        <div
          className="size-11 grid place-items-center rounded-xl"
          style={{
            color: t.color,
            background: "color-mix(in srgb,currentColor 12%, transparent)",
          }}
        >
          <t.icon size={28} />
        </div>
        <h3 className="text-xl font-semibold tracking-tight">{t.name}</h3>
      </div>
      <p className="text-muted text-sm leading-6 flex-1">{t.description}</p>
      <div className="flex gap-2">
        {t.categories.map((c) => (
          <span
            className="text-xs bg-surface text-muted px-2.5 py-1 rounded-md"
            key={c}
          >
            {c}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap border-t border-line pt-4 mt-1 text-xs">
        <span
          className={
            "flex items-center gap-2 " +
            (t.available
              ? "text-emerald-400 [.light_&]:text-emerald-700"
              : "text-muted")
          }
        >
          <span className="size-1.5 rounded-full bg-current" />
          {t.available ? "Demo available" : "Coming Soon"}
        </span>
        {t.available ? (
          <Link className="primary compact" to={"/chat/" + t.id}>
            Open {t.name}
            <ArrowUpRight size={16} />
          </Link>
        ) : (
          <button
            disabled
            className="flex items-center gap-2 text-muted bg-surface"
          >
            <LockKeyhole size={15} />
            Open {t.name}
          </button>
        )}
      </div>
    </article>
  );
}

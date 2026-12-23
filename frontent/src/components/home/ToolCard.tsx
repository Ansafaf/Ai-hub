import { Link } from "react-router-dom";
import { ArrowRight, LockKeyhole } from "lucide-react";
import type { Tool } from "../../data/aiTools";
import { apiBase } from "../../services/api";
import Availability from "../common/Availability";
import type { ServiceStatus } from "../../hooks/useResource";

export default function ToolCard({ tool: t, status }: { tool: Tool; status?: ServiceStatus }) {
  const website = t.kind === "website";
  const action = (
    <>
      Open {t.name}
      <ArrowRight size={16} />
    </>
  );
  const card = (
    <article className="panel relative w-full flex flex-col gap-4 transition hover:-translate-y-1 hover:border-violet-400/60">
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
          <span className="text-xs bg-surface text-muted px-2.5 py-1 rounded-md" key={c}>
            {c}
          </span>
        ))}
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap border-t border-line pt-4 mt-1 text-xs">
        {!t.path ? (
          <span className="text-muted">Coming Soon</span>
        ) : website ? (
          <span className="text-muted">External website</span>
        ) : (
          <Availability status={status} />
        )}
        {!t.path ? (
          <button disabled className="flex items-center gap-2 text-muted bg-surface">
            <LockKeyhole size={15} />
            Open {t.name}
          </button>
        ) : website ? (
          <span className="primary compact">{action}</span>
        ) : (
          <Link className="primary compact after:absolute after:inset-0" to={t.path}>
            {action}
          </Link>
        )}
      </div>
    </article>
  );
  if (website && t.path) {
    return (
      <a className="flex rounded-[19px]" href={apiBase + t.path} aria-label={"Open " + t.name}>
        {card}
      </a>
    );
  }
  return card;
}

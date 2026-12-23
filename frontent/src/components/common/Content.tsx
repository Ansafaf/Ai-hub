import { RefreshCw, Search } from "lucide-react";

export function SearchField({
  value,
  onChange,
  label,
  maxLength = 120,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  maxLength?: number;
}) {
  return (
    <label className="flex items-center gap-3 bg-side border border-line rounded-xl px-4 py-3 text-muted focus-within:border-violet-400">
      <Search />
      <input
        type="search"
        placeholder={label}
        aria-label={label}
        value={value}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        className="w-full min-w-0 outline-none! text-ink"
      />
    </label>
  );
}

export function Loading({ count = 6 }: { count?: number }) {
  return (
    <div role="status" className={count === 1 ? "" : "grid gap-5 sm:grid-cols-2 lg:grid-cols-3"}>
      <span className="sr-only">Loading…</span>
      {Array.from({ length: count }, (_, index) => (
        <div className="panel space-y-4 motion-safe:animate-pulse" key={index}>
          <div className="aspect-video bg-surface rounded-xl" />
          <div className="h-4 bg-surface rounded" />
          <div className="h-3 w-2/3 bg-surface rounded" />
        </div>
      ))}
    </div>
  );
}

export function Failure({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div className="panel space-y-4">
      <p role="alert">{error}</p>
      <button type="button" onClick={retry} className="secondary">
        <RefreshCw size={16} />
        Try again
      </button>
    </div>
  );
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
export function Published({ date }: { date: string | null }) {
  return date ? (
    <time dateTime={date}>{dateFormat.format(new Date(date))}</time>
  ) : (
    <>Date unavailable</>
  );
}

export function Thumbnail({ src }: { src: string }) {
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className="aspect-video w-full rounded-xl object-cover bg-surface"
      onError={(event) => {
        event.currentTarget.hidden = true;
      }}
    />
  );
}

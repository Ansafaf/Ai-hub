import { useState } from "react";
import { ArrowLeft, ArrowRight, Newspaper } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Failure, Loading, Published, SearchField, Thumbnail } from "../components/common/Content";
import { useResource } from "../hooks/useResource";

interface Article {
  id: string;
  title: string;
  category: string;
  source: string;
  summary: string;
  publishedAt: string | null;
  thumbnail?: string;
}
const path = "/news/middle-east-eye";
const pageSize = 9;

function Byline({ article }: { article: Article }) {
  return (
    <div className="flex gap-x-2 flex-wrap items-center text-xs text-muted">
      <span>{article.source}</span> · <Published date={article.publishedAt} />
    </div>
  );
}

function Reader({ id }: { id: string }) {
  const valid = /^[a-f0-9]{24}$/.test(id);
  const { data, error, retry } = useResource<Article>(valid ? path + "/" + id : null);
  return (
    <main className="max-w-3xl mx-auto px-5 py-12">
      <Link
        to={path}
        replace
        className="inline-flex gap-2 items-center mb-8 text-muted hover:text-ink"
      >
        <ArrowLeft /> Back to latest news
      </Link>
      {!valid ? (
        <p role="alert">Invalid article ID.</p>
      ) : error ? (
        <Failure error={error} retry={retry} />
      ) : !data ? (
        <Loading count={1} />
      ) : (
        <article className="space-y-6 break-words">
          <p className="text-sm text-muted">{data.category}</p>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-tight">
            {data.title}
          </h1>
          <Byline article={data} />
          {data.thumbnail && <Thumbnail src={data.thumbnail} />}
          <p className="text-xl leading-relaxed">{data.summary || "No summary was supplied."}</p>
          <footer className="text-muted text-sm border-t border-line pt-5">
            Feed excerpt provided by Middle East Eye. This reader displays syndicated summaries
            only.
          </footer>
        </article>
      )}
    </main>
  );
}

export default function NewsPage() {
  const [params] = useSearchParams();
  const id = params.get("article");
  const [query, search] = useState("");
  const [category, select] = useState("All");
  const [limit, setLimit] = useState(pageSize);
  const { data, error, retry } = useResource<{ items: Article[] }>(id ? null : path);
  if (id) return <Reader id={id} />;
  const items = data?.items ?? [];
  const categories = ["All", ...new Set(items.map((item) => item.category))];
  const matching = items.filter(
    (item) =>
      (category === "All" || item.category === category) &&
      [item.title, item.summary, item.category]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main className="max-w-6xl mx-auto px-5 py-10 sm:py-14">
      <p className="flex gap-2 items-center text-muted text-sm mb-3">
        <Newspaper /> Latest news
      </p>
      <div className="flex flex-wrap items-center justify-between gap-5 mb-6">
        <h1 className="text-4xl font-semibold tracking-tight">Middle East Eye</h1>
        <SearchField
          label="Search this feed"
          value={query}
          onChange={(q) => {
            search(q);
            setLimit(pageSize);
          }}
        />
      </div>
      {error ? (
        <Failure error={error} retry={retry} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-7">
            {categories.map((c) => (
              <button
                key={c}
                className="filter"
                aria-pressed={category === c}
                onClick={() => {
                  select(c);
                  setLimit(pageSize);
                }}
              >
                {c}
              </button>
            ))}
          </div>
          {!matching.length && (
            <p role="status" className="text-muted py-12 text-center">
              No articles match this view.
            </p>
          )}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {matching.slice(0, limit).map((item) => (
              <Link
                key={item.id}
                to={"?article=" + item.id}
                className="panel flex flex-col gap-4 hover:border-violet-400/60"
              >
                {item.thumbnail && <Thumbnail src={item.thumbnail} />}
                <span className="text-xs text-muted uppercase tracking-wider">{item.category}</span>
                <h2 className="text-xl leading-snug font-semibold tracking-tight break-words">
                  {item.title}
                </h2>
                <p className="line-clamp-3 break-words text-muted text-sm leading-relaxed">
                  {item.summary}
                </p>
                <div className="mt-auto flex gap-2 justify-between items-center">
                  <Byline article={item} />
                  <ArrowRight size={16} />
                </div>
              </Link>
            ))}
          </div>
          {matching.length > limit && (
            <div className="text-center mt-8">
              <button className="secondary" onClick={() => setLimit(limit + pageSize)}>
                Load more
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}

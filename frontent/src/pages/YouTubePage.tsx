import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CirclePlay } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Failure, Loading, SearchField } from "../components/common/Content";
import { VideoGrid, YouTubeNotice } from "../components/VideoGrid";
import { useResource } from "../hooks/useResource";
import type { VideoPage } from "../types/youtube";

function pageUrl(query: string, pageToken?: string) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (pageToken) params.set("pageToken", pageToken);
  return params.size ? "?" + params : "";
}

export default function YouTubePage() {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const token = params.get("pageToken") ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const input = draft ?? query;
  const editing = query !== input.trim();
  useEffect(() => {
    if (!editing) return;
    const timer = setTimeout(() => {
      setDraft(null);
      setParams(input.trim() ? { q: input.trim() } : {}, { replace: true });
    }, 650);
    return () => clearTimeout(timer);
  }, [input, editing, setParams]);
  const { data, error, retry } = useResource<VideoPage>(
    editing ? null : "/youtube/search" + pageUrl(query, token),
  );
  return (
    <main className="max-w-6xl mx-auto px-5 pt-10 sm:pt-14">
      <div className="flex items-center flex-wrap gap-5 justify-between mb-9">
        <h1 className="text-4xl font-semibold tracking-tight flex gap-3 items-center">
          <CirclePlay className="text-red-500 size-9!" /> YouTube
        </h1>
        <div className="w-full sm:max-w-md">
          <SearchField label="Search YouTube videos" value={input} onChange={setDraft} />
        </div>
      </div>
      <h2 className="text-xl font-semibold mb-5 break-words">
        {editing ? "Searching…" : query ? "Results for “" + query + "”" : "Popular on YouTube"}
      </h2>
      {error ? (
        <Failure error={error} retry={retry} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          <VideoGrid videos={data.items} />
          {!data.items.length && (
            <p role="status" className="text-muted">
              No playable videos on this page.
            </p>
          )}
          <div className="flex justify-center gap-4 mt-10">
            {token && (
              <Link className="secondary" to={"/youtube" + pageUrl(query, data.prevPageToken)}>
                <ArrowLeft /> Previous
              </Link>
            )}
            {data.nextPageToken && (
              <Link className="secondary" to={"/youtube" + pageUrl(query, data.nextPageToken)}>
                Next <ArrowRight />
              </Link>
            )}
          </div>
        </>
      )}
      {error && token && (
        <Link className="secondary mt-5" to={"/youtube" + pageUrl(query)}>
          First page
        </Link>
      )}
      <YouTubeNotice />
    </main>
  );
}

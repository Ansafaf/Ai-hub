import { useState } from "react";
import { Search } from "lucide-react";
import { useServices } from "../hooks/useResource";
import { categories, tools } from "../data/aiTools";
import HeroSection from "../components/home/HeroSection";
import ToolCard from "../components/home/ToolCard";
import { useOutletContext } from "react-router-dom";
import type { WebsiteStatuses } from "../hooks/useWebsiteStatus";
export default function HomePage() {
  const services = useServices();
  const { websites } = useOutletContext<{ websites: WebsiteStatuses }>();
  const [query, search] = useState("");
  const [category, select] = useState<(typeof categories)[number]>("All");
  const results = tools.filter(
    (t) =>
      (category === "All" || t.categories.includes(category)) &&
      [t.name, t.kind, t.description, ...t.categories]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <main>
      <HeroSection />
      <section
        id="tools"
        className="max-w-6xl px-5 mx-auto pb-20 pt-8 scroll-mt-16 border-t border-line"
      >
        <div className="flex flex-wrap gap-4 justify-between items-center">
          <h2 className="text-3xl font-semibold tracking-tight">
            Explore tools and services
          </h2>
          <label className="flex gap-2 items-center text-muted w-full sm:w-72 border border-line bg-side rounded-xl px-4 py-2.5 focus-within:border-violet-400">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search tools and services"
              placeholder="Search tools and services..."
              className="text-sm flex-1 min-w-0 outline-none!"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2 my-6">
          {categories.map((c) => (
            <button
              key={c}
              className="filter"
              aria-pressed={category === c}
              onClick={() => select(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((tool) => (
            <ToolCard key={tool.id} tool={tool} status={services.data?.[tool.id]} websiteStatus={websites[tool.id]?.status} />
          ))}
        </div>
        {!results.length && (
          <p role="status" className="py-10 text-center text-muted">
            No services match your search.{" "}
            <button
              onClick={() => {
                search("");
                select("All");
              }}
            >
              Clear filters
            </button>
          </p>
        )}
      </section>
    </main>
  );
}

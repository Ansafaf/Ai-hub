import { createHash } from "node:crypto";
import Parser from "rss-parser";
import { load } from "cheerio/slim";
import type { Article } from "../types/news.types.js";
import { providerRequest, RequestCache, ServiceError } from "./integrations.js";

const feed = new URL("https://www.middleeasteye.net/rss");
const parser = new Parser();
const cache = new RequestCache<Article[]>(2, 600_000);

function publisherUrl(raw?: string) {
  if (typeof raw !== "string" || !raw.trim() || !URL.canParse(raw, feed)) return;
  const url = new URL(raw, feed);
  if (url.origin === feed.origin && !url.username && !url.password) return url;
}

function text(raw: string) {
  return raw.replace(/\s+/g, " ").trim();
}

function plainText(raw: string) {
  const $ = load(raw);
  $("script,style,iframe,object,embed,svg,template,noscript").remove();
  return text($.root().text());
}

function normalize(item: Parser.Item, allowImages: boolean): Article | undefined {
  const link = publisherUrl(item.link);
  if (!link || typeof item.title !== "string") return;
  const title = plainText(item.title);
  if (!title) return;
  const html = typeof item.content === "string" ? item.content : "";
  const $ = load(html);
  $(
    "script,style,iframe,object,embed,svg,template,noscript,form,nav,aside,header,footer,.author,.field-field-cutline,.block-adsense,h2",
  ).remove();
  const lead =
    $(".field-field-subhead").first().text() ||
    $("p").first().text() ||
    ($("article").length ? "" : $.root().text());
  const excerpt = text(lead);
  const summary = excerpt.length > 480 ? excerpt.slice(0, 477).trimEnd() + "…" : excerpt;
  const section = link.pathname.split("/")[1]?.replace(/-/g, " ");
  const category =
    item.categories?.find((c) => typeof c === "string" && c.trim()) || section || "News";
  const image =
    allowImages &&
    publisherUrl(
      item.enclosure?.type?.startsWith("image/")
        ? item.enclosure.url
        : $("img").first().attr("src"),
    );
  const timestamp = Date.parse(item.isoDate || item.pubDate || "");
  return {
    id: createHash("sha256").update(link.href).digest("hex").slice(0, 24),
    source: "Middle East Eye",
    title,
    url: link.href,
    category: plainText(category).replace(/^./, (letter) => letter.toUpperCase()),
    summary,
    publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null,
    ...(image &&
      image.pathname.startsWith("/sites/default/files/") &&
      /\.(png|jpe?g|webp|avif)$/i.test(image.pathname) && { thumbnail: image.href }),
  };
}

export function latest() {
  if (process.env.MEE_FEED_AUTHORIZED !== "true")
    throw new ServiceError(
      503,
      "Middle East Eye republication permission has not been configured.",
    );
  const images = process.env.MEE_IMAGES_AUTHORIZED === "true";
  return cache.get(String(images), () =>
    providerRequest(
      "middle-east-eye",
      feed,
      { Accept: "application/rss+xml, application/xml" },
      async (body, status) => {
        if (status !== 200 || /<!DOCTYPE|<!ENTITY/i.test(body)) throw new Error("Invalid feed");
        const parsed = await parser.parseString(body);
        const unique = new Map<string, Article>();
        for (const item of parsed.items) {
          const article = normalize(item, images);
          if (article) unique.set(article.id, article);
        }
        if (parsed.items.length && !unique.size) throw new Error("Invalid feed items");
        return [...unique.values()].sort((a, b) =>
          (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""),
        );
      },
    ),
  );
}

export async function findArticle(id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new ServiceError(400, "Invalid article ID.");
  const item = (await latest()).find((entry) => entry.id === id);
  if (!item) throw new ServiceError(404, "This article is no longer in the latest feed.");
  return item;
}

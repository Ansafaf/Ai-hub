export interface Article {
  id: string;
  title: string;
  source: "Middle East Eye";
  url: string;
  category: string;
  publishedAt: string | null;
  summary: string;
  thumbnail?: string;
}

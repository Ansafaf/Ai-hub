import {
  Newspaper,
  Monitor,
  CirclePlay,
  Orbit,
  Sparkle,
  CodeXml,
  Globe,
  Eclipse as Ring,
} from "lucide-react";
import Logo from "../components/Logo";
export const categories = [
  "All",
  "Chat",
  "Coding",
  "Research",
  "Writing",
  "News",
  "Video",
  "Browser",
] as const;
export interface Tool {
  id: string;
  kind: "chat" | "website" | "browser";
  path?: string;
  name: string;
  description: string;
  categories: (typeof categories)[number][];
  icon: React.ComponentType<{ size: number }>;
  color: string;
}

export const tools: Tool[] = [
  {
    kind: "chat",
    id: "claude",
    name: "Claude",
    description: "Advanced reasoning, writing and coding assistance.",
    categories: ["Chat", "Coding", "Writing"],
    icon: Logo,
    color: "#D97757",
    path: "/chat/claude",
  },
  {
    kind: "browser",
    id: "demo",
    name: "Remote Browser",
    path: "/browse/demo",
    description: "Try a controlled test site in a private Chromium session on the server.",
    categories: ["Browser"],
    icon: Monitor,
    color: "#9270ee",
  },
  {
    kind: "website",
    id: "middle-east-eye",
    path: "/browse/middle-east-eye",
    name: "Middle East Eye",
    description: "Read the latest news, analysis and opinion from Middle East Eye.",
    categories: ["News"],
    icon: Newspaper,
    color: "#18bca4",
  },
  {
    kind: "website",
    id: "youtube",
    name: "YouTube",
    description: "Search for videos, watch live streams and explore channels on YouTube.",
    categories: ["Video"],
    icon: CirclePlay,
    color: "#ff414d",
  },
  {
    kind: "chat",
    id: "chatgpt",
    name: "ChatGPT",
    description: "General-purpose conversational AI assistant.",
    categories: ["Chat", "Coding"],
    icon: Orbit,
    color: "#19b98d",
  },
  {
    kind: "chat",
    id: "gemini",
    name: "Gemini",
    description: "Multimodal AI assistant.",
    categories: ["Chat"],
    icon: Sparkle,
    color: "#688aff",
  },
  {
    kind: "chat",
    id: "deepseek",
    name: "DeepSeek",
    description: "AI-powered reasoning and programming assistance.",
    categories: ["Coding"],
    icon: CodeXml,
    color: "#4779ff",
  },
  {
    kind: "chat",
    id: "perplexity",
    name: "Perplexity",
    description: "AI-powered search and research assistant.",
    categories: ["Research"],
    icon: Globe,
    color: "#29baba",
  },
  {
    kind: "chat",
    id: "grok",
    name: "Grok",
    description: "Conversational AI assistant.",
    categories: ["Chat"],
    icon: Ring,
    color: "currentColor",
  },
];

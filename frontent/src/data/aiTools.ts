import {
  Newspaper,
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
] as const;
export interface Tool {
  id: string;
  kind: "chat" | "news" | "video";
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
    kind: "news",
    id: "middle-east-eye",
    path: "/news/middle-east-eye",
    name: "Middle East Eye",
    description: "Browse the latest headlines and read news summaries by section.",
    categories: ["News"],
    icon: Newspaper,
    color: "#18bca4",
  },
  {
    kind: "video",
    id: "youtube",
    path: "/youtube",
    name: "YouTube",
    description: "Search videos, watch with the YouTube player and explore channels.",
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

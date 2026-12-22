import { Orbit, Sparkle, CodeXml, Globe, Eclipse as Ring } from "lucide-react";
import Logo from "../components/Logo";
export const categories = [
  "All",
  "Chat",
  "Coding",
  "Research",
  "Writing",
] as const;
export const tools = [
  {
    id: "claude",
    name: "Claude",
    description: "Advanced reasoning, writing and coding assistance.",
    categories: ["Chat", "Coding", "Writing"],
    icon: Logo,
    color: "#D97757",
    available: true,
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    description: "General-purpose conversational AI assistant.",
    categories: ["Chat", "Coding"],
    icon: Orbit,
    color: "#19b98d",
  },
  {
    id: "gemini",
    name: "Gemini",
    description: "Multimodal AI assistant.",
    categories: ["Chat"],
    icon: Sparkle,
    color: "#688aff",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    description: "AI-powered reasoning and programming assistance.",
    categories: ["Coding"],
    icon: CodeXml,
    color: "#4779ff",
  },
  {
    id: "perplexity",
    name: "Perplexity",
    description: "AI-powered search and research assistant.",
    categories: ["Research"],
    icon: Globe,
    color: "#29baba",
  },
  {
    id: "grok",
    name: "Grok",
    description: "Conversational AI assistant.",
    categories: ["Chat"],
    icon: Ring,
    color: "currentColor",
  },
];
export type Tool = (typeof tools)[number];

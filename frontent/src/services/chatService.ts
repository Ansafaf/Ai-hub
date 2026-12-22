import api from "./api";
import type { Message } from "../types/chat";

export async function reply(
  provider: string,
  messages: Message[],
  signal: AbortSignal,
): Promise<string> {
  if (import.meta.env.VITE_USE_MOCK === "true") {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, 1300 + Math.random() * 1300);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true },
      );
    });
    const prompt = messages.at(-1)!.content;
    if (/code|typescript|javascript/i.test(prompt))
      return "Here’s a **TypeScript** helper that removes duplicates while keeping the original order.\n\n```ts\nfunction unique<T>(items: T[]): T[] {\n  return [...new Set(items)]\n}\n\nunique([2, 1, 2]) // [2, 1]\n```\nA `Set` keeps only the first occurrence of each value.";
    if (/writing/i.test(prompt))
      return "**Try leading with the action.**\n\nBefore: A decision was made by the team.\n\nAfter: The team decided.\n\nPaste a paragraph and tell me who will read it.";
    if (/concept/i.test(prompt))
      return "Take **caching**. Imagine keeping your favorite book on your desk instead of walking to the library every time.\n\nA cache does the same for data. The tradeoff is that your copy can become outdated.";
    if (/ideas/i.test(prompt))
      return "Three **weekend project** ideas:\n\n- A recipe finder for leftover ingredients\n- A neighborhood walking tour with audio notes\n- A one-minute daily sketchbook";
    return "**Hello!** This is a sample reply in mock mode.\n\nTry asking for TypeScript code, a concept explanation, writing tips or project ideas.";
  }
  const { data } = await api.post<{ reply: string }>(
    "/chat",
    { provider, messages },
    { signal },
  );
  if (typeof data?.reply !== "string" || !data.reply.trim())
    throw Error("Empty reply");
  return data.reply;
}

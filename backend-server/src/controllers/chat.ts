import type { RequestHandler } from "express";
import { observe } from "../services/integrations.js";

type Message = { role: "user" | "assistant"; content: string };

export const chat: RequestHandler = async (req, res) => {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return res.sendStatus(503);
  const { provider, messages } = req.body ?? {};
  if (provider !== "claude" || !Array.isArray(messages) ||
      messages.at(-1)?.role !== "user" ||
      !messages.every(m => ["user", "assistant"].includes(m?.role) &&
        typeof m.content === "string" && m.content.trim())) {
    return res.sendStatus(400);
  }

  const controller = new AbortController();
  res.on("close", () => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(85000)]);
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      redirect: "error",
      signal,
      headers: {
        "content-type": "application/json",
        "anthropic-version": "2023-06-01",
        "x-api-key": key,
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5",
        max_tokens: 4096,
        messages: messages.map(({ role, content }: Message) => ({ role, content })),
      }),
    });
    if (!response.ok) {
      observe("claude", response.status);
      void response.body?.cancel().catch(() => {});
      return res.sendStatus([400, 401, 403, 413, 429].includes(response.status)
        ? response.status : 502);
    }
    const { content } = await response.json();
    const reply = content.filter((block: { type: string }) => block.type === "text")
      .map((block: { text: string }) => block.text).join("\n");
    if (!reply.trim()) throw new Error("Empty reply");
    observe("claude", 200);
    res.json({ reply });
  } catch {
    if (!controller.signal.aborted) {
      observe("claude", 502);
      res.sendStatus(signal.aborted ? 504 : 502);
    }
  }
};

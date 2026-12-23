import type { RequestHandler } from "express";
import { AeroLinkError, sendMessages, type ChatMessage } from "../services/aerolinkService.js";
import { observe } from "../services/integrations.js";

function validMessage(value: unknown): value is ChatMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "role" in value &&
    (value.role === "user" || value.role === "assistant") &&
    "content" in value &&
    typeof value.content === "string" &&
    value.content.trim().length > 0
  );
}

export const chat: RequestHandler<
  object,
  { reply: string } | { message: string },
  unknown
> = async (req, res) => {
  const body = req.body;
  if (
    !body ||
    typeof body !== "object" ||
    !("provider" in body) ||
    body.provider !== "claude" ||
    !("messages" in body) ||
    !Array.isArray(body.messages) ||
    !body.messages.length
  ) {
    return res.status(400).json({ message: "Expected a Claude conversation." });
  }

  const messages: unknown[] = body.messages;
  if (messages.length > 100) return res.status(413).json({ message: "Too many messages." });
  if (
    !messages.every(validMessage) ||
    messages[0]?.role !== "user" ||
    messages.at(-1)?.role !== "user"
  ) {
    return res.status(400).json({ message: "Invalid chat messages." });
  }
  if (messages.reduce((total, m) => total + m.content.length, 0) > 100_000)
    return res.status(413).json({ message: "Conversation too long." });

  const controller = new AbortController();
  const started = performance.now();
  const cancel = () => controller.abort();
  res.once("close", cancel);
  try {
    const reply = await sendMessages(messages, controller.signal);
    if (controller.signal.aborted) return;
    observe("claude", 200, Math.round(performance.now() - started));
    res.json({ reply });
  } catch (error) {
    if (controller.signal.aborted) return;
    const failure = error instanceof AeroLinkError ? error : new AeroLinkError("gateway");
    observe("claude", failure.status);
    // Only log fixed internal categories. Upstream errors can include private data.
    console.warn("AeroLink chat failed", { reason: failure.reason, status: failure.status });
    if (failure.retryAfter) res.set("Retry-After", String(failure.retryAfter));
    res.status(failure.status).json({ message: failure.message });
  } finally {
    res.off("close", cancel);
  }
};

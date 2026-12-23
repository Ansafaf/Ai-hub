import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { useSearchParams, useParams } from "react-router-dom";
import type { Chat, Message } from "../types/chat";
import { read, save } from "../utils/storage";
import { reply } from "../services/chatService";

export function useChat() {
  const { provider } = useParams();
  const [params, setParams] = useSearchParams();
  const id = params.get("id");
  const [chats, setChats] = useState(() => read<Chat[]>("chats", []));
  const active = chats.find((c) => c.id === id);
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  useEffect(() => save("chats", chats), [chats]);
  useEffect(() => () => request.current?.abort(), []);
  function stop() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setFailed("");
  }
  function select(next = "") {
    stop();
    setParams(next ? { id: next } : {});
  }
  function remove(key?: string) {
    if (!key || key === id) select();
    setChats((old) => old.filter((c) => key && c.id !== key));
  }
  function rename(key: string, title: string) {
    if (title.trim())
      setChats((old) =>
        old.map((c) => (c.id === key ? { ...c, title: title.trim() } : c)),
      );
  }
  async function send(text?: string) {
    if (request.current) return;
    const messages: Message[] = [...(active?.messages ?? [])];
    if (messages.at(-1)?.role === "assistant" && !text) messages.pop();
    if (text) messages.push({ role: "user", content: text });
    if (!messages.length) return;
    const chat: Chat = {
      id: active?.id ?? crypto.randomUUID?.() ??
        Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join(""),
      title:
        active?.title ?? messages[0].content.replace(/\s+/g, " ").slice(0, 55),
      messages,
      updated: Date.now(),
    };
    if (!active) setParams({ id: chat.id });
    setChats((old) => [chat, ...old.filter((c) => c.id !== chat.id)]);
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFailed("");
    try {
      const content = await reply(provider!, messages, controller.signal);
      if (!controller.signal.aborted)
        setChats((old) =>
          old.map((c) =>
            c.id === chat.id
              ? {
                  ...c,
                  messages: [...messages, { role: "assistant", content }],
                }
              : c,
          ),
        );
    } catch (error) {
      if (controller.signal.aborted) return;
      const status = isAxiosError(error) ? error.response?.status : undefined;
      const errors: Record<number, string> = {
        400: "Claude rejected the request. Check your API credits and conversation length.",
        401: "Claude authentication failed. Check the server configuration.",
        503: "The Claude service or its network connection is unavailable.",
        403: "Your API key lacks access to this Claude model.",
        413: "Conversation too long. Start a new chat.",
        429: "Claude rate limit reached. Try again later.",
      };
      setFailed(errors[status ?? 0] ?? "Could not get a reply from Claude.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  return { active, chats, select, rename, remove, send, stop, busy, failed };
}
export type ChatState = ReturnType<typeof useChat>;

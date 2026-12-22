import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import type { ChatState } from "../hooks/useChat";
import ChatMessage from "./ChatMessage";
import ThinkingIndicator from "./ThinkingIndicator";
export default function ChatWindow({ chat }: { chat: ChatState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [away, set] = useState(false);
  const pinned = useRef(true);
  const messages = chat.active!.messages;
  function down() {
    const el = ref.current!;
    el.scrollTop = el.scrollHeight;
  }
  useLayoutEffect(() => {
    if (pinned.current || chat.busy) down();
  }, [messages, chat.busy, chat.failed]);
  const retry = () => chat.send();
  return (
    <div className="flex-1 min-h-0 relative">
      <div
        ref={ref}
        className="overflow-auto h-full px-4"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 70;
          set(!pinned.current);
        }}
      >
        <div className="mx-auto max-w-[800px] space-y-7 py-6 wrap-anywhere">
          {messages.map((m, i) => (
            <ChatMessage
              key={i}
              message={m}
              retry={
                i === messages.length - 1 && !chat.busy ? retry : undefined
              }
            />
          ))}
          {chat.busy ? (
            <ThinkingIndicator />
          ) : (
            messages.at(-1)?.role === "user" && (
              <div role="status" className="text-muted">
                {chat.failed
                  ? chat.failed
                  : "Generation interrupted."}
                <button className="text-accent" onClick={retry}>
                  Retry
                </button>
              </div>
            )
          )}
        </div>
      </div>
      {away && (
        <button
          className="absolute left-1/2 -translate-x-1/2 bottom-3 bg-surface shadow-lg rounded-full!"
          title="Scroll to bottom"
          onClick={down}
        >
          <ArrowDown />
        </button>
      )}
    </div>
  );
}

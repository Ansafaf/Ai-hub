import { ArrowUp, Square } from "lucide-react";
import { type RefObject } from "react";
import type { ChatState } from "../hooks/useChat";
export default function ChatInput({
  input,
  value,
  change,
  chat,
}: {
  input: RefObject<HTMLTextAreaElement | null>;
  value: string;
  change: (s: string) => void;
  chat: ChatState;
}) {
  function submit() {
    if (chat.busy || !value.trim()) return;
    void chat.send(value.trim());
    change("");
    input.current?.focus();
  }
  return (
    <div className="mx-auto w-full max-w-[800px]">
      <div className="bg-surface rounded-[26px] p-3 shadow-md border border-line focus-within:border-muted/50">
        <textarea
          aria-label="Message"
          ref={input}
          rows={1}
          className="block w-full [field-sizing:content] resize-none px-2 pt-1 max-h-[28dvh] outline-none! placeholder:text-muted"
          placeholder="Ask anything..."
          value={value}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="flex justify-end mt-3">
          <button
            className="rounded-full! bg-accent! text-white disabled:opacity-55"
            disabled={!chat.busy && !value.trim()}
            title={chat.busy ? "Stop generating" : "Send"}
            onClick={chat.busy ? chat.stop : submit}
          >
            {chat.busy ? <Square fill="currentColor" size={16} /> : <ArrowUp />}
          </button>
        </div>
      </div>
      <p className="text-muted text-center text-xs mt-3">
        AI can make mistakes. Verify important information.
      </p>
    </div>
  );
}

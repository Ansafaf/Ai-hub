import Markdown from "react-markdown";
import { isValidElement } from "react";
import { RefreshCw } from "lucide-react";
import type { Message } from "../types/chat";
import { lazy, Suspense } from "react";
const CodeBlock = lazy(() => import("./CodeBlock"));
import CopyButton from "./CopyButton";
import Logo from "./Logo";
export default function ChatMessage({
  message,
  retry,
}: {
  message: Message;
  retry?: () => void;
}) {
  if (message.role === "user")
    return (
      <div className="ml-auto bg-surface w-fit max-w-[85%] px-5 py-3 rounded-3xl whitespace-pre-wrap">
        {message.content}
      </div>
    );
  return (
    <article className="flex gap-3">
      <Logo />
      <div className="min-w-0 flex-1 leading-7 markdown">
        <Markdown
          components={{
            pre: ({ children }) =>
              isValidElement<{ children: string; className?: string }>(
                children,
              ) ? (
                <Suspense fallback={<pre>{children}</pre>}>
                  <CodeBlock
                    code={String(children.props.children)}
                    language={
                      children.props.className?.replace("language-", "") ?? ""
                    }
                  />{" "}
                </Suspense>
              ) : (
                <pre>{children}</pre>
              ),
          }}
        >
          {message.content}
        </Markdown>
        <div className="flex text-muted mt-2">
          <CopyButton text={message.content} label="Copy response" />
          {retry && (
            <button title="Regenerate response" onClick={retry}>
              <RefreshCw size={16} />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

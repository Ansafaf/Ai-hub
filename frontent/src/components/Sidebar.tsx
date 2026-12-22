import { useState } from "react";
import {
  Search,
  Settings,
  SquarePen,
  Trash2,
  Pencil,
  X,
  MessageSquare,
} from "lucide-react";
import type { ChatState } from "../hooks/useChat";
import Logo from "./Logo";
export default function Sidebar({
  chat,
  close,
  settings,
  start,
}: {
  chat: ChatState;
  close: () => void;
  settings: () => void;
  start: (id?: string) => void;
}) {
  const [query, set] = useState("");
  const groups = ["Today", "Yesterday", "Previous 7 Days", "Older"];
  const dates = [0, 1, 8].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.setHours(0, 0, 0, 0);
  });
  const results = chat.chats.filter((c) =>
    [c.title, ...c.messages.map((m) => m.content)].some((s) =>
      s.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  return (
    <aside className="flex flex-col bg-side w-[268px] max-w-[88vw] h-full px-3 text-sm">
      <div className="flex items-center gap-2 px-2 h-16 shrink-0 text-base font-semibold">
        <Logo /> AI Hub
        <button
          className="ml-auto md:hidden!"
          title="Close sidebar"
          onClick={close}
        >
          <X />
        </button>
      </div>
      <button
        className="flex gap-3 items-center bg-surface py-3 px-3 mt-3"
        onClick={() => {
          set("");
          start();
        }}
      >
        <SquarePen className="text-accent" />
        New Chat
      </button>
      <label className="flex gap-3 items-center text-muted p-3 mt-1">
        <Search />
        <input
          className="min-w-0 flex-1 placeholder:text-muted"
          type="search"
          placeholder="Search conversations"
          aria-label="Search conversations"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <nav className="flex-1 overflow-y-auto">
        {!results.length && (
          <div className="text-muted text-center text-xs mt-12">
            <MessageSquare className="mx-auto mb-3" />
            {query ? "No results" : "No conversations yet"}
          </div>
        )}
        {groups.map((group, i) => {
          const items = results.filter(
            (c) => dates.filter((d) => c.updated < d).length === i,
          );
          return (
            items.length > 0 && (
              <section key={group}>
                <h2 className="px-3 mt-6 mb-2 text-xs text-muted">{group}</h2>
                {items.map((c) => (
                  <div
                    key={c.id}
                    className={
                      "flex items-center rounded-xl group " +
                      (chat.active === c ? "bg-surface" : "")
                    }
                  >
                    <button
                      className="truncate flex-1 text-left"
                      onClick={() => start(c.id)}
                    >
                      {c.title}
                    </button>
                    <div className="flex pointer-fine:opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        title="Rename conversation"
                        onClick={() =>
                          chat.rename(
                            c.id,
                            prompt("Rename conversation", c.title) ?? "",
                          )
                        }
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        title="Delete conversation"
                        onClick={() => {
                          if (confirm("Delete this conversation?"))
                            chat.remove(c.id);
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )
          );
        })}
      </nav>
      <button className="flex items-center gap-3 p-3 my-3" onClick={settings}>
        <Settings />
        Settings
      </button>
    </aside>
  );
}

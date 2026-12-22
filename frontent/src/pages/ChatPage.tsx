import { useState, useRef, useEffect } from "react";
import { useChat } from "../hooks/useChat";
import { useTheme } from "../hooks/useTheme";
import Sidebar from "../components/Sidebar";
import Header from "../components/Header";
import ChatInput from "../components/ChatInput";
import ChatWindow from "../components/ChatWindow";
import WelcomeScreen from "../components/WelcomeScreen";
import SettingsModal from "../components/SettingsModal";

export default function ChatPage() {
  const theme = useTheme();
  const chat = useChat();
  const [collapsed, collapse] = useState(false);
  const [mobile, drawer] = useState(false);
  const [settings, modal] = useState(false);
  const [value, change] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, [chat.active?.id]);
  useEffect(() => {
    const media = matchMedia("(min-width:768px)");
    function reset() {
      drawer(false);
    }
    media.addEventListener("change", reset);
    return () => media.removeEventListener("change", reset);
  }, []);
  function start(id?: string) {
    change("");
    drawer(false);
    chat.select(id);
    input.current?.focus();
  }
  const composer = (
    <ChatInput input={input} chat={chat} value={value} change={change} />
  );
  return (
    <div
      className={"flex h-dvh bg-main text-ink " + (theme.light ? "light" : "")}
      onKeyDown={(e) => {
        if (e.key === "Escape") drawer(false);
      }}
    >
      {mobile && (
        <button
          aria-label="Dismiss drawer"
          className="fixed inset-0 bg-black/60! z-10"
          onClick={() => drawer(false)}
        />
      )}
      <div
        className={
          "max-md:fixed inset-y-0 z-20 " +
          (mobile ? "" : "max-md:hidden ") +
          (collapsed ? "md:hidden" : "")
        }
      >
        <Sidebar
          chat={chat}
          close={() => drawer(false)}
          start={start}
          settings={() => {
            drawer(false);
            modal(true);
          }}
        />
      </div>
      <main inert={mobile} className="flex flex-col flex-1 min-w-0">
        <Header
          toggle={() =>
            matchMedia("(min-width:768px)").matches
              ? collapse(!collapsed)
              : drawer(!mobile)
          }
          light={theme.light}
          theme={() => theme.setLight(!theme.light)}
        />
        {chat.active ? (
          <>
            <ChatWindow key={chat.active.id} chat={chat} />
            <div className="p-4 pt-1">{composer}</div>
          </>
        ) : (
          <WelcomeScreen
            choose={(s) => {
              change(s + " ");
              input.current?.focus();
            }}
          >
            {composer}
          </WelcomeScreen>
        )}
      </main>
      {settings && (
        <SettingsModal
          theme={theme}
          close={() => modal(false)}
          clear={() => {
            change("");
            chat.remove();
          }}
        />
      )}
    </div>
  );
}

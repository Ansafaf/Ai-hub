import { lazy, Suspense, useState, useEffect } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Outlet,
  useOutletContext,
  useParams,
  useLocation,
} from "react-router-dom";
import Navbar from "./components/common/Navbar";
import SettingsModal from "./components/SettingsModal";
import { useServerStatus, type Server } from "./hooks/useServerStatus";
import { useRemoteBrowser, type RemoteBrowser } from "./hooks/useRemoteBrowser";
import { useWebsiteStatus } from "./hooks/useWebsiteStatus";
import { useTheme } from "./hooks/useTheme";
import { save } from "./utils/storage";
import { tools } from "./data/aiTools";
import HomePage from "./pages/HomePage";
import ChatPage from "./pages/ChatPage";
import NotFoundPage from "./pages/NotFoundPage";
import ServerStatusPage from "./pages/ServerStatusPage";

const NewsPage = lazy(() => import("./pages/NewsPage"));
const YouTubePage = lazy(() => import("./pages/YouTubePage"));
const WatchPage = lazy(() => import("./pages/WatchPage"));
const RemoteBrowserPage = lazy(() => import("./pages/RemoteBrowserPage"));

function Portal() {
  const theme = useTheme();
  const server = useServerStatus();
  const websites = useWebsiteStatus();
  const browser = useRemoteBrowser(websites.update);
  const [open, set] = useState(false);
  const { pathname, hash, key } = useLocation();
  const immersive = pathname === "/browse/middle-east-eye";
  const { close, phase } = browser;
  useEffect(() => {
    if (!/^\/browse\/(demo|middle-east-eye)$/.test(pathname) &&
        (phase === "starting" || phase === "connected" || phase === "reconnecting")) close();
  }, [pathname, close, phase]);
  useEffect(() => {
    if (hash === "#tools")
      document
        .getElementById("tools")
        ?.scrollIntoView({
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "instant"
            : "smooth",
        });
    else window.scrollTo(0, 0);
  }, [pathname, hash, key]);
  return (
    <div
      className={
        "portal min-h-dvh bg-main text-ink " + (theme.light ? "light" : "")
      }
    >
      {!immersive && <Navbar
        state={server.state}
        light={theme.light}
        toggle={() => theme.setLight(!theme.light)}
        settings={() => set(true)}
      />}
      <Suspense fallback={<p role="status" className="py-12 text-center text-muted">Loading…</p>}>
        <Outlet context={{ ...server, browser, websites: websites.statuses }} />
      </Suspense>
      {open && (
        <SettingsModal
          theme={theme}
          browser={browser}
          close={() => set(false)}
          clear={() => save("chats", [])}
        />
      )}
    </div>
  );
}
function ServerStatusPageWrapper() {
  return <ServerStatusPage {...useOutletContext<Server & { browser: RemoteBrowser }>()} />;
}
function Assistant() {
  const { provider } = useParams();
  return tools.some((t) => t.kind === "chat" && t.path && t.id === provider) ? (
    <ChatPage />
  ) : (
    <div className="portal min-h-dvh bg-main text-ink">
      <NotFoundPage provider />
    </div>
  );
}
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Portal />}>
          <Route index element={<HomePage />} />
          {import.meta.env.DEV && <Route path="browse/demo" element={<RemoteBrowserPage />} />}
          <Route path="browse/middle-east-eye" element={<RemoteBrowserPage />} />
          <Route path="youtube" element={<YouTubePage />} />
          <Route path="youtube/watch/:videoId" element={<WatchPage />} />
          <Route path="news/middle-east-eye" element={<NewsPage />} />
          <Route path="server-status" element={<ServerStatusPageWrapper />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="chat/:provider" element={<Assistant />} />
      </Routes>
    </BrowserRouter>
  );
}

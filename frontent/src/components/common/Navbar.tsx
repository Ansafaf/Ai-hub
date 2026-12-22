import { Link, NavLink } from "react-router-dom";
import { Layers, Sun, Moon, Settings } from "lucide-react";
import ServerIndicator from "./ServerIndicator";
import type { Server } from "../../hooks/useServerStatus";
export default function Navbar({
  state,
  light,
  toggle,
  settings,
}: {
  state: Server["state"];
  light: boolean;
  toggle: () => void;
  settings: () => void;
}) {
  return (
    <header className="sticky top-0 z-10 bg-main/85 backdrop-blur-xl border-b border-line">
      <div className="max-w-6xl mx-auto flex flex-wrap items-center px-4 py-3 gap-x-1 gap-y-2">
        <Link
          to="/"
          className="flex items-center gap-2 font-bold text-xl tracking-tight mr-auto"
        >
          <span className="primary p-2!">
            <Layers />
          </span>
          AI Hub
        </Link>
        <nav className="max-md:order-last max-md:w-full flex justify-center gap-6 text-sm text-muted md:mr-auto">
          <NavLink to="/">Home</NavLink>
          <Link to="/#tools">Explore Tools</Link>
          <NavLink to="/server-status">Server Status</NavLink>
        </nav>
        <Link to="/server-status" className="mr-1">
          <ServerIndicator state={state} />
        </Link>
        <button title="Toggle theme" onClick={toggle}>
          {light ? <Moon /> : <Sun />}
        </button>
        <button title="Settings" onClick={settings}>
          <Settings />
        </button>
      </div>
    </header>
  );
}

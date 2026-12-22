import { Link } from "react-router-dom";
import Logo from "./Logo";
import { ArrowLeft } from "lucide-react";
import { PanelLeft, Sun, Moon } from "lucide-react";
export default function Header({
  toggle,
  light,
  theme,
}: {
  toggle: () => void;
  light: boolean;
  theme: () => void;
}) {
  return (
    <header className="flex items-center gap-3 px-3 sm:px-5 h-16 shrink-0">
      <button title="Toggle sidebar" onClick={toggle}>
        <PanelLeft />
      </button>
      <Logo size={24} />
      <strong>Claude</strong>
      <Link
        to="/"
        aria-label="Back to Home"
        className="flex items-center gap-2 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft />
        <span className="hidden sm:inline">Back to Home</span>
      </Link>
      <button className="ml-auto" title="Toggle theme" onClick={theme}>
        {light ? <Moon /> : <Sun />}
      </button>
    </header>
  );
}

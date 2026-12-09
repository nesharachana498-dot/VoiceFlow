import { Menu, Moon, Sun } from "lucide-react";

interface Props { dark: boolean; onToggleTheme: () => void; onMenu: () => void }

export default function Navbar({ dark, onToggleTheme, onMenu }: Props) {
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-paper-line bg-paper/90 px-4 py-3 backdrop-blur dark:border-night-line dark:bg-night/90 md:justify-end md:px-8">
      <button className="btn-ghost md:hidden" onClick={onMenu} aria-label="Open menu"><Menu size={18} /></button>
      <button className="btn-ghost" onClick={onToggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}>
        {dark ? <Sun size={18} /> : <Moon size={18} />}
        <span className="hidden sm:inline">{dark ? "Light" : "Dark"}</span>
      </button>
    </header>
  );
}

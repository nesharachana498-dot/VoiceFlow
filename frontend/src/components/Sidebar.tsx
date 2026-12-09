import { AudioLines, History, X } from "lucide-react";
import { NavLink } from "react-router-dom";

const links = [
  { to: "/", label: "Transcribe", icon: AudioLines },
  { to: "/dashboard", label: "History", icon: History },
];

export default function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={onClose} aria-hidden />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 border-r border-paper-line bg-paper-card px-4 py-5 transition-transform dark:border-night-line dark:bg-night-card md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
        aria-label="Main navigation"
      >
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-tide text-white dark:bg-tide-glow dark:text-night">
              <AudioLines size={18} />
            </span>
            <span className="font-display text-lg font-bold tracking-tight">VoiceFlow AI</span>
          </div>
          <button className="md:hidden" onClick={onClose} aria-label="Close menu"><X size={20} /></button>
        </div>
        <nav className="space-y-1">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  isActive
                    ? "bg-tide-wash text-tide-strong dark:bg-night dark:text-tide-glow"
                    : "text-ink-soft hover:bg-paper dark:text-[#a9b8b4] dark:hover:bg-night"
                }`
              }
            >
              <Icon size={18} /> {label}
            </NavLink>
          ))}
        </nav>
        <p className="absolute bottom-5 left-4 right-4 text-xs leading-relaxed text-ink-faint">
          Runs on a self-hosted Whisper model. Your audio is never stored.
        </p>
      </aside>
    </>
  );
}

import { useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import Home from "./pages/Home";
import TranscriptionDetail from "./pages/TranscriptionDetail";

export default function App() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem("vf-theme", dark ? "dark" : "light"); } catch { /* private mode */ }
  }, [dark]);
  useEffect(() => setMenu(false), [pathname]);

  return (
    <div className="min-h-screen md:pl-60">
      <Sidebar open={menu} onClose={() => setMenu(false)} />
      <div className="flex min-h-screen flex-col">
        <Navbar dark={dark} onToggleTheme={() => setDark((d) => !d)} onMenu={() => setMenu(true)} />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-8 md:py-8">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/transcriptions/:id" element={<TranscriptionDetail />} />
            <Route path="*" element={<p className="py-20 text-center text-ink-soft">Page not found.</p>} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

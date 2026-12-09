import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Recorder from "../components/Recorder";
import TranscriptionCard from "../components/TranscriptionCard";
import { api } from "../services/api";
import type { Transcription } from "../types/transcription";

export default function Home() {
  const [recent, setRecent] = useState<Transcription[]>([]);
  const load = useCallback(() => {
    api.list({ page_size: 3 }).then((r) => setRecent(r.items)).catch(() => setRecent([]));
  }, []);
  useEffect(load, [load]);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="font-display text-3xl font-bold tracking-tight">Speak, and read it back instantly</h1>
        <p className="mt-1 max-w-prose text-ink-soft">
          Hindi, English or a mix of both. Words firm up as you talk; the last few may still change.
        </p>
      </header>
      <Recorder onSaved={load} />
      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-xl font-bold">Recent</h2>
          <Link to="/dashboard" className="text-sm font-semibold text-tide-strong hover:underline dark:text-tide-glow">View all</Link>
        </div>
        {recent.length === 0 ? (
          <p className="panel p-6 text-center text-sm text-ink-soft">Nothing saved yet. Record something and it will show up here.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">{recent.map((t) => <TranscriptionCard key={t.id} item={t} />)}</div>
        )}
      </section>
    </div>
  );
}

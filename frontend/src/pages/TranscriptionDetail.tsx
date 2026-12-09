import { ArrowLeft, Loader2, Pencil, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog";
import TranscriptionModal from "../components/TranscriptionModal";
import { api } from "../services/api";
import type { Transcription } from "../types/transcription";
import { formatDate, formatDuration, languageLabel } from "../utils/format";

export default function TranscriptionDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [item, setItem] = useState<Transcription | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setItem(null);
    api.get(id!).then(setItem).catch((e: Error) => setError(e.message));
  }, [id]);

  if (error) return (
    <div className="panel p-10 text-center">
      <p className="font-semibold">{error}</p>
      <Link to="/dashboard" className="mt-3 inline-block text-sm font-semibold underline">Back to history</Link>
    </div>
  );
  if (!item) return <div className="grid place-items-center py-20"><Loader2 className="animate-spin text-ink-soft" /></div>;

  const remove = async () => {
    setBusy(true);
    try { await api.remove(item.id); nav("/dashboard"); }
    catch (e) { setError((e as Error).message); setDeleting(false); setBusy(false); }
  };

  const meta: [string, string][] = [
    ["Language", languageLabel(item.language)],
    ["Recording length", formatDuration(item.duration)],
    ["Created", formatDate(item.created_at)],
    ["Last modified", formatDate(item.updated_at)],
  ];

  return (
    <div className="space-y-6">
      <Link to="/dashboard" className="inline-flex items-center gap-1 text-sm font-semibold text-ink-soft hover:underline"><ArrowLeft size={16} /> History</Link>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl font-bold tracking-tight">Transcription #{item.id}</h1>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => setEditing(true)}><Pencil size={16} /> Edit</button>
          <button className="btn-danger" onClick={() => setDeleting(true)}><Trash2 size={16} /> Delete</button>
        </div>
      </header>
      <dl className="panel grid grid-cols-2 gap-4 p-5 md:grid-cols-4">
        {meta.map(([k, v]) => (
          <div key={k}><dt className="text-xs text-ink-faint">{k}</dt><dd className="mt-0.5 font-semibold">{v}</dd></div>
        ))}
      </dl>
      <article className="panel whitespace-pre-wrap p-5 text-lg leading-relaxed">{item.transcription}</article>

      {editing && <TranscriptionModal item={item} onClose={() => setEditing(false)} onSaved={(t) => { setItem(t); setEditing(false); }} />}
      {deleting && <ConfirmDialog title="Delete this transcription?" body="This permanently removes it from your history. It cannot be undone."
        confirmLabel="Delete" busy={busy} onConfirm={remove} onCancel={() => setDeleting(false)} />}
    </div>
  );
}

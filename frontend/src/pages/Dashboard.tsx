import { ChevronLeft, ChevronRight, Loader2, Plus, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog";
import HistoryTable from "../components/HistoryTable";
import TranscriptionModal from "../components/TranscriptionModal";
import { api } from "../services/api";
import type { Transcription, TranscriptionList } from "../types/transcription";
import { LANGUAGE_LABELS } from "../utils/format";

const PAGE_SIZE = 10;

export default function Dashboard() {
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [language, setLanguage] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<TranscriptionList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Transcription | "new" | null>(null);
  const [deleting, setDeleting] = useState<Transcription | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => { const t = setTimeout(() => { setDebouncedQ(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);

  const load = useCallback(() => {
    setLoading(true);
    api.list({ page, page_size: PAGE_SIZE, q: debouncedQ, language, date_from: dateFrom, date_to: dateTo })
      .then((r) => { setData(r); setError(null); })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, debouncedQ, language, dateFrom, dateTo]);
  useEffect(load, [load]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const filtered = Boolean(debouncedQ || language || dateFrom || dateTo);

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.remove(deleting.id);
      setDeleting(null);
      if (data && data.items.length === 1 && page > 1) setPage(page - 1); else load();
    } catch (e) { setError((e as Error).message); setDeleting(null); }
    finally { setDeleteBusy(false); }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">History</h1>
          <p className="mt-1 text-ink-soft">
            <span className="font-display text-xl font-bold text-ink dark:text-white">{data?.total ?? "–"}</span>{" "}
            {data?.total === 1 ? "transcription" : "transcriptions"}{filtered && " match your filters"}
          </p>
        </div>
        <button className="btn-primary" onClick={() => setEditing("new")}><Plus size={16} /> New transcription</button>
      </header>

      <div className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative sm:col-span-2">
          <span className="sr-only">Search</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input className="field pl-9" placeholder="Search text…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="sr-only" htmlFor="lang">Language</label>
        <select id="lang" className="field" value={language} onChange={(e) => { setLanguage(e.target.value); setPage(1); }}>
          <option value="">All languages</option>
          {Object.entries(LANGUAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div className="flex items-center gap-2 text-sm">
          <input aria-label="From date" type="date" className="field" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
          <span className="text-ink-faint">to</span>
          <input aria-label="To date" type="date" className="field" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-ember-wash p-3 text-sm text-[#8a2512] dark:bg-[#3a1d17] dark:text-[#ffb4a3]">{error}</p>}

      {loading && !data ? (
        <div className="grid place-items-center py-16 text-ink-soft"><Loader2 className="animate-spin" /></div>
      ) : data && data.items.length === 0 ? (
        <div className="panel p-10 text-center">
          <p className="font-semibold">{filtered ? "No transcriptions match these filters." : "No transcriptions yet."}</p>
          <p className="mt-1 text-sm text-ink-soft">
            {filtered ? "Try a different search or clear the filters." : <>Record your first one on the <Link className="font-semibold underline" to="/">Transcribe</Link> page.</>}
          </p>
        </div>
      ) : data ? (
        <div className={loading ? "opacity-60 transition-opacity" : ""}>
          <HistoryTable items={data.items} onEdit={setEditing} onDelete={setDeleting} />
        </div>
      ) : null}

      {data && data.total > PAGE_SIZE && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pagination">
          <span className="text-ink-soft">Page {page} of {pages}</span>
          <div className="flex gap-2">
            <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /> Previous</button>
            <button className="btn-ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={16} /></button>
          </div>
        </nav>
      )}

      {editing && (
        <TranscriptionModal item={editing === "new" ? undefined : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }} />
      )}
      {deleting && (
        <ConfirmDialog title="Delete this transcription?" body="This permanently removes it from your history. It cannot be undone."
          confirmLabel="Delete" busy={deleteBusy} onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
      )}
    </div>
  );
}

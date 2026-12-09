import { Loader2 } from "lucide-react";
import { useState } from "react";
import { api } from "../services/api";
import type { Transcription } from "../types/transcription";
import { LANGUAGE_LABELS } from "../utils/format";

interface Props { item?: Transcription; onClose: () => void; onSaved: (t: Transcription) => void }

/** Create (no `item`) or edit (with `item`) a transcription record. */
export default function TranscriptionModal({ item, onClose, onSaved }: Props) {
  const [text, setText] = useState(item?.transcription ?? "");
  const [language, setLanguage] = useState(item?.language ?? "en");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = item
        ? await api.update(item.id, { transcription: text, language })
        : await api.create({ transcription: text, language });
      onSaved(saved);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" role="dialog" aria-modal="true">
      <div className="panel w-full max-w-lg p-5">
        <h2 className="font-display text-lg font-bold">{item ? "Edit transcription" : "New transcription"}</h2>
        <label className="mt-4 block text-sm font-semibold">Text
          <textarea className="field mt-1 min-h-[9rem] text-base" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label className="mt-3 block text-sm font-semibold">Language
          <select className="field mt-1" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {Object.entries(LANGUAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-ember">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn-primary" onClick={submit} disabled={busy || !text.trim()}>
            {busy && <Loader2 size={14} className="animate-spin" />} Save changes
          </button>
        </div>
      </div>
    </div>
  );
}

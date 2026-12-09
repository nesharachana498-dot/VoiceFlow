import { Eye, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { Transcription } from "../types/transcription";
import { formatDate, formatDuration, languageLabel } from "../utils/format";

interface Props { items: Transcription[]; onEdit: (t: Transcription) => void; onDelete: (t: Transcription) => void }

export default function HistoryTable({ items, onEdit, onDelete }: Props) {
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="border-b border-paper-line text-xs text-ink-faint dark:border-night-line">
          <tr>
            <th className="px-4 py-3 font-semibold">Transcription</th>
            <th className="px-4 py-3 font-semibold">Language</th>
            <th className="px-4 py-3 font-semibold">Length</th>
            <th className="px-4 py-3 font-semibold">Created</th>
            <th className="px-4 py-3 font-semibold">Modified</th>
            <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((t) => (
            <tr key={t.id} className="border-b border-paper-line last:border-0 dark:border-night-line">
              <td className="max-w-xs px-4 py-3"><p className="line-clamp-2">{t.transcription}</p></td>
              <td className="px-4 py-3">{languageLabel(t.language)}</td>
              <td className="px-4 py-3 tabular-nums">{formatDuration(t.duration)}</td>
              <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatDate(t.created_at)}</td>
              <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatDate(t.updated_at)}</td>
              <td className="whitespace-nowrap px-4 py-3 text-right">
                <Link to={`/transcriptions/${t.id}`} className="btn-ghost !p-2" aria-label="View"><Eye size={15} /></Link>{" "}
                <button className="btn-ghost !p-2" onClick={() => onEdit(t)} aria-label="Edit"><Pencil size={15} /></button>{" "}
                <button className="btn-ghost !p-2 !text-ember" onClick={() => onDelete(t)} aria-label="Delete"><Trash2 size={15} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

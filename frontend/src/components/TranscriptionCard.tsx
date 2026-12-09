import { Clock } from "lucide-react";
import { Link } from "react-router-dom";
import type { Transcription } from "../types/transcription";
import { formatDate, formatDuration, languageLabel } from "../utils/format";

export default function TranscriptionCard({ item }: { item: Transcription }) {
  return (
    <Link to={`/transcriptions/${item.id}`} className="panel block p-4 transition-colors hover:border-tide dark:hover:border-tide-glow">
      <p className="line-clamp-3 leading-relaxed">{item.transcription}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-faint">
        <span className="font-semibold text-tide-strong dark:text-tide-glow">{languageLabel(item.language)}</span>
        <span className="inline-flex items-center gap-1"><Clock size={12} /> {formatDuration(item.duration)}</span>
        <span>{formatDate(item.created_at)}</span>
      </div>
    </Link>
  );
}

import { useEffect, useRef } from "react";

interface Props {
  committed: string;
  partial: string;
  live: boolean;
  text: string;
  onTextChange: (v: string) => void;
  placeholder: string;
}

/** While recording: committed text (final) + partial text (may still change). Afterwards: editable. */
export default function LiveTranscription({ committed, partial, live, text, onTextChange, placeholder }: Props) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (live) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [committed, partial, live]);

  const base = "min-h-[11rem] max-h-80 w-full overflow-y-auto rounded-lg border border-paper-line bg-white p-4 text-lg leading-relaxed dark:border-night-line dark:bg-night";
  if (live) {
    return (
      <div ref={box} className={base} aria-live="polite" aria-label="Live transcription">
        {committed || partial ? (
          <>
            <span>{committed}</span>
            {partial && <span className="text-ink-faint"> {partial}</span>}
          </>
        ) : (
          <span className="text-ink-faint">Listening… start speaking.</span>
        )}
      </div>
    );
  }
  return (
    <textarea
      className={`${base} resize-y`}
      value={text}
      onChange={(e) => onTextChange(e.target.value)}
      placeholder={placeholder}
      aria-label="Transcription text"
    />
  );
}

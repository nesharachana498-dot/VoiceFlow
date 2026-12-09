import { AlertCircle, Check, Copy, Loader2, Mic, Pause, Play, Save, Square, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRecorder } from "../hooks/useRecorder";
import { useTranscribeSocket } from "../hooks/useWebSocket";
import { api } from "../services/api";
import type { LanguageMode } from "../types/transcription";
import { formatDuration, languageLabel } from "../utils/format";
import AudioWaveform from "./AudioWaveform";
import LiveTranscription from "./LiveTranscription";

const MODES: { value: LanguageMode; label: string }[] = [
  { value: "auto", label: "Auto-detect" },
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi (देवनागरी)" },
  { value: "hinglish", label: "Hinglish (Roman)" },
];

export default function Recorder({ onSaved }: { onSaved: () => void }) {
  const rec = useRecorder();
  const ws = useTranscribeSocket();
  const [mode, setMode] = useState<LanguageMode>("auto");
  const [text, setText] = useState("");
  const [autosave, setAutosave] = useState(true);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const autosaved = useRef(false);

  const recording = rec.state === "recording" || rec.state === "paused";
  const live = ws.status === "connecting" || ws.status === "live" || ws.status === "finalizing";

  // hand the text over to the editable box once the session is over
  useEffect(() => {
    if (ws.status === "done" && ws.final) setText(ws.final.text);
    if (ws.status === "error") setText(ws.committed);
  }, [ws.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // connection died while the mic is still on -> stop capturing
  useEffect(() => {
    if (ws.status === "error" && recording) void rec.stop();
  }, [ws.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (value = text, language = ws.language, duration = ws.duration) => {
    if (!value.trim()) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const body = { transcription: value, language, duration };
      const item = savedId ? await api.update(savedId, body) : await api.create(body);
      setSavedId(item.id);
      setSaveMsg("Saved to history.");
      onSaved();
    } catch (e) {
      setSaveMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  // step 12: save automatically when the final transcript arrives
  useEffect(() => {
    if (ws.status === "done" && ws.final && autosave && !autosaved.current && ws.final.text.trim()) {
      autosaved.current = true;
      void save(ws.final.text, ws.final.language, ws.final.duration);
    }
  }, [ws.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    ws.reset();
    setText("");
    setSavedId(null);
    setSaveMsg(null);
    autosaved.current = false;
    ws.open(mode);
    const ok = await rec.start(ws.sendAudio, () => ws.stop());
    if (!ok) ws.reset();
  };

  const stop = async () => {
    await rec.stop();
    ws.stop();
  };

  const clear = () => { ws.reset(); setText(""); setSavedId(null); setSaveMsg(null); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(live ? ws.committed + " " + ws.partial : text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { setSaveMsg("Copy is not available in this browser."); }
  };

  const status =
    rec.state === "requesting" ? "Waiting for microphone permission…"
    : ws.status === "connecting" && recording ? "Loading speech model…"
    : rec.state === "paused" ? "Paused"
    : recording ? "Listening"
    : ws.status === "finalizing" ? "Finishing last words…"
    : ws.status === "done" ? "Done"
    : ws.status === "error" ? "Stopped"
    : "Ready";
  const error = rec.error ?? ws.error;
  const shownText = live ? ws.committed + ws.partial : text;
  const busy = rec.state === "requesting" || rec.state === "stopping" || ws.status === "finalizing";

  return (
    <section className="panel p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`h-3 w-3 rounded-full ${rec.state === "recording" ? "animate-pulse bg-ember" : rec.state === "paused" ? "bg-amber-500" : "bg-ink-faint/50"}`} />
          <span className="text-sm font-semibold" role="status">{status}</span>
          <span className="font-display text-2xl tabular-nums tracking-tight">{formatDuration(rec.seconds)}</span>
          {ws.language !== "unknown" && (recording || ws.status === "done") && (
            <span className="rounded-full bg-tide-wash px-2.5 py-0.5 text-xs font-semibold text-tide-strong dark:bg-night dark:text-tide-glow">
              {languageLabel(ws.language)}
            </span>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-soft">
          Language
          <select className="field !w-auto" value={mode} disabled={recording || busy || live}
                  onChange={(e) => setMode(e.target.value as LanguageMode)}>
            {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
      </div>

      <div className="my-5"><AudioWaveform analyser={rec.analyser} active={rec.state === "recording"} /></div>

      <div className="mb-5 flex flex-wrap gap-2">
        {!recording ? (
          <button className="btn-primary" onClick={start} disabled={busy || live}>
            {rec.state === "requesting" ? <Loader2 size={16} className="animate-spin" /> : <Mic size={16} />}
            Start recording
          </button>
        ) : (
          <>
            {rec.state === "recording"
              ? <button className="btn-ghost" onClick={rec.pause}><Pause size={16} /> Pause</button>
              : <button className="btn-ghost" onClick={rec.resume}><Play size={16} /> Resume</button>}
            <button className="btn-danger" onClick={stop}><Square size={16} /> Stop recording</button>
          </>
        )}
      </div>

      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg bg-ember-wash p-3 text-sm text-[#8a2512] dark:bg-[#3a1d17] dark:text-[#ffb4a3]">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
        </div>
      )}
      {ws.notice && <p className="mb-3 text-sm text-ink-soft">{ws.notice}</p>}

      <LiveTranscription committed={ws.committed} partial={ws.partial} live={live} text={text}
        onTextChange={setText} placeholder="Your transcription will appear here as you speak." />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={() => save()} disabled={live || saving || !text.trim()}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
          {savedId ? "Update saved copy" : "Save transcription"}
        </button>
        <button className="btn-ghost" onClick={copy} disabled={!shownText.trim()}>
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy"}
        </button>
        <button className="btn-ghost" onClick={clear} disabled={recording || busy || (!shownText && ws.status === "idle")}>
          <Trash2 size={16} /> Clear
        </button>
        <label className="ml-auto flex items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" checked={autosave} onChange={(e) => setAutosave(e.target.checked)} />
          Save when I stop
        </label>
      </div>
      {saveMsg && <p className="mt-2 text-sm text-ink-soft" role="status">{saveMsg}</p>}
    </section>
  );
}

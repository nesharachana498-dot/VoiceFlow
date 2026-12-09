import { useCallback, useEffect, useRef, useState } from "react";

export type RecState = "idle" | "requesting" | "recording" | "paused" | "stopping";
const TARGET_RATE = 16000;

function resample(input: Float32Array, from: number): Float32Array {
  if (from === TARGET_RATE) return input;
  const ratio = from / TARGET_RATE;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio, i0 = Math.floor(pos), i1 = Math.min(i0 + 1, input.length - 1);
    out[i] = input[i0] * (1 - (pos - i0)) + input[i1] * (pos - i0);
  }
  return out;
}

function toInt16(f: Float32Array): Int16Array {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const v = Math.max(-1, Math.min(1, f[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

function micErrorMessage(e: unknown): string {
  const name = (e as DOMException)?.name;
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Microphone access is blocked. Allow it in your browser's site settings, then try again.";
  if (name === "NotFoundError") return "No microphone found. Connect one and try again.";
  if (name === "NotReadableError") return "The microphone is in use by another app.";
  return "Could not start the microphone.";
}

/** Captures the mic as 16 kHz mono PCM16 frames via an AudioWorklet (no MediaRecorder). */
export function useRecorder() {
  const [state, setState] = useState<RecState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const ctx = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const node = useRef<AudioWorkletNode | null>(null);
  const paused = useRef(false);
  const samples = useRef(0);
  const onFrame = useRef<(f: Int16Array) => void>(() => {});
  const onLost = useRef<() => void>(() => {});

  const teardown = useCallback(() => {
    node.current?.disconnect();
    node.current = null;
    stream.current?.getTracks().forEach((t) => t.stop()); // releases the mic indicator
    stream.current = null;
    if (ctx.current && ctx.current.state !== "closed") void ctx.current.close();
    ctx.current = null;
    setAnalyser(null);
  }, []);

  const start = useCallback(async (frame: (f: Int16Array) => void, lost?: () => void): Promise<boolean> => {
    setError(null);
    setSeconds(0);
    samples.current = 0;
    paused.current = false;
    onFrame.current = frame;
    onLost.current = lost ?? (() => {});
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access needs a secure page (HTTPS or localhost) and a modern browser.");
      return false;
    }
    setState("requesting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      let c: AudioContext;
      try { c = new AudioContext({ sampleRate: TARGET_RATE }); } catch { c = new AudioContext(); }
      ctx.current = c;
      await c.audioWorklet.addModule("/pcm-worklet.js");
      const src = c.createMediaStreamSource(stream.current);
      const an = c.createAnalyser();
      an.fftSize = 512;
      const worklet = new AudioWorkletNode(c, "pcm-capture");
      const mute = c.createGain();
      mute.gain.value = 0;
      src.connect(an);
      src.connect(worklet);
      worklet.connect(mute).connect(c.destination); // keeps the graph "pulled" without playing audio
      worklet.port.onmessage = (e: MessageEvent<Float32Array>) => {
        if (paused.current) return;
        const pcm = toInt16(resample(e.data, c.sampleRate));
        samples.current += pcm.length;
        setSeconds(samples.current / TARGET_RATE);
        onFrame.current(pcm);
      };
      node.current = worklet;
      stream.current.getAudioTracks()[0].onended = () => {
        teardown();
        setState("idle");
        setError("The microphone was disconnected.");
        onLost.current();
      };
      setAnalyser(an);
      setState("recording");
      return true;
    } catch (e) {
      teardown();
      setState("idle");
      setError(micErrorMessage(e));
      return false;
    }
  }, [teardown]);

  const pause = useCallback(() => { paused.current = true; setState("paused"); }, []);
  const resume = useCallback(() => { paused.current = false; setState("recording"); }, []);

  const stop = useCallback(async () => {
    setState("stopping");
    node.current?.port.postMessage("flush");
    await new Promise((r) => setTimeout(r, 80)); // let the last worklet frame arrive
    teardown();
    setState("idle");
  }, [teardown]);

  useEffect(() => teardown, [teardown]);
  return { state, seconds, error, analyser, start, pause, resume, stop };
}

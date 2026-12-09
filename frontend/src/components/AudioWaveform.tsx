import { useEffect, useRef } from "react";

interface Props { analyser: AnalyserNode | null; active: boolean }

/** Mirrored frequency bars drawn from the live mic AnalyserNode; a flat baseline when idle. */
export default function AudioWaveform({ analyser, active }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const g = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const bars = 48;
    const data = new Uint8Array(analyser?.frequencyBinCount ?? 0);
    const smooth = new Float32Array(bars);
    let raf = 0;
    const color = () => getComputedStyle(canvas).color;

    const draw = () => {
      const { width: w, height: h } = canvas;
      g.clearRect(0, 0, w, h);
      if (analyser && active) analyser.getByteFrequencyData(data);
      const gap = 3 * dpr, bw = (w - gap * (bars - 1)) / bars;
      g.fillStyle = color();
      for (let i = 0; i < bars; i++) {
        const idx = Math.floor((i / bars) * data.length * 0.6);
        const target = analyser && active ? data[idx] / 255 : 0;
        smooth[i] += (target - smooth[i]) * 0.35;
        const bh = Math.max(3 * dpr, smooth[i] * h * 0.95);
        g.globalAlpha = analyser && active ? 0.55 + smooth[i] * 0.45 : 0.3;
        g.beginPath();
        g.roundRect(i * (bw + gap), (h - bh) / 2, bw, bh, bw / 2);
        g.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [analyser, active]);

  return <canvas ref={ref} className="h-20 w-full text-tide dark:text-tide-glow" role="img" aria-label="Live audio waveform" />;
}

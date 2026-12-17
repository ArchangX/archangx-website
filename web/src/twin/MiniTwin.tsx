// The digital twin on the website: a React island (client:visible on digital-twin.astro, so Three.js loads only
// when the visitor scrolls to it). It owns the clock, the controls and the readout; scene/MiniTwinScene.ts draws.
// Everything shown is simulated: see README.md in this folder.
import { useEffect, useRef, useState } from 'react';
import { periodS, speedKmS } from './sim/orbit';
import { REG } from './sim/register';
import type { MiniTwinScene, Snapshot } from './scene/MiniTwinScene';

/**
 * Simulated seconds per real second. An orbit takes 95.5 minutes and a day 24 hours, so: 300x, an orbit in 19 s;
 * 1,200x, an orbit in 5 s and a day in 72 s; 3,000x, a day in 29 s.
 */
const SPEEDS = [300, 1200, 3000] as const;
const START_SPEED = 1200;
const READOUT_MS = 250;

const pad = (n: number) => String(n).padStart(2, '0');
const angle = (deg: number, pos: string, neg: string) => `${Math.abs(deg).toFixed(1)}° ${deg >= 0 ? pos : neg}`;

/** The epoch is noon UTC on the March equinox (sim/orbit.ts); there is no year. */
function clock(t: number): string {
  const s = Math.floor(t + 12 * 3600);
  return `Day ${Math.floor(s / 86400) + 1}, ${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)} UTC`;
}

export default function MiniTwin() {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(START_SPEED);
  const [now, setNow] = useState<Snapshot | null>(null);
  // the animation loop reads these without restarting
  const control = useRef({ playing: true, speed: START_SPEED });
  control.current = { playing, speed };

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false);
    let scene: MiniTwinScene | null = null;
    let frame = 0;
    let stopped = false;
    let visible = true;
    let t = 0;
    let last = performance.now();
    let shown = 0;

    const loop = (at: number) => {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (at - last) / 1000); // a background tab must not jump the clock
      last = at;
      if (!scene || !visible) return;
      if (control.current.playing) t += dt * control.current.speed;
      const snap = scene.update(t);
      scene.render();
      if (at - shown > READOUT_MS) { shown = at; setNow(snap); }
    };
    const resize = () => {
      const r = host.current!.getBoundingClientRect();
      scene?.resize(Math.round(r.width), Math.round(r.height));
    };
    const sizes = new ResizeObserver(resize);
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });

    import('./scene/MiniTwinScene')
      .then(m => m.MiniTwinScene.create(canvas.current!))
      .then(s => {
        if (stopped) { s.dispose(); return; }
        scene = s;
        resize();
        sizes.observe(host.current!);
        seen.observe(host.current!);
        frame = requestAnimationFrame(loop);
      })
      .catch(() => setFailed(true)); // no WebGL

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      sizes.disconnect();
      seen.disconnect();
      scene?.dispose();
    };
  }, []);

  const c = now?.contact;
  return (
    <figure className="twin" aria-label="Simulation of one orbit of the METATRON-SDC-01 satellite">
      <div className="twin-view" ref={host}>
        {failed
          ? <p className="twin-fallback">This browser cannot draw the 3D view (WebGL is off or not supported).</p>
          : <canvas ref={canvas} aria-hidden="true" />}
        <span className="twin-label">Simulated · illustrative</span>
      </div>
      <div className="twin-controls">
        <button type="button" className="twin-btn" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <span className="twin-speeds" role="group" aria-label="Speed">
          {SPEEDS.map(s => (
            <button type="button" key={s} className="twin-btn" aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s.toLocaleString('en-CA')}×</button>
          ))}
        </span>
        <span className="twin-hint">Drag to turn the globe</span>
      </div>
      <dl className="twin-readout">
        <div><dt>Simulated time</dt><dd>{now ? clock(now.t) : '–'}</dd></div>
        <div><dt>Over</dt><dd>{now ? `${angle(now.latDeg, 'N', 'S')}, ${angle(now.lonDeg, 'E', 'W')}` : '–'}</dd></div>
        <div><dt>Sunlight</dt><dd>{now ? (now.sunlit ? 'In sunlight: the arrays charge' : 'In Earth’s shadow: on battery') : '–'}</dd></div>
        <div><dt>Link to the ground</dt><dd className={c ? 'up' : undefined}>
          {now ? (c ? `${c.station.name}, ${c.elevationDeg.toFixed(0)}° above the horizon, ${Math.round(c.rangeKm).toLocaleString('en-CA')} km` : 'No station in view: results wait on board') : '–'}
        </dd></div>
      </dl>
      <figcaption>
        One satellite in a {REG.altitudeKm.value} km sun-synchronous orbit: {(periodS() / 60).toFixed(1)} minutes per orbit
        at {speedKmS().toFixed(2)} km/s, computed in your browser with the digital twin's orbit model. The orbit line is
        dimmed where it crosses Earth’s shadow. The three ground stations (Inuvik, Prince Albert, Gatineau) are
        illustrative sites, not a contracted network; a ring turns green while its station sees the satellite at least
        {' '}{REG.minElevationDeg.value}° above the horizon. No satellite has flown.
      </figcaption>
    </figure>
  );
}

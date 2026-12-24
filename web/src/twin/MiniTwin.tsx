// The digital twin on the website: a React island (client:visible on digital-twin.astro, so Three.js loads only
// when the visitor scrolls to it). It owns the clock, the controls and the readout; scene/MiniTwinScene.ts draws.
// Everything shown is simulated: see README.md in this folder.
import { useEffect, useRef, useState } from 'react';
import { periodS, speedKmS } from './sim/orbit';
import { REG } from './sim/register';
import type { MiniTwinScene, Snapshot } from './scene/MiniTwinScene';
import type { Lang } from '../i18n/lang';
import { translator, type Tr } from '../i18n/ui';

/**
 * Simulated seconds per real second. An orbit takes 95.5 minutes and a day 24 hours, so: 300x, an orbit in 19 s;
 * 1,200x, an orbit in 5 s and a day in 72 s; 3,000x, a day in 29 s.
 */
const SPEEDS = [300, 1200, 3000] as const;
const START_SPEED = 1200;
const READOUT_MS = 250;

const pad = (n: number) => String(n).padStart(2, '0');
const angle = (deg: number, pos: string, neg: string, num: (n: number, digits: number) => string) => `${num(Math.abs(deg), 1)}° ${deg >= 0 ? pos : neg}`;

/** The epoch is noon UTC on the March equinox (sim/orbit.ts); there is no year. */
function clock(t: number, tr: Tr): string {
  const s = Math.floor(t + 12 * 3600);
  return tr('Day {n}, {time} UTC', { n: Math.floor(s / 86400) + 1, time: `${pad(Math.floor(s / 3600) % 24)}:${pad(Math.floor(s / 60) % 60)}` });
}

export default function MiniTwin({ lang = 'en' }: { lang?: Lang }) {
  const tr = translator(lang);
  const num = (n: number, digits = 0) => n.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits });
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
    <figure className="twin" aria-label={tr('Simulation of one orbit of the METATRON-SDC-01 satellite')}>
      <div className="twin-view" ref={host}>
        {failed
          ? <p className="twin-fallback">{tr('This browser cannot draw the 3D view (WebGL is off or not supported).')}</p>
          : <canvas ref={canvas} aria-hidden="true" />}
        <span className="twin-label">{tr('Simulated · illustrative')}</span>
      </div>
      <div className="twin-controls">
        <button type="button" className="twin-btn" onClick={() => setPlaying(!playing)}>{tr(playing ? 'Pause' : 'Play')}</button>
        <span className="twin-speeds" role="group" aria-label={tr('Speed')}>
          {SPEEDS.map(s => (
            <button type="button" key={s} className="twin-btn" aria-pressed={speed === s} onClick={() => setSpeed(s)}>{num(s)}×</button>
          ))}
        </span>
        <span className="twin-hint">{tr('Drag to turn the globe')}</span>
      </div>
      <dl className="twin-readout">
        <div><dt>{tr('Simulated time')}</dt><dd>{now ? clock(now.t, tr) : '–'}</dd></div>
        <div><dt>{tr('Over')}</dt><dd>{now ? `${angle(now.latDeg, 'N', 'S', num)}, ${angle(now.lonDeg, 'E', lang === 'fr' ? 'O' : 'W', num)}` : '–'}</dd></div>
        <div><dt>{tr('Sunlight')}</dt><dd>{now ? tr(now.sunlit ? 'In sunlight: the arrays charge' : 'In Earth’s shadow: on battery') : '–'}</dd></div>
        <div><dt>{tr('Link to the ground')}</dt><dd className={c ? 'up' : undefined}>
          {now ? (c ? tr('{name}, {deg}° above the horizon, {km} km', { name: c.station.name, deg: num(c.elevationDeg), km: num(c.rangeKm) }) : tr('No station in view: results wait on board')) : '–'}
        </dd></div>
      </dl>
      <figcaption>
        {tr("One satellite in a {alt} km sun-synchronous orbit: {min} minutes per orbit at {speed} km/s, computed in your browser with the digital twin's orbit model. The orbit line is dimmed where it crosses Earth’s shadow. The three ground stations (Inuvik, Prince Albert, Gatineau) are illustrative sites, not a contracted network; a ring turns green while its station sees the satellite at least {elev}° above the horizon. No satellite has flown.",
          { alt: REG.altitudeKm.value, min: num(periodS() / 60, 1), speed: num(speedKmS(), 2), elev: REG.minElevationDeg.value })}
      </figcaption>
    </figure>
  );
}

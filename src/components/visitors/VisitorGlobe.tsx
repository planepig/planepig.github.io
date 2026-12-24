'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Pause, Play, RotateCcw } from 'lucide-react';
import { createMap, type Boundary, type Place, type View } from './globe-map';

export interface VisitorLocation {
  code: string;
  name: string;
  count: number;
  coordinates: number[] | null;
  localName?: string | null;
  regions?: VisitorLocation[];
}

const home: View = { longitude: 105, latitude: 22, zoom: 1 };
const byName = (a: VisitorLocation, b: VisitorLocation) => a.name.localeCompare(b.name, 'en');
const latitude = (value: number) => Math.max(-89, Math.min(89, value));

export default function VisitorGlobe({ locations }: { locations: VisitorLocation[] }) {
  const countries = useMemo(() => locations.map(country => ({
    ...country,
    regions: country.regions?.filter(region => region.name !== 'Unspecified region').sort(byName) ?? [],
  })).sort(byName), [locations]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const map = useRef<ReturnType<typeof createMap> | null>(null);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean } | null>(null);
  const [atlas, setAtlas] = useState<Boundary[] | null>(null);
  const [paused, setPaused] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [dark, setDark] = useState(false);
  const [selected, setSelected] = useState<{ code: string; region?: string } | null>(null);
  const view = useRef({ ...home });
  const redraw = useRef<(() => void) | null>(null);
  const active = countries.find(country => country.code === selected?.code);
  const province = active?.regions.find(region => region.code === selected?.region);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/visitor-atlas.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Map unavailable');
        return response.json();
      })
      .then(setAtlas)
      .catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const updateTheme = () => setDark(root.classList.contains('dark'));
    updateTheme();
    const observer = new MutationObserver(updateTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => setPaused(reduced.matches);
    updateMotion();
    reduced.addEventListener('change', updateMotion);
    return () => { observer.disconnect(); reduced.removeEventListener('change', updateMotion); };
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !atlas) return;
    const context = element.getContext('2d');
    if (!context) { setUnavailable(true); return; }
    map.current = createMap(context, atlas, countries);
    return () => { map.current = null; };
  }, [atlas, countries]);

  // Only render rotating frames while the globe is visible. A paused globe redraws on demand.
  useEffect(() => {
    const element = canvas.current;
    const globe = map.current;
    const context = element?.getContext('2d');
    if (!element || !globe || !context) return;
    let size = element.clientWidth;
    let frame = 0;
    let previous = 0;
    const selection = active ? { country: active, region: province } : null;
    const draw = () => globe.draw(view.current, size, dark, selection);
    const resize = new ResizeObserver(() => {
      size = element.clientWidth;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixels = Math.round(size * ratio);
      if (element.width !== pixels || element.height !== pixels) element.width = element.height = pixels;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    });
    resize.observe(element);
    let visible = false;
    function animate(now: number) {
      frame = 0;
      if (paused || now - previous >= 1000 / 30) {
        if (!paused && previous) view.current.longitude = (view.current.longitude + Math.min(now - previous, 66) * 0.003) % 360;
        previous = now;
        draw();
      }
      if (!paused) schedule();
    }
    function schedule() {
      if (visible && !frame) frame = requestAnimationFrame(animate);
    }
    redraw.current = schedule;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) schedule();
    });
    observer.observe(element);
    return () => {
      redraw.current = null;
      cancelAnimationFrame(frame);
      resize.disconnect();
      observer.disconnect();
    };
  }, [atlas, countries, paused, dark, active, province]);

  const changeView = (next: View) => {
    view.current = next;
    redraw.current?.();
  };
  const zoomBy = (step: number) => changeView({ ...view.current, zoom: Math.max(0.8, Math.min(2.4, view.current.zoom + step)) });

  const focus = ({ country, region }: Place) => {
    setSelected({ code: country.code, region: region?.code });
    setPaused(true);
    const coordinates = region?.coordinates ?? country.coordinates;
    if (coordinates) {
      changeView({ longitude: coordinates[1], latitude: coordinates[0], zoom: region ? 1.65 : 1 });
    }
  };

  useEffect(() => {
    const panel = list.current;
    const row = panel?.querySelector<HTMLElement>('button[aria-pressed="true"]')?.parentElement;
    if (!panel || !row) return;
    const offset = row.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    if (offset < 0 || offset + row.offsetHeight > panel.clientHeight) panel.scrollTop += offset;
  }, [active]);

  return <section className="grid overflow-hidden rounded-2xl border border-neutral-200/70 bg-neutral-50/40 lg:grid-cols-[1.65fr_1fr]" aria-label="Visitor locations">
    <div className="flex min-w-0 flex-col items-center justify-center px-3 py-6 sm:px-8">
      <div className="relative w-full max-w-[580px]">
        <canvas
          ref={canvas}
          className="block aspect-square w-full touch-none cursor-grab rounded-xl active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-accent"
          role="img"
          aria-label="Gold areas show where visitors come from. Drag or use arrow keys to rotate. Choose a place on the globe or in the list to explore."
          tabIndex={0}
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return;
            drag.current = { x: event.clientX, y: event.clientY, view: { ...view.current }, moved: false };
            event.currentTarget.setPointerCapture(event.pointerId);
            setPaused(true);
          }}
          onPointerMove={event => {
            const start = drag.current;
            if (!start || !event.isPrimary) return;
            const dx = event.clientX - start.x, dy = event.clientY - start.y;
            if (!start.moved && Math.hypot(dx, dy) < 5) return;
            start.moved = true;
            const scale = 125 / (event.currentTarget.clientWidth * start.view.zoom);
            changeView({ ...start.view, longitude: start.view.longitude - dx * scale, latitude: latitude(start.view.latitude + dy * scale) });
          }}
          onPointerUp={event => {
            if (!event.isPrimary || !drag.current) return;
            if (!drag.current.moved) {
              const box = event.currentTarget.getBoundingClientRect();
              const place = map.current?.pick(event.clientX - box.left, event.clientY - box.top);
              if (place) focus(place);
            }
            drag.current = null;
          }}
          onLostPointerCapture={() => { drag.current = null; }}
          onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            setPaused(true);
            changeView({ ...view.current,
              longitude: view.current.longitude + (event.key === 'ArrowLeft' ? -8 : event.key === 'ArrowRight' ? 8 : 0),
              latitude: latitude(view.current.latitude + (event.key === 'ArrowUp' ? 8 : event.key === 'ArrowDown' ? -8 : 0)),
            });
          }}
        />
        {!atlas || unavailable ? <p role="status" className="absolute inset-0 flex items-center justify-center px-10 text-center text-sm text-neutral-500">
          {unavailable ? 'The globe is unavailable. Explore visitor locations in the list.' : 'Loading globe…'}
        </p> : null}
        {active && <p role="status" className="pointer-events-none absolute inset-x-0 bottom-4 mx-auto w-fit max-w-[95%] rounded-lg bg-background/95 px-3 py-1.5 text-center text-xs font-medium text-primary shadow-sm">
          {province ? [province.name, province.localName].filter(Boolean).join(' ') + ' · ' : ''}{active.name}
        </p>}
      </div>
      <div className="flex items-center gap-3 text-xs text-neutral-500 sm:gap-4">
        <span>Drag to explore</span><span aria-hidden="true">·</span>
        <button className="flex items-center gap-1.5 hover:text-accent" onClick={() => setPaused(!paused)} aria-label={paused ? 'Resume globe rotation' : 'Pause globe rotation'}>
          {paused ? <Play size={12} /> : <Pause size={12} />}{paused ? 'Rotate' : 'Pause'}
        </button>
        <button className="p-1 hover:text-accent" aria-label="Zoom out" onClick={() => zoomBy(-0.2)}>−</button>
        <button className="p-1 hover:text-accent" aria-label="Zoom in" onClick={() => zoomBy(0.2)}>+</button>
        <button className="hover:text-accent" aria-label="Reset globe orientation" onClick={() => { changeView({ ...home }); setSelected(null); }}><RotateCcw size={13} /></button>
      </div>
    </div>
    <div className="min-w-0 border-t border-neutral-200/60 p-6 sm:p-8 lg:border-l lg:border-t-0">
      <h2 className="font-serif text-2xl font-semibold text-primary">Across the globe</h2>
      <p className="mt-2 mb-5 text-xs leading-5 text-neutral-500">
        <span aria-hidden="true" className="mr-2 inline-block size-2.5 rounded-sm bg-accent" />
        Select a gold area or a name to explore.
      </p>
      {countries.length ? <ul ref={list} className="max-h-[420px] overflow-y-auto pr-1">
        {countries.map(country => {
          const open = active === country;
          const details = country.regions.length > 0;
          return <li key={country.code} className="border-b border-neutral-200/70 last:border-0">
            <button
              onClick={() => open ? setSelected(null) : focus({ country })}
              aria-pressed={open}
              aria-expanded={details ? open : undefined}
              aria-controls={details ? 'locations-' + country.code : undefined}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-3 text-left text-sm text-primary hover:bg-neutral-100 ${open ? 'bg-accent/10 font-medium' : ''}`}>
              {country.name}
              {details && <ChevronDown aria-hidden="true" size={15} className={`text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`} />}
            </button>
            {details && <ul hidden={!open} id={'locations-' + country.code} className="my-1.5 ml-3 border-l border-accent/50 pl-3">
              {country.regions.map(region => <li key={region.code}>
                {region.coordinates ? <button onClick={() => focus({ country, region })} aria-pressed={province === region}
                  className={`block w-full rounded-md px-2 py-2 text-left text-xs hover:bg-neutral-100 ${province === region ? 'font-semibold text-primary bg-neutral-100' : 'text-neutral-600'}`}>
                  {region.name}{region.localName && <span className="ml-1.5 text-neutral-500">{region.localName}</span>}
                </button> : <div className="px-2 py-2 text-xs text-neutral-600">{region.name}</div>}
              </li>)}
            </ul>}
          </li>;
        })}
      </ul> : <p className="py-12 text-sm leading-7 text-neutral-500">Visitor locations will appear after the first statistics update.</p>}
    </div>
  </section>;
}

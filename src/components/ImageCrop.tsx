import { Move, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { KeyboardEvent, PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '../lib/format';
import type { Crop } from '../lib/media';
import { Button, Dialog } from './ui';

const MAX_ZOOM = 4;
/** The crop window is this share of the stage, so the rest of the photo shows dimmed around it. */
const WINDOW = 0.8;

/**
 * Lets someone move and zoom a photo inside a circle or rounded square before it is uploaded,
 * by dragging, pinching, scrolling, the slider or the keyboard. Returns the chosen square.
 */
export function CropDialog({ file, shape, busy, onCancel, onDone }: { file: File; shape: 'circle' | 'square'; busy: boolean; onCancel: () => void; onDone: (crop: Crop) => void }) {
  // Made inside the effect, so the address is never used after it has been released.
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(0);
  const [img, setImg] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  // Several pointer events can arrive before React draws again, so the latest zoom is kept here too.
  const zoomNow = useRef(1);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const [moving, setMoving] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setBox(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const win = box * WINDOW;
  const scaleFor = (z: number) => (img ? Math.max(win / img.w, win / img.h) * z : 1);
  const scale = scaleFor(zoom);

  /** Keeps the photo covering the whole window. */
  const clamp = (p: { x: number; y: number }, s = scale) => {
    if (!img) return p;
    const mx = Math.max(0, (img.w * s - win) / 2);
    const my = Math.max(0, (img.h * s - win) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };

  /** Zooms around the centre of the window. */
  const zoomTo = (next: number) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, next));
    const ratio = scaleFor(z) / scaleFor(zoomNow.current);
    zoomNow.current = z;
    setZoom(z);
    setAt((p) => clamp({ x: p.x * ratio, y: p.y * ratio }, scaleFor(z)));
  };

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomTo(zoomNow.current * Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  function down(e: PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setMoving(true);
  }

  function move(e: PointerEvent) {
    const list = pointers.current;
    const before = list.get(e.pointerId);
    if (!before) return;
    if (list.size === 1) {
      setAt((p) => clamp({ x: p.x + e.clientX - before.x, y: p.y + e.clientY - before.y }));
    } else if (list.size === 2) {
      const other = [...list.entries()].find(([id]) => id !== e.pointerId)![1];
      const apart = (a: { x: number; y: number }) => Math.hypot(a.x - other.x, a.y - other.y);
      zoomTo(zoomNow.current * (apart({ x: e.clientX, y: e.clientY }) / Math.max(1, apart(before))));
    }
    list.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function up(e: PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (!pointers.current.size) setMoving(false);
  }

  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) setAt((p) => clamp({ x: p.x + moves[e.key][0], y: p.y + moves[e.key][1] }));
    else if (e.key === '+' || e.key === '=') zoomTo(zoomNow.current + 0.2);
    else if (e.key === '-') zoomTo(zoomNow.current - 0.2);
    else return;
    e.preventDefault();
  }

  function done() {
    if (!img) return;
    const size = Math.min(img.w, img.h, win / scale);
    const x = Math.min(img.w - size, Math.max(0, img.w / 2 - (win / 2 + at.x) / scale));
    const y = Math.min(img.h - size, Math.max(0, img.h / 2 - (win / 2 + at.y) / scale));
    onDone({ x: Math.round(x), y: Math.round(y), size: Math.round(size) });
  }

  const round = shape === 'circle' ? 'rounded-full' : 'rounded-[18%]';
  return (
    <Dialog
      open
      onClose={() => !busy && onCancel()}
      title="Adjust photo"
      hint="Drag to move. Pinch, scroll or use the slider to zoom."
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>
          <Button loading={busy} disabled={!img} onClick={done}>Use photo</Button>
        </>
      }
    >
      <div
        ref={stage}
        tabIndex={0}
        role="application"
        aria-label="Photo position. Use the arrow keys to move and plus or minus to zoom."
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
        className={cn('relative mx-auto aspect-square w-full max-w-[22rem] touch-none overflow-hidden rounded-2xl bg-[#1b1917] select-none', moving ? 'cursor-grabbing' : 'cursor-grab')}
      >
        {url && <img
          src={url}
          alt=""
          draggable={false}
          onLoad={(e) => setImg({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onError={() => {
            toast.error('This image type is not supported here. Try a JPG or PNG.');
            onCancel();
          }}
          className={cn('pointer-events-none absolute top-1/2 left-1/2 max-w-none origin-center', !moving && 'transition-transform duration-150', !img && 'opacity-0')}
          style={{ transform: `translate(calc(-50% + ${at.x}px), calc(-50% + ${at.y}px))`, ...(img && { width: img.w * scale, height: img.h * scale }) }}
        />}
        <div className={cn('pointer-events-none absolute inset-[10%] shadow-[0_0_0_9999px_rgb(0_0_0/0.58)] ring-2 ring-white/85', round)}>
          <div className={cn('absolute inset-0 overflow-hidden transition-opacity duration-200', round, moving ? 'opacity-100' : 'opacity-0')}>
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
          </div>
        </div>
        {!moving && img && (
          <span className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 animate-in items-center gap-1.5 rounded-full bg-black/50 px-2.5 py-1 text-xs text-white backdrop-blur">
            <Move className="size-3.5" /> Drag to position
          </span>
        )}
      </div>
      <div className="mx-auto mt-5 flex max-w-[22rem] items-center gap-3">
        <button type="button" aria-label="Zoom out" className="text-soft hover:text-ink" onClick={() => zoomTo(zoom - 0.25)}><ZoomOut className="size-5" /></button>
        <input type="range" aria-label="Zoom" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} className="h-1.5 flex-1 accent-(--brand)" />
        <button type="button" aria-label="Zoom in" className="text-soft hover:text-ink" onClick={() => zoomTo(zoom + 0.25)}><ZoomIn className="size-5" /></button>
        <button type="button" aria-label="Start again" title="Start again" className="ml-1 text-soft hover:text-ink" onClick={() => { zoomNow.current = 1; setZoom(1); setAt({ x: 0, y: 0 }); }}><RotateCcw className="size-4" /></button>
      </div>
    </Dialog>
  );
}

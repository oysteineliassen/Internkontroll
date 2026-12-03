import { ActionIcon, Box, Button, Group, Modal, Text } from '@mantine/core';
import { IconArrowsMinimize, IconMinus, IconPlus } from '@tabler/icons-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clamp, DEFAULT_MARKER, loadImage, renderMarked } from '../lib/planMarker';
import type { PlanMarker } from '../lib/types';

type Marker = Omit<PlanMarker, 'attachment_id'>;
type Pt = { x: number; y: number };
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Merk plassering på plantegning.
 *  - Én finger hvor som helst flytter markøren (følger bevegelsen – fingeren dekker den ikke).
 *  - Klyp zoomer (og flytter) tegningen.
 *  - Klyp mens markøren flyttes (andre finger kommer til etter at den første har beveget seg) endrer størrelsen.
 *  - Knapper for + / − / tilpass (også for mus på nettsiden).
 */
export function PlanMarkerEditor({ opened, title, imageUrl, initial, onClose, onSave }: {
  opened: boolean; title: string; imageUrl: string | null; initial?: Marker | null;
  onClose: () => void; onSave: (m: Marker, images: { overview: Blob; detail: Blob }) => Promise<void> | void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [m, setM] = useState<Marker>(initial ?? DEFAULT_MARKER);
  const [view, setView] = useState({ s: 1, tx: 0, ty: 0 });
  const [busy, setBusy] = useState(false);
  const pointers = useRef(new Map<number, Pt>());
  const g = useRef<{ mode: 'idle' | 'move' | 'zoom' | 'resize' | 'hold'; moved: boolean; start?: Pt;
    d0?: number; s0?: number; t0?: Pt; p0?: Pt; size0?: number }>({ mode: 'idle', moved: false });

  useEffect(() => { if (opened) { setM(initial ?? DEFAULT_MARKER); setNat(null); } }, [opened, imageUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (!opened) return;
    const measure = () => { const r = box.current?.getBoundingClientRect(); if (r) setSize({ w: r.width, h: r.height }); };
    measure();
    const t = setTimeout(measure, 250); // etter at modalen har åpnet
    window.addEventListener('resize', measure);
    return () => { clearTimeout(t); window.removeEventListener('resize', measure); };
  }, [opened, nat]);

  // Tegningen tilpasses rammen; view = zoom og forskyvning
  const f = nat && size.w ? Math.min(size.w / nat.w, size.h / nat.h) : 1;
  const bw = nat ? nat.w * f : 0, bh = nat ? nat.h * f : 0;
  const fit = () => setView({ s: 1, tx: (size.w - bw) / 2, ty: (size.h - bh) / 2 });
  useEffect(() => { if (nat && size.w) fit(); }, [nat, size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps

  const local = (e: React.PointerEvent): Pt => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const zoomAt = (c: Pt, factor: number) => setView((v) => {
    const s = clamp(v.s * factor, 1, 8);
    const p = { x: (c.x - v.tx) / v.s, y: (c.y - v.ty) / v.s };
    return { s, tx: c.x - s * p.x, ty: c.y - s * p.y };
  });

  const down = (e: React.PointerEvent) => {
    box.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    const pts = [...pointers.current.values()];
    if (pts.length === 1) { g.current = { mode: 'move', moved: false, start: pts[0] }; return; }
    if (pts.length === 2) {
      const d0 = dist(pts[0], pts[1]);
      if (g.current.mode === 'move' && g.current.moved) g.current = { mode: 'resize', moved: true, d0, size0: m.size };
      else {
        const c = mid(pts[0], pts[1]);
        g.current = { mode: 'zoom', moved: true, d0, s0: view.s, t0: { x: view.tx, y: view.ty }, p0: { x: (c.x - view.tx) / view.s, y: (c.y - view.ty) / view.s } };
      }
    }
  };
  const move = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = local(e);
    pointers.current.set(e.pointerId, cur);
    const st = g.current;
    const pts = [...pointers.current.values()];
    if (st.mode === 'move' && pts.length === 1 && bw) {
      if (!st.moved && dist(cur, st.start!) > 4) st.moved = true;
      if (!st.moved) return;
      const dx = (cur.x - prev.x) / (view.s * bw), dy = (cur.y - prev.y) / (view.s * bh);
      setM((x) => ({ ...x, x: clamp(x.x + dx, 0, 1), y: clamp(x.y + dy, 0, 1) }));
    } else if (st.mode === 'zoom' && pts.length >= 2) {
      const d = dist(pts[0], pts[1]); const c = mid(pts[0], pts[1]);
      const s = clamp(st.s0! * d / st.d0!, 1, 8);
      setView({ s, tx: c.x - s * st.p0!.x, ty: c.y - s * st.p0!.y });
    } else if (st.mode === 'resize' && pts.length >= 2) {
      const d = dist(pts[0], pts[1]);
      setM((x) => ({ ...x, size: clamp(st.size0! * d / st.d0!, 0.005, 0.25) }));
    }
  };
  const up = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    // Etter klyp: ikke la den gjenværende fingeren flytte markøren før alle er løftet
    g.current = pointers.current.size === 0 ? { mode: 'idle', moved: false } : { mode: 'hold', moved: true };
  };
  const wheel = (e: React.WheelEvent) => { const r = box.current!.getBoundingClientRect(); zoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, e.deltaY < 0 ? 1.15 : 1 / 1.15); };

  async function save() {
    if (!imageUrl) return;
    setBusy(true);
    try {
      const img = await loadImage(imageUrl);
      await onSave(m, await renderMarked(img, m));
    } finally { setBusy(false); }
  }

  const ring = Math.max(2, 3 / view.s);
  return (
    <Modal opened={opened} onClose={onClose} fullScreen title={<Text fw={700}>{title}</Text>} padding={0}
      styles={{ body: { display: 'flex', flexDirection: 'column', height: 'calc(100dvh - 60px)' } }}>
      <Box ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}
        style={{ flex: 1, position: 'relative', overflow: 'hidden', touchAction: 'none', background: '#2B2D42', userSelect: 'none' }}>
        {imageUrl && (
          <div style={{ position: 'absolute', left: 0, top: 0, width: bw, height: bh, transformOrigin: '0 0', transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.s})` }}>
            <img src={imageUrl} alt="Plantegning" draggable={false} onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              style={{ width: '100%', height: '100%', display: 'block', background: 'white', pointerEvents: 'none' }} />
            {nat && (
              <svg width={bw} height={bh} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
                <circle cx={m.x * bw} cy={m.y * bh} r={m.size * bw + ring} fill="none" stroke="white" strokeWidth={ring} />
                <circle cx={m.x * bw} cy={m.y * bh} r={m.size * bw} fill="rgba(235,24,70,0.18)" stroke="#EB1846" strokeWidth={ring * 1.6} />
                <circle cx={m.x * bw} cy={m.y * bh} r={Math.max(2.5, ring)} fill="#EB1846" />
              </svg>
            )}
          </div>
        )}
        <Group gap={6} style={{ position: 'absolute', right: 10, top: 10 }} onPointerDown={(e) => e.stopPropagation()}>
          <ActionIcon variant="white" color="dark" size="lg" aria-label="Zoom inn" onClick={() => zoomAt({ x: size.w / 2, y: size.h / 2 }, 1.4)}><IconPlus size={18} /></ActionIcon>
          <ActionIcon variant="white" color="dark" size="lg" aria-label="Zoom ut" onClick={() => zoomAt({ x: size.w / 2, y: size.h / 2 }, 1 / 1.4)}><IconMinus size={18} /></ActionIcon>
          <ActionIcon variant="white" color="dark" size="lg" aria-label="Tilpass" onClick={fit}><IconArrowsMinimize size={18} /></ActionIcon>
        </Group>
      </Box>
      <Box p="sm" style={{ borderTop: '1px solid #E6EAEF', paddingBottom: 'calc(env(safe-area-inset-bottom) + 10px)' }}>
        <Text size="xs" c="dimmed" mb={8}>Én finger flytter markøren · klyp for å zoome · hold markøren og klyp med en finger til for å endre størrelsen</Text>
        <Group grow>
          <Button variant="default" size="md" onClick={onClose}>Avbryt</Button>
          <Button color="dark" size="md" loading={busy} onClick={() => void save()}>Lagre markering</Button>
        </Group>
      </Box>
    </Modal>
  );
}

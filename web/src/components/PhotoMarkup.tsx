import { ActionIcon, Box, Button, Group, Loader, Modal, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core';
import {
  IconArrowBackUp, IconArrowUpRight, IconCircle, IconHash, IconLetterT, IconPencil, IconSquare, IconTrash, IconZoomReset,
} from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  drawShape, hitTest, isMeaningful, MARK_COLORS, moveShape, nextNumber, renderMarked, resizeShape, shapeBounds, shapeHandles,
  type Markup, type Shape, type ShapeKind,
} from '../lib/markup';

const TOOLS: { t: ShapeKind; label: string; icon: ReactNode }[] = [
  { t: 'arrow', label: 'Pil', icon: <IconArrowUpRight size={22} /> },
  { t: 'ellipse', label: 'Ring', icon: <IconCircle size={22} /> },
  { t: 'rect', label: 'Rektangel', icon: <IconSquare size={22} /> },
  { t: 'pen', label: 'Frihånd', icon: <IconPencil size={22} /> },
  { t: 'text', label: 'Tekst', icon: <IconLetterT size={22} /> },
  { t: 'num', label: 'Nummer', icon: <IconHash size={22} /> },
];

interface View { s: number; x: number; y: number }

/**
 * Fullskjerm-redigering av et bilde: pil, ring, rektangel, frihånd, tekst og nummer.
 * Én finger tegner, to fingre zoomer og flytter. Brukes både i appen og på nettsiden.
 * onSave får det innbrente bildet og figurene (så markeringen kan endres senere fra originalen).
 */
export function PhotoMarkup({ image, initial, onSave, onClose, skipLabel }: {
  /** Originalbildet. */
  image: HTMLImageElement | null;
  initial?: Markup | null;
  onSave: (marked: Blob, markup: Markup) => Promise<void> | void;
  onClose: () => void;
  /** Tekst på avbryt-knappen (f.eks. «Hopp over» rett etter at bildet er tatt). */
  skipLabel?: string;
}) {
  const W = image?.naturalWidth ?? 1, H = image?.naturalHeight ?? 1;
  const [shapes, setShapesRaw] = useState<Shape[]>(() => (initial && initial.w === W && initial.h === H ? initial.shapes : []));
  // Angre-historikk: tilstanden før hver endring (ny figur, flytting, størrelse, farge, sletting)
  const history = useRef<Shape[][]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const setShapes = (f: (l: Shape[]) => Shape[]) => setShapesRaw((l) => { history.current.push(l); setCanUndo(true); return f(l); });
  /** Valgt figur (kan flyttes, endres størrelse på, få ny farge/tykkelse eller slettes). */
  const [sel, setSel] = useState<number | null>(null);
  const drag = useRef<{ i: number; h: number | null; start: [number, number]; orig: Shape; moved: boolean } | null>(null);
  const [tool, setTool] = useState<ShapeKind>('arrow');
  const [color, setColor] = useState(MARK_COLORS[0].value);
  const [width, setWidth] = useState(2);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [textAt, setTextAt] = useState<[number, number] | null>(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; mx: number; my: number; view: View } | null>(null);

  // Grunnskala: hele bildet synlig
  const fit = box.w && box.h ? Math.min(box.w / W, box.h / H) : 1;
  const scale = fit * view.s;
  const ox = (box.w - W * scale) / 2 + view.x;
  const oy = (box.h - H * scale) / 2 + view.y;

  // Modal monterer innholdet etter at effekten først kjører, så måling må hektes på selve elementet
  const ro = useRef<ResizeObserver | null>(null);
  const setWrap = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect(); ro.current = null;
    (wrap as React.MutableRefObject<HTMLDivElement | null>).current = el;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    ro.current = new ResizeObserver(measure); ro.current.observe(el); measure();
  }, []);
  useEffect(() => () => ro.current?.disconnect(), []);

  const paint = useCallback(() => {
    const cv = canvas.current; if (!cv || !image || !box.w) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(box.w * dpr); cv.height = Math.round(box.h * dpr);
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, box.w, box.h);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    ctx.drawImage(image, 0, 0, W, H);
    for (const s of shapes) drawShape(ctx, s, W, H);
    if (draft) drawShape(ctx, draft, W, H);
    const cur = sel !== null ? shapes[sel] : undefined;
    if (cur) {
      // Valgt figur: stiplet ramme + håndtak (tegnes bare her, ikke i det lagrede bildet)
      const px = 1 / scale, r = shapeBounds(cur, W, H), pad = 8 * px;
      ctx.save();
      ctx.lineWidth = 2 * px; ctx.setLineDash([6 * px, 4 * px]); ctx.strokeStyle = '#4dabf7';
      if (cur.t !== 'arrow') ctx.strokeRect(r.x0 - pad, r.y0 - pad, r.x1 - r.x0 + 2 * pad, r.y1 - r.y0 + 2 * pad);
      ctx.setLineDash([]);
      for (const h of shapeHandles(cur, W, H)) {
        ctx.beginPath(); ctx.arc(h[0], h[1], 9 * px, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 3 * px; ctx.strokeStyle = '#4dabf7'; ctx.stroke();
      }
      ctx.restore();
    }
  }, [image, box, ox, oy, scale, W, H, shapes, draft, sel]);
  useEffect(() => { paint(); }, [paint]);

  const toImage = (e: React.PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [Math.min(W, Math.max(0, (e.clientX - r.left - ox) / scale)), Math.min(H, Math.max(0, (e.clientY - r.top - oy) / scale))];
  };

  function down(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      // To fingre: zoom/flytt, avbryt figuren som var i gang
      setDraft(null);
      if (drag.current?.moved) { const d0 = drag.current; setShapesRaw((l) => l.map((x, j) => (j === d0.i ? d0.orig : x))); }
      drag.current = null;
      const [p, q] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(q.x - p.x, q.y - p.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2, view };
      return;
    }
    if (pointers.current.size > 2) return;
    const pt = toImage(e);
    const tol = 22 / scale; // fingerbredde, uavhengig av zoom
    // Håndtak på valgt figur → endre størrelse; trykk på en figur → velg og flytt
    const cur = sel !== null ? shapes[sel] : undefined;
    if (cur) {
      const h = shapeHandles(cur, W, H).findIndex((q) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) <= tol);
      if (h >= 0) { drag.current = { i: sel!, h, start: pt, orig: cur, moved: false }; return; }
      const r = shapeBounds(cur, W, H);
      if ((cur.t === 'text' || cur.t === 'num') && pt[0] >= r.x0 - tol && pt[0] <= r.x1 + tol && pt[1] >= r.y0 - tol && pt[1] <= r.y1 + tol) {
        drag.current = { i: sel!, h: null, start: pt, orig: cur, moved: false }; return;
      }
    }
    // Litt mindre margin for å gripe en figur enn for håndtak, så man kan tegne tett inntil andre figurer
    const hit = hitTest(shapes, pt, tol * 0.6, W, H);
    if (hit >= 0) { setSel(hit); drag.current = { i: hit, h: null, start: pt, orig: shapes[hit], moved: false }; return; }
    if (sel !== null) setSel(null); // trykk utenfor: fjern valget og tegn ny figur
    if (tool === 'text') { setTextAt(pt); setText(''); return; }
    if (tool === 'num') { setShapes((l) => { setSel(l.length); return [...l, { t: 'num', c: color, w: width, p: [pt], n: nextNumber(l) }]; }); return; }
    setDraft({ t: tool, c: color, w: width, p: tool === 'pen' ? [pt] : [pt, pt] });
  }
  function move(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [p, q] = [...pointers.current.values()];
      const st = pinch.current;
      const s = Math.min(8, Math.max(1, st.view.s * (Math.hypot(q.x - p.x, q.y - p.y) / (st.d || 1))));
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      setView({ s, x: st.view.x + (mx - st.mx), y: st.view.y + (my - st.my) });
      return;
    }
    const dg = drag.current;
    if (dg) {
      const pt = toImage(e);
      const next = dg.h === null ? moveShape(dg.orig, pt[0] - dg.start[0], pt[1] - dg.start[1]) : resizeShape(dg.orig, dg.h, pt, W, H);
      if (!dg.moved) { history.current.push(shapes); setCanUndo(true); dg.moved = true; }
      setShapesRaw((l) => l.map((x, j) => (j === dg.i ? next : x)));
      return;
    }
    if (!draft) return;
    const pt = toImage(e);
    setDraft((d) => (d ? { ...d, p: d.t === 'pen' ? [...d.p, pt] : [d.p[0], pt] } : d));
  }
  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) drag.current = null;
    if (draft && pointers.current.size === 0) {
      // Ny figur blir valgt, så den kan justeres med en gang
      if (isMeaningful(draft, W, H)) setShapes((l) => { setSel(l.length); return [...l, draft]; });
      setDraft(null);
    }
  }

  async function save() {
    if (!image) return;
    setSaving(true);
    try {
      const m: Markup = { v: 1, w: W, h: H, shapes };
      await onSave(await renderMarked(image, m), m);
    } finally { setSaving(false); }
  }

  return (
    <Modal opened onClose={onClose} fullScreen withCloseButton={false} padding={0} zIndex={400}
      styles={{ body: { height: '100dvh', display: 'flex', flexDirection: 'column', background: '#111' } }}>
      <Group justify="space-between" px="sm" py={8} wrap="nowrap" style={{ background: '#1f2430', paddingTop: 'max(8px, env(safe-area-inset-top))' }}>
        <Button variant="subtle" color="gray.3" px="xs" style={{ flex: 'none' }} onClick={onClose} disabled={saving}>{skipLabel ?? 'Avbryt'}</Button>
        <Text c="white" fw={600} truncate>Marker bilde</Text>
        <Button onClick={() => void save()} loading={saving} disabled={!image} color="red" style={{ flex: 'none' }}>Ferdig</Button>
      </Group>
      <Box ref={setWrap} style={{ flex: 1, position: 'relative', overflow: 'hidden', touchAction: 'none' }}>
        {!image && <Box pos="absolute" inset={0} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Loader color="gray" /></Box>}
        <canvas ref={canvas} aria-label="Bilde som markeres" style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair', touchAction: 'none' }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onWheel={(e) => setView((v) => ({ ...v, s: Math.min(8, Math.max(1, v.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15))) }))} />
        {view.s > 1 && (
          <ActionIcon pos="absolute" top={10} right={10} variant="filled" color="dark" size="lg" aria-label="Vis hele bildet" onClick={() => setView({ s: 1, x: 0, y: 0 })}>
            <IconZoomReset size={18} />
          </ActionIcon>
        )}
      </Box>
      <Box px="sm" pt={8} style={{ background: '#1f2430', paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}>
        <Group gap={6} justify="center" wrap="nowrap" style={{ overflowX: 'auto' }}>
          {TOOLS.map((x) => (
            <Tooltip key={x.t} label={x.label}>
              <ActionIcon size={46} radius="md" style={{ flex: '0 1 46px', minWidth: 40 }} variant={tool === x.t ? 'filled' : 'subtle'} color={tool === x.t ? 'gray.0' : 'gray.4'} c={tool === x.t ? '#1f2430' : undefined}
                aria-label={x.label} aria-pressed={tool === x.t} onClick={() => setTool(x.t)}>{x.icon}</ActionIcon>
            </Tooltip>
          ))}
        </Group>
        {/* Skal få plass også på smale telefoner (320 px): lufta og knappene krymper i stedet for å kuttes */}
        <Group gap={2} justify="space-between" mt={8} wrap="nowrap" maw={440} mx="auto">
          {MARK_COLORS.map((c) => (
            <UnstyledButton key={c.value} aria-label={c.label} aria-pressed={color === c.value} onClick={() => { setColor(c.value); if (sel !== null) setShapes((l) => l.map((x, j) => (j === sel ? { ...x, c: c.value } : x))); }}
              style={{ flex: '0 1 30px', minWidth: 22, aspectRatio: '1', borderRadius: '50%', background: c.value, border: color === c.value ? '3px solid #4dabf7' : '2px solid #868e96' }} />
          ))}
          <Box w={1} h={26} bg="gray.7" style={{ flex: 'none' }} />
          {[1, 2, 3].map((w) => (
            <UnstyledButton key={w} aria-label={['Tynn', 'Middels', 'Tykk'][w - 1]} aria-pressed={width === w} onClick={() => { setWidth(w); if (sel !== null) setShapes((l) => l.map((x, j) => (j === sel ? { ...x, w } : x))); }}
              style={{ flex: '0 1 34px', minWidth: 26, height: 34, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', background: width === w ? '#495057' : 'transparent' }}>
              <Box w={20} h={w * 2 + 1} bg="gray.2" style={{ borderRadius: 3 }} />
            </UnstyledButton>
          ))}
          <Box w={1} h={26} bg="gray.7" style={{ flex: 'none' }} />
          <ActionIcon size={36} variant="subtle" color="gray.3" aria-label="Angre" disabled={!canUndo}
            onClick={() => { const prev = history.current.pop(); if (prev) { setShapesRaw(prev); setSel(null); } setCanUndo(history.current.length > 0); }}><IconArrowBackUp size={20} /></ActionIcon>
          {sel !== null ? (
            <ActionIcon size={36} variant="filled" color="red" aria-label="Slett valgt figur" onClick={() => { const i = sel; setSel(null); setShapes((l) => l.filter((_, j) => j !== i)); }}><IconTrash size={20} /></ActionIcon>
          ) : (
            <ActionIcon size={36} variant="subtle" color="gray.3" aria-label="Fjern alle markeringer" disabled={!shapes.length} onClick={() => setShapes(() => [])}><IconTrash size={20} /></ActionIcon>
          )}
        </Group>
      </Box>
      <Modal opened={!!textAt} onClose={() => setTextAt(null)} title="Tekst på bildet" zIndex={410} centered>
        <TextInput data-autofocus placeholder="F.eks. Mangler skilt" value={text} maxLength={60} onChange={(e) => setText(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && text.trim() && textAt) { setShapes((l) => { setSel(l.length); return [...l, { t: 'text', c: color, w: width, p: [textAt], text: text.trim() }]; }); setTextAt(null); } }} />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setTextAt(null)}>Avbryt</Button>
          <Button disabled={!text.trim()} onClick={() => { if (textAt) setShapes((l) => { setSel(l.length); return [...l, { t: 'text', c: color, w: width, p: [textAt], text: text.trim() }]; }); setTextAt(null); }}>Legg til</Button>
        </Group>
      </Modal>
    </Modal>
  );
}

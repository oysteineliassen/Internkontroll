/*
 * Markering på bilder (pil, ring, rektangel, frihånd, tekst, nummer).
 * Figurene lagres som data i bildets koordinater (attachments.annotations), slik at
 * markeringen kan endres senere ut fra originalen. Det markerte bildet brennes inn som JPEG.
 */

export type ShapeKind = 'arrow' | 'ellipse' | 'rect' | 'pen' | 'text' | 'num';
export interface Shape {
  t: ShapeKind;
  /** Farge (hex). */
  c: string;
  /** Tykkelse 1–3. */
  w: number;
  /** Punkter i bildepiksler. arrow/ellipse/rect: [start, slutt]; pen: alle; text/num: [posisjon]. */
  p: [number, number][];
  text?: string;
  n?: number;
}
export interface Markup { v: 1; w: number; h: number; shapes: Shape[] }

export const MARK_COLORS = [
  { value: '#E53935', label: 'Rød' },
  { value: '#FDD835', label: 'Gul' },
  { value: '#FFFFFF', label: 'Hvit' },
  { value: '#111111', label: 'Svart' },
];

/** Strektykkelse i bildepiksler: skalerer med bildets størrelse, så den ser lik ut på store og små bilder. */
export const lineWidth = (w: number, imgW: number, imgH: number) => Math.max(3, (Math.max(imgW, imgH) / 150) * (w === 1 ? 0.6 : w === 3 ? 1.6 : 1));

/** Kontrastfarge til kant rundt tekst/nummer. */
const outline = (c: string) => (['#FFFFFF', '#FDD835'].includes(c.toUpperCase()) ? '#111111' : '#FFFFFF');

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape, imgW: number, imgH: number) {
  const lw = lineWidth(s.w, imgW, imgH);
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = s.c; ctx.fillStyle = s.c; ctx.lineWidth = lw;
  // Svak skygge gjør markeringen synlig på urolig bakgrunn
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = lw * 0.8;
  const [a, b] = s.p;
  switch (s.t) {
    case 'arrow': {
      if (!a || !b) break;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const head = lw * 4.5;
      const bx = b[0] - Math.cos(ang) * head * 0.6, by = b[1] - Math.sin(ang) * head * 0.6;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(bx, by); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(b[0], b[1]);
      ctx.lineTo(b[0] - head * Math.cos(ang - Math.PI / 7), b[1] - head * Math.sin(ang - Math.PI / 7));
      ctx.lineTo(b[0] - head * Math.cos(ang + Math.PI / 7), b[1] - head * Math.sin(ang + Math.PI / 7));
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'ellipse': {
      if (!a || !b) break;
      ctx.beginPath();
      ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(1, Math.abs(b[0] - a[0]) / 2), Math.max(1, Math.abs(b[1] - a[1]) / 2), 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'rect': {
      if (!a || !b) break;
      ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      break;
    }
    case 'pen': {
      if (!a) break;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]);
      for (const q of s.p.slice(1)) ctx.lineTo(q[0], q[1]);
      if (s.p.length === 1) ctx.lineTo(a[0] + 0.1, a[1]);
      ctx.stroke();
      break;
    }
    case 'text': {
      if (!a || !s.text) break;
      const size = lw * 5.5;
      ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.shadowBlur = 0;
      ctx.lineWidth = size * 0.22; ctx.strokeStyle = outline(s.c);
      ctx.strokeText(s.text, a[0], a[1]);
      ctx.fillText(s.text, a[0], a[1]);
      break;
    }
    case 'num': {
      if (!a) break;
      const r = lw * 4.2;
      ctx.beginPath(); ctx.arc(a[0], a[1], r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1.5, r * 0.14); ctx.strokeStyle = outline(s.c); ctx.stroke();
      ctx.fillStyle = outline(s.c);
      ctx.font = `700 ${r * 1.15}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(s.n ?? 1), a[0], a[1] + r * 0.05);
      break;
    }
  }
  ctx.restore();
}

/** Neste nummer for nummer-verktøyet. */
export const nextNumber = (shapes: Shape[]) => 1 + Math.max(0, ...shapes.filter((s) => s.t === 'num').map((s) => s.n ?? 0));

/** Er markeringen gyldig (ikke for liten til å være tilsiktet)? */
export function isMeaningful(s: Shape, imgW: number, imgH: number): boolean {
  if (s.t === 'text') return !!s.text?.trim();
  if (s.t === 'num') return true;
  const min = Math.max(imgW, imgH) / 80;
  if (s.t === 'pen') return s.p.length > 1;
  const [a, b] = s.p;
  return !!a && !!b && Math.hypot(b[0] - a[0], b[1] - a[1]) >= min;
}

/** Brenner inn markeringen: originalbildet + figurer, som JPEG (maks maxSide piksler på lengste side). */
export async function renderMarked(img: HTMLImageElement | ImageBitmap, m: Markup, maxSide = 2400): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(m.w, m.h));
  const cv = document.createElement('canvas');
  cv.width = Math.round(m.w * scale); cv.height = Math.round(m.h * scale);
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  ctx.scale(scale, scale);
  for (const s of m.shapes) drawShape(ctx, s, m.w, m.h);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Kunne ikke lage bildet'))), 'image/jpeg', 0.9));
}

/** Last et bilde (Blob eller URL) til et HTMLImageElement. */
export function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (typeof src !== 'string') URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { if (typeof src !== 'string') URL.revokeObjectURL(url); rej(new Error('Kunne ikke åpne bildet')); };
    img.src = url;
  });
}

/** Sti for ny markert versjon: samme mappe, eget navn (originalen blir liggende urørt). */
export const markedPath = (path: string, now = Date.now()) => path.replace(/(-m\d+)?(\.[a-z0-9]+)?$/i, `-m${now}.jpg`);

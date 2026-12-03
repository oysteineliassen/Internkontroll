import type { PlanMarker } from './types';

/*
 * Markør på plantegning: posisjon (x, y) og størrelse (radius) som andel av bildets bredde/høyde.
 * Markeringen lagres som bilder på avviket (oversikt + utsnitt) – så den vises overalt, også i rapporten –
 * og posisjonen lagres på avviket (plan_marker) så den kan flyttes senere.
 */

/** Plantegninger lagres i høyere oppløsning enn vanlige bilder. */
export const PLAN_MAX_SIDE = 3000;
export const DEFAULT_MARKER: Omit<PlanMarker, 'attachment_id'> = { x: 0.5, y: 0.5, size: 0.04 };
export const PLAN_CAPTION_PREFIX = 'Plantegning';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function drawMarker(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const lw = Math.max(3, r * 0.18);
  ctx.save();
  ctx.fillStyle = 'rgba(235, 24, 70, 0.18)';
  ctx.strokeStyle = '#EB1846';
  ctx.lineWidth = lw;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // Hvit kant utenfor, så ringen synes på mørke tegninger
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1.5, lw * 0.35);
  ctx.beginPath(); ctx.arc(cx, cy, r + lw * 0.75, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#EB1846';
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(3, lw * 0.7), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Kunne ikke lage bildet'))), 'image/jpeg', 0.85));

/** Oversikt (hele tegningen) og utsnitt rundt markøren, som JPEG. */
export async function renderMarked(img: HTMLImageElement | ImageBitmap, m: Omit<PlanMarker, 'attachment_id'>): Promise<{ overview: Blob; detail: Blob }> {
  const W = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const H = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const r = m.size * W;
  // Oversikt: hele tegningen, maks 1600 px
  const s1 = Math.min(1, 1600 / Math.max(W, H));
  const c1 = document.createElement('canvas');
  c1.width = Math.round(W * s1); c1.height = Math.round(H * s1);
  const x1 = c1.getContext('2d')!;
  x1.fillStyle = 'white'; x1.fillRect(0, 0, c1.width, c1.height);
  x1.drawImage(img, 0, 0, c1.width, c1.height);
  drawMarker(x1, m.x * c1.width, m.y * c1.height, Math.max(10, r * s1));
  // Utsnitt: firkant rundt markøren (minst 25 % av tegningen eller 6 × markøren), 1200 px
  const side = Math.min(Math.max(W, H), Math.max(Math.min(W, H) * 0.25, r * 6));
  const sx = clamp(m.x * W - side / 2, 0, Math.max(0, W - side));
  const sy = clamp(m.y * H - side / 2, 0, Math.max(0, H - side));
  const sw = Math.min(side, W), sh = Math.min(side, H);
  const s2 = 1200 / Math.max(sw, sh);
  const c2 = document.createElement('canvas');
  c2.width = Math.round(sw * s2); c2.height = Math.round(sh * s2);
  const x2 = c2.getContext('2d')!;
  x2.fillStyle = 'white'; x2.fillRect(0, 0, c2.width, c2.height);
  x2.drawImage(img, sx, sy, sw, sh, 0, 0, c2.width, c2.height);
  drawMarker(x2, (m.x * W - sx) * s2, (m.y * H - sy) * s2, r * s2);
  return { overview: await toBlob(c1), detail: await toBlob(c2) };
}

/** Last et bilde fra URL (blob:/https:) til et HTMLImageElement. */
export const loadImage = (url: string) => new Promise<HTMLImageElement>((res, rej) => {
  const i = new Image();
  i.crossOrigin = 'anonymous';
  i.onload = () => res(i); i.onerror = () => rej(new Error('Kunne ikke laste tegningen'));
  i.src = url;
});

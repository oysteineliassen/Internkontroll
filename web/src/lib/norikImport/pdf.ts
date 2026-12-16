import { toLinesY, type Box, type ImageRef, type PageLayout, type TextItem } from './parse';

type PdfJs = typeof import('pdfjs-dist');
let lib: Promise<PdfJs> | null = null;
/** pdf.js lastes først ved bruk. */
function pdfjs() {
  lib ??= (async () => {
    const [p, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    p.GlobalWorkerOptions.workerSrc = worker.default;
    return p;
  })();
  return lib;
}

const mul = (m: number[], n: number[]) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Rektangel for et bilde tegnet med gjeldende transformasjon (enhetskvadratet). */
function boxOf(t: number[]): Box {
  const xs = [t[4], t[0] + t[4], t[2] + t[4], t[0] + t[2] + t[4]];
  const ys = [t[5], t[1] + t[5], t[3] + t[5], t[1] + t[3] + t[5]];
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Leser tekstlinjer, Id-linjenes plassering og bilder per side – lokalt med pdf.js. */
export async function readPdf(data: ArrayBuffer) { return readPdfWith(await pdfjs(), data); }

export async function readPdfWith(p: Pick<PdfJs, 'OPS' | 'getDocument'>, data: ArrayBuffer): Promise<{ lines: string[][]; layout: PageLayout[]; items: TextItem[][] }> {
  const { OPS } = p;
  const doc = await p.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise;
  try {
    const lines: string[][] = []; const layout: PageLayout[] = []; const pageItems: TextItem[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      const items: TextItem[] = [];
      for (const i of tc.items) if ('str' in i) items.push({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.hypot(i.transform[2], i.transform[3]) });
      pageItems.push(items);
      const ly = toLinesY(items);
      lines.push(ly.map((l) => l.text));
      const idYs = ly.filter((l) => /^Id:\s*\d+/.test(l.text)).map((l) => l.y + 8);
      const images: Box[] = [];
      if (idYs.length || n >= 1) {
        const ops = await page.getOperatorList();
        let ctm = [1, 0, 0, 1, 0, 0]; const stack: number[][] = [];
        ops.fnArray.forEach((fn, i) => {
          const a = ops.argsArray[i];
          if (fn === OPS.save) stack.push(ctm);
          else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
          else if (fn === OPS.transform) ctm = mul(ctm, a as number[]);
          else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (Array.isArray(a?.[0])) ctm = mul(ctm, a[0] as number[]); }
          else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
          else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) images.push(boxOf(ctm));
        });
      }
      layout.push({ idYs, images });
      page.cleanup();
    }
    return { lines, layout, items: pageItems };
  } finally { await doc.destroy(); }
}

/** Klipper ut bildene fra de renderte sidene (JPEG). Rekkefølgen følger refs. */
export async function cropImages(data: ArrayBuffer, refs: ImageRef[], scale = 2.5): Promise<Blob[]> {
  const p = await pdfjs();
  const doc = await p.getDocument({ data: new Uint8Array(data.slice(0)), isEvalSupported: false }).promise;
  const out: Blob[] = new Array(refs.length);
  try {
    const pages = [...new Set(refs.map((r) => r.page))];
    for (const n of pages) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d')!;
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      for (let k = 0; k < refs.length; k++) {
        if (refs[k].page !== n) continue;
        const b = refs[k].box;
        const [x1, y1, x2, y2] = vp.convertToViewportRectangle([b.x, b.y, b.x + b.w, b.y + b.h]);
        const x = Math.max(0, Math.floor(Math.min(x1, x2))), y = Math.max(0, Math.floor(Math.min(y1, y2)));
        const w = Math.min(canvas.width - x, Math.ceil(Math.abs(x2 - x1))), h = Math.min(canvas.height - y, Math.ceil(Math.abs(y2 - y1)));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d')!.drawImage(canvas, x, y, w, h, 0, 0, w, h);
        out[k] = await new Promise<Blob>((res, rej) => c.toBlob((bl) => (bl ? res(bl) : rej(new Error('Kunne ikke lage bilde'))), 'image/jpeg', 0.88));
      }
      page.cleanup();
    }
    return out;
  } finally { await doc.destroy(); }
}

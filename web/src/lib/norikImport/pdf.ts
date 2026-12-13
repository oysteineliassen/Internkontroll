import { toLines, type TextItem } from './parse';

/** Leser tekstlinjene per side fra en PDF – lokalt med pdf.js (lastes først ved bruk). */
export async function pdfLines(data: ArrayBuffer): Promise<string[][]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
  try {
    const pages: string[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const tc = await (await doc.getPage(n)).getTextContent();
      const items: TextItem[] = [];
      for (const i of tc.items) if ('str' in i) items.push({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width });
      pages.push(toLines(items));
    }
    return pages;
  } finally { await doc.destroy(); }
}

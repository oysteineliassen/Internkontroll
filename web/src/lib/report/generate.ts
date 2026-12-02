import dayjs from 'dayjs';
import { loadPdfAppendices, loadReportData, type ReportSource } from './load';

/** Lager PDF i nettleseren og laster den ned. Biblioteket lastes først ved bruk (holder resten av siden rask). */
/**
 * [source]: nettsiden henter fra Supabase; mobilappen fra telefonens lokale database (virker uten nett).
 * Opplastede PDF-er flettes inn bakerst (i appen fra telefonen, eller fra Supabase hvis filen ikke ligger lokalt).
 */
export async function downloadInspectionReport(inspectionId: string, source?: ReportSource): Promise<void> {
  const [{ pdf }, { ReportDocument, registerReportFonts }, regular, bold, data] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./ReportDocument'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url'),
    loadReportData(inspectionId, source),
  ]);
  registerReportFonts(regular.default, bold.default);
  const { createElement } = await import('react');
  const doc = createElement(ReportDocument, { data }) as unknown as Parameters<typeof pdf>[0];
  let blob = await pdf(doc).toBlob();

  // Opplastede PDF-er («Last opp fil») legges bakerst i rapporten
  const appendices = source ? ((await source.pdfAppendices?.(inspectionId)) ?? []) : await loadPdfAppendices(inspectionId);
  if (appendices.length) {
    const { PDFDocument } = await import('pdf-lib');
    const merged = await PDFDocument.load(await blob.arrayBuffer());
    for (const a of appendices) {
      try {
        const src = await PDFDocument.load(a.bytes, { ignoreEncryption: true });
        const pages = await merged.copyPages(src, src.getPageIndices());
        pages.forEach((p) => merged.addPage(p));
      } catch {
        // En skadet/kryptert PDF skal ikke stoppe rapporten
        console.warn('Kunne ikke flette inn', a.name);
      }
    }
    const bytes = await merged.save();
    blob = new Blob([bytes], { type: 'application/pdf' });
  }

  const safe = (v: string | null | undefined) => (v ?? '').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');
  const date = dayjs(data.inspection.completedAt ?? data.inspection.startedAt).format('YYYY-MM-DD');
  const filename = [data.inspection.controlNumber, safe(data.inspection.title), safe(data.customer?.name), safe(data.installation.name), date].filter(Boolean).join('_') + '.pdf';

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

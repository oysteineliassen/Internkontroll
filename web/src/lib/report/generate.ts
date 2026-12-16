import { disciplineLabel } from '../labels';
import { loadPdfAppendices, loadReportData, tenantView, type ReportSource, type TenantReportOptions } from './load';

/** Lager PDF i nettleseren og laster den ned. Biblioteket lastes først ved bruk (holder resten av siden rask). */
/**
 * [source]: nettsiden henter fra Supabase; mobilappen fra telefonens lokale database (virker uten nett).
 * Opplastede PDF-er flettes inn bakerst (i appen fra telefonen, eller fra Supabase hvis filen ikke ligger lokalt).
 */
export async function renderInspectionReport(inspectionId: string, source?: ReportSource, tenant?: TenantReportOptions): Promise<{ blob: Blob; filename: string }> {
  const [{ pdf }, { ReportDocument, registerReportFonts }, regular, bold, data] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./ReportDocument'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url'),
    loadReportData(inspectionId, source).then((d) => (tenant ? tenantView(d, tenant) : d)),
  ]);
  registerReportFonts(regular.default, bold.default);
  const { createElement } = await import('react');
  const doc = createElement(ReportDocument, { data }) as unknown as Parameters<typeof pdf>[0];
  let blob = await pdf(doc).toBlob();

  // Opplastede PDF-er («Last opp fil») legges bakerst i rapporten
  const appendices = tenant && !tenant.withForms ? [] : source ? ((await source.pdfAppendices?.(inspectionId)) ?? []) : await loadPdfAppendices(inspectionId);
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

  const filename = reportFilename(data.inspection.controlNumber, data.building?.name, data.installation.discipline);
  return { blob, filename: tenant ? filename.replace(/\.pdf$/, ` - ${tenant.tenant.name.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`) : filename };
}

/**
 * Filnavn: «<kontrollnr> <bygg> - <fag>.pdf», f.eks. «2611 Blokk A - Brannalarm.pdf».
 * Mellomrom og æøå beholdes; bare tegn som ikke er lov i filnavn, fjernes.
 */
export function reportFilename(controlNo: string | null | undefined, building: string | null | undefined, discipline: string | null | undefined): string {
  const clean = (v: string | null | undefined) => (v ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const head = [clean(controlNo), clean(building)].filter(Boolean).join(' ');
  const fag = clean(discipline ? disciplineLabel(discipline) : '');
  return `${[head, fag].filter(Boolean).join(' - ') || 'Rapport'}.pdf`;
}

/** Like navn i samme utskrift får «(2)», «(3)» … */
export function uniqueName(name: string, taken: Set<string>): string {
  let out = name;
  for (let i = 2; taken.has(out.toLowerCase()); i++) out = name.replace(/\.pdf$/i, ` (${i}).pdf`);
  taken.add(out.toLowerCase());
  return out;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadInspectionReport(inspectionId: string, source?: ReportSource, tenant?: TenantReportOptions): Promise<void> {
  const { blob, filename } = await renderInspectionReport(inspectionId, source, tenant);
  saveBlob(blob, filename);
}

/** Flere rapporter: én PDF-fil per kontroll, lastes ned etter tur. Returnerer antall som feilet. */
export async function downloadInspectionReports(ids: string[], onProgress?: (done: number) => void): Promise<number> {
  const taken = new Set<string>();
  let failed = 0;
  for (let i = 0; i < ids.length; i++) {
    try {
      const { blob, filename } = await renderInspectionReport(ids[i]);
      saveBlob(blob, uniqueName(filename, taken));
      await new Promise((r) => setTimeout(r, 400)); // nettleseren må rekke å starte hver nedlasting
    } catch (e) {
      console.warn('Rapport feilet', ids[i], e);
      failed++;
    }
    onProgress?.(i + 1);
  }
  return failed;
}

import dayjs from 'dayjs';
import { loadReportData } from './load';

/** Lager PDF i nettleseren og laster den ned. Biblioteket lastes først ved bruk (holder resten av siden rask). */
export async function downloadInspectionReport(inspectionId: string): Promise<void> {
  const [{ pdf }, { ReportDocument, registerReportFonts }, regular, bold, data] = await Promise.all([
    import('@react-pdf/renderer'),
    import('./ReportDocument'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url'),
    loadReportData(inspectionId),
  ]);
  registerReportFonts(regular.default, bold.default);
  const { createElement } = await import('react');
  const doc = createElement(ReportDocument, { data }) as unknown as Parameters<typeof pdf>[0];
  const blob = await pdf(doc).toBlob();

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

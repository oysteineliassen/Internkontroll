import { categoryPatch, choicePatch, gradeInfo } from '../labels';
import type { NorikFinding, NorikReport } from './parse';

const KIND_LABEL = { avvik: 'Avvik', anbefaling: 'Anbefaling', observasjon: 'Observasjon' } as const;

/** Grad/type i appen fra Norik-graden. G1–G3 = 1/2/3, AG/TG som kode (AG0/TG0 blir observasjon). */
export function gradeFields(f: Pick<NorikFinding, 'kind' | 'severity'>) {
  if (f.kind !== 'avvik') return categoryPatch(f.kind);
  if (f.severity && gradeInfo(f.severity)) return choicePatch(f.severity as Parameters<typeof choicePatch>[0]);
  const g = f.severity?.match(/^G([123])$/);
  return categoryPatch(g ? (g[1] as '1' | '2' | '3') : 'annet');
}

/** Kort tittel: første setning av beskrivelsen, maks 80 tegn. */
export function shortTitle(f: Pick<NorikFinding, 'kind' | 'description' | 'id'>) {
  const d = f.description.trim();
  if (!d) return `${KIND_LABEL[f.kind]} ${f.id}`;
  const first = d.split(/(?<=[.!?])\s/)[0];
  return first.length <= 80 ? first : first.slice(0, 77).replace(/\s+\S*$/, '') + '…';
}

/** Felt for et nytt avvik i appen (uten id/org – settes ved lagring). */
export function deviationRow(f: NorikFinding, rep: NorikReport, installationId: string, inspectionId: string) {
  const equipment = Object.entries(f.equipment).map(([k, v]) => `${k}: ${v}`).join(', ');
  const description = [
    f.description,
    f.comment && `Kommentar: ${f.comment}`,
    equipment && `Utstyr: ${equipment}`,
    `Importert fra Norik${rep.controlNo ? ` kontroll ${rep.controlNo}` : ''}, Id ${f.id}${f.severityRaw ? ` (${f.severityRaw})` : ''}.`,
  ].filter(Boolean).join('\n\n');
  const closed = f.status === 'utbedret';
  return {
    installation_id: installationId,
    inspection_id: inspectionId,
    title: shortTitle(f),
    description,
    action_text: f.action || null,
    location: f.location,
    ...gradeFields(f),
    cost_estimate: f.estimate,
    due_date: f.deadline && /^\d{4}-\d{2}-\d{2}$/.test(f.deadline) ? f.deadline : null,
    status: closed ? 'utbedret' : 'apen',
    closed_at: closed ? (f.statusDate ?? rep.performed ?? null) : null,
  };
}

export const inspectionTitle = (rep: NorikReport) => `Norik${rep.controlNo ? ` kontroll ${rep.controlNo}` : ''}${rep.title ? ` – ${rep.title}` : ''}`.slice(0, 200);

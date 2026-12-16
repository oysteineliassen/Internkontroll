import type { ReportSource } from '../lib/report/load';
import { toDataUrl } from '../lib/report/load';
import { supabase } from '../lib/supabase';
import type {
  Attachment, Building, Customer, Deviation, DeviationAction, Inspection, InspectionForm, InspectionMeasurement, InspectionResult,
  InstallationWithPlace, Organization, Profile, Tenant,
} from '../lib/types';
import { localDb } from './localdb';
import { SupabaseFiles } from './remote';

/*
 * Rapportdata fra telefonens lokale database (mobilappen). Virker uten nett: bilder hentes
 * fra lokal lagring. Bilder som ikke er på telefonen lastes ned hvis det er nett, ellers utelates de.
 */

const db = () => localDb();
type R = { deleted_at?: string | null; created_at?: string | null };
const alive = <T,>(l: T[]) => l.filter((x) => (x as R).deleted_at == null);
const byCreated = <T,>(l: T[]) => [...l].sort((a, b) => String((a as R).created_at ?? '').localeCompare(String((b as R).created_at ?? '')));
const strip = <T,>(row: unknown): T => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row as object)) if (!k.startsWith('_')) out[k] = v;
  return out as T;
};
async function rows<T>(table: string, index?: string, value?: string): Promise<T[]> {
  const l = index && value ? await db().t(table).where(index).equals(value).toArray() : await db().t(table).toArray();
  return l.map((x) => strip<T>(x));
}
async function get<T>(table: string, id: string): Promise<T> {
  const r = await db().t(table).get(id);
  if (!r) throw new Error(`Finner ikke ${table} lokalt. Synkroniser og prøv igjen.`);
  return strip<T>(r);
}

async function blobToDataUrl(blob: Blob, max: number, png = false) {
  const url = URL.createObjectURL(blob);
  try { return await toDataUrl(url, max, png); } finally { URL.revokeObjectURL(url); }
}

export const localSource: ReportSource = {
  inspection: async (id) => {
    const k = await get<Inspection>('inspections', id);
    // Ikke synket ennå: serveren setter prosjektnummeret fra bygget ved første synk – vis det samme nå
    if (k.project_number == null && k.updated_at == null) {
      const inst = await db().t('installations').get(k.installation_id);
      const b = inst ? await db().t('buildings').get(inst.building_id as string) : undefined;
      if (b?.project_number) return { ...k, project_number: String(b.project_number) };
    }
    return k;
  },
  organization: (id) => get<Organization>('organizations', id),
  installation: async (id) => {
    const inst = await get<InstallationWithPlace>('installations', id);
    const b = await db().t('buildings').get(inst.building_id);
    const c = b ? await db().t('customers').get(b.customer_id as string) : undefined;
    return { ...inst, buildings: b ? { id: b.id, name: b.name as string, customer_id: b.customer_id as string, customers: c ? { id: c.id, name: c.name as string } : null } : null };
  },
  customer: async (id) => ((await db().t('customers').get(id)) ? get<Customer>('customers', id) : null),
  building: (id) => get<Building>('buildings', id),
  results: async (id) => alive(await rows<InspectionResult>('inspection_results', 'inspection_id', id)).sort((a, b) => a.sort_order - b.sort_order),
  profiles: () => rows<Profile>('profiles'),
  deviationsForInstallation: async (id) => alive(await rows<Deviation>('deviations', 'installation_id', id)).sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9)),
  measurements: async (id) => alive(await rows<InspectionMeasurement>('inspection_measurements', 'inspection_id', id)).sort((a, b) => a.sort_order - b.sort_order),
  lastCompleted: async (instId, except) => alive(await rows<Inspection>('inspections', 'installation_id', instId))
    .filter((i) => i.id !== except && i.status === 'fullfort' && i.completed_at)
    .map((i) => i.completed_at!).sort().pop() ?? null,
  inspectionsOn: async (id) => alive(await rows<Inspection>('inspections', 'installation_id', id)),
  resultsOf: async (ids) => (ids.length ? alive((await db().t('inspection_results').where('inspection_id').anyOf(ids).toArray()).map((x) => strip<InspectionResult>(x))) : []),
  actions: async (ids) => {
    const set = new Set(ids);
    return alive(await rows<DeviationAction>('deviation_actions')).filter((a) => set.has(a.deviation_id)).sort((a, b) => a.performed_at.localeCompare(b.performed_at));
  },
  attachments: async (col, ids) => {
    if (!ids.length) return [];
    const set = new Set(ids);
    return byCreated(alive(await rows<Attachment>('attachments')).filter((a) => set.has((a as unknown as Record<string, string>)[col])));
  },
  cover: async (bId) => byCreated(alive(await rows<Attachment>('attachments', 'building_id', bId)).filter((a) => a.kind === 'forside')).pop() ?? null,
  forms: async (id) => alive(await rows<InspectionForm>('inspection_forms', 'inspection_id', id)).sort((a, b) => a.sort_order - b.sort_order),
  formsByIds: async (ids) => (await Promise.all(ids.map((id) => db().t('inspection_forms').get(id)))).filter(Boolean).map((r) => strip<InspectionForm>(r)),
  tenants: async (id) => alive(await rows<Tenant>('tenants', 'building_id', id)),
  documents: async (id) => byCreated(alive(await rows<Attachment>('attachments')).filter((a) => a.inspection_id === id && a.kind === 'dokument')),
  pdfAppendices: async (id) => {
    const docs = byCreated(alive(await rows<Attachment>('attachments')).filter((a) => a.inspection_id === id && a.kind === 'dokument' && a.mime_type === 'application/pdf'));
    const out: { name: string; bytes: ArrayBuffer }[] = [];
    for (const d of docs) {
      const local = await db().files.get(d.id);
      let blob: Blob | null = local?.blob ?? null;
      if (!blob && navigator.onLine) { try { blob = await new SupabaseFiles(supabase).download(d.storage_path); } catch { blob = null; } }
      if (blob) out.push({ name: d.caption ?? 'Vedlegg', bytes: await blob.arrayBuffer() });
    }
    return out;
  },
  image: async (a, max) => {
    const local = await db().files.get(a.id);
    if (local) return blobToDataUrl(local.blob, max);
    if (!navigator.onLine) return null;
    try { return await blobToDataUrl(await new SupabaseFiles(supabase).download(a.storage_path), max); } catch { return null; }
  },
  logo: async (path) => {
    if (!path) return null;
    const cached = await db().getMeta<Blob>('logo');
    if (cached && (await db().getMeta<string>('logoPath')) === path) return blobToDataUrl(cached, 600, true);
    if (!navigator.onLine) return null;
    try {
      const blob = await new SupabaseFiles(supabase).download(path);
      await db().setMeta('logo', blob);
      await db().setMeta('logoPath', path);
      return blobToDataUrl(blob, 600, true);
    } catch { return null; }
  },
};

import { parseCapacityAh } from '../lib/multiValue';
import { useLiveQuery } from 'dexie-react-hooks';
import { hasActionDraft, quickDraftResults } from '../offline/drafts';
import type { Building, ChecklistItem, ChecklistTemplate, CheckpointBankItem, Customer, Deviation, DeviationAction, Inspection, InspectionForm, InspectionMeasurement, InspectionResult, Installation, Profile, WorkOrder } from '../lib/types';
import { buildHistory, buildTrends } from '../lib/history';
import { type AttachmentRow, localDb, SYNC_TABLES } from '../offline/localdb';
import type { Local, LocalAttachment } from '../offline/repo';
import { buildCarryover, priorInspections } from '../lib/carryover';
import { previousDeviations } from '../lib/previousDeviations';

const db = () => localDb();
const alive = <T extends { deleted_at?: string | null }>(l: T[]) => l.filter((x) => x.deleted_at == null);
const HAS_FILE = new Set(['LOCAL_PENDING', 'UPLOADED', 'DOWNLOADED', 'FAILED']);

async function all<T>(table: string): Promise<T[]> {
  return (await db().t(table).toArray()) as unknown as T[];
}

/** Nyeste forsidebilde (med lokal fil) for et bygg. */
async function coverFor(buildingId: string | null | undefined): Promise<string | null> {
  if (!buildingId) return null;
  const list = ((await db().t('attachments').where('building_id').equals(buildingId).toArray()) as AttachmentRow[])
    .filter((a) => a.kind === 'forside' && a.deleted_at == null && HAS_FILE.has(a._file ?? ''))
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
  return list[0]?.id ?? null;
}

export interface Place { installation?: Installation; building?: Building; customer?: Customer }
async function placeOf(installationId: string | null | undefined): Promise<Place> {
  const installation = installationId ? ((await db().t('installations').get(installationId)) as unknown as Installation | undefined) : undefined;
  const building = installation ? ((await db().t('buildings').get(installation.building_id)) as unknown as Building | undefined) : undefined;
  const customer = building ? ((await db().t('customers').get(building.customer_id)) as unknown as Customer | undefined) : undefined;
  return { installation, building, customer };
}

export interface InspectionCard extends Place {
  inspection: Local<Inspection>; total: number; answered: number; openDeviations: number; coverId: string | null;
}

async function card(i: Local<Inspection>): Promise<InspectionCard> {
  const place = await placeOf(i.installation_id);
  const results = alive((await db().t('inspection_results').where('inspection_id').equals(i.id).toArray()) as unknown as InspectionResult[]);
  const devs = alive((await db().t('deviations').where('inspection_id').equals(i.id).toArray()) as unknown as Deviation[]);
  return {
    ...place, inspection: i, total: results.length, answered: results.filter((r) => r.result != null).length,
    openDeviations: devs.filter((d) => d.status === 'apen').length, coverId: await coverFor(place.building?.id),
  };
}

export const useProfile = (userId: string | null) =>
  useLiveQuery(async () => (userId ? ((await db().t('profiles').get(userId)) as unknown as Profile | undefined) ?? null : null), [userId]);

export const useOrgName = () =>
  useLiveQuery(async () => ((await db().t('organizations').toArray())[0]?.name as string | undefined) ?? null, []);

/** Mine ikke-fullførte kontroller (utførende, ansvarlig eller observatør). */
export const useMyInspections = (userId: string | null) =>
  useLiveQuery(async () => {
    if (!userId) return [];
    const mine = alive(await all<Local<Inspection>>('inspections'))
      .filter((i) => i.status !== 'fullfort' && [i.performed_by, i.responsible_id, i.observer_id].includes(userId));
    const cards = await Promise.all(mine.map(card));
    const key = (c: InspectionCard) => c.inspection.planned_date ?? `${c.inspection.planned_year ?? ''}-${String(c.inspection.planned_month ?? '').padStart(2, '0')}` + (c.inspection.started_at ?? '');
    return cards.sort((a, b) => (a.customer?.name ?? '').localeCompare(b.customer?.name ?? '', 'nb') || key(a).localeCompare(key(b)));
  }, [userId]);

/** Mine kontroller fullført siste 30 dager (ligger på telefonen så lenge), nyeste først. */
export const useMyCompleted = (userId: string | null) =>
  useLiveQuery(async () => {
    if (!userId) return [];
    const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const done = alive(await all<Local<Inspection>>('inspections'))
      .filter((i) => i.status === 'fullfort' && String(i.completed_at ?? '') >= cutoff && [i.performed_by, i.responsible_id, i.observer_id].includes(userId));
    const cards = await Promise.all(done.map(card));
    return cards.sort((a, b) => String(b.inspection.completed_at ?? '').localeCompare(String(a.inspection.completed_at ?? '')));
  }, [userId]);

/** Batterikapasitet (Ah) fra vedlegget «Brannalarmsentral» på kontrollen, f.eks. «12V/7,5Ah» → 7,5. */
export const useBatteryCapacity = (inspectionId: string | null | undefined) =>
  useLiveQuery(async () => {
    if (!inspectionId) return null;
    const forms = (await db().t('inspection_forms').where('inspection_id').equals(inspectionId).toArray()) as unknown as InspectionForm[];
    for (const f of forms) {
      if (f.deleted_at != null || f.kind !== 'fields') continue;
      const v = parseCapacityAh(f.data?.values?.batterikapasitet ?? null);
      if (v != null) return v;
    }
    return null;
  }, [inspectionId]);

/** Vedleggene på kontrollen (til forventet elementmotstand på elektrokjeler). */
export const useInspectionForms = (inspectionId: string) =>
  useLiveQuery(async () => ((await db().t('inspection_forms').where('inspection_id').equals(inspectionId).toArray()) as unknown as InspectionForm[]).filter((f) => f.deleted_at == null), [inspectionId]);

export const useCard = (inspectionId: string) =>
  useLiveQuery(async () => {
    const i = (await db().t('inspections').get(inspectionId)) as unknown as Local<Inspection> | undefined;
    return i ? card(i) : null;
  }, [inspectionId]);

export interface DeviationCard extends Place { deviation: Local<Deviation> }
async function devCard(d: Local<Deviation>): Promise<DeviationCard> {
  return { ...(await placeOf(d.installation_id)), deviation: d };
}

export interface OrderCard { order: Local<WorkOrder>; building?: Building; customer?: Customer; total: number; open: number }

/** Mine ordre (utførende), åpne først. */
export const useMyOrders = (userId: string | null) =>
  useLiveQuery(async () => {
    if (!userId) return [];
    const orders = alive((await db().t('work_orders').where('assignee_id').equals(userId).toArray()) as unknown as Local<WorkOrder>[]);
    const out: OrderCard[] = [];
    for (const o of orders) {
      const devs = alive((await db().t('deviations').where('work_order_id').equals(o.id).toArray()) as unknown as Deviation[]);
      const building = o.building_id ? ((await db().t('buildings').get(o.building_id)) as unknown as Building | undefined) : undefined;
      const customer = building ? ((await db().t('customers').get(building.customer_id)) as unknown as Customer | undefined) : undefined;
      out.push({ order: o, building, customer, total: devs.length, open: devs.filter((d) => d.status === 'apen').length });
    }
    return out.sort((a, b) => (a.order.status === 'apen' ? 0 : 1) - (b.order.status === 'apen' ? 0 : 1)
      || (a.order.due_date ?? '9999').localeCompare(b.order.due_date ?? '9999'));
  }, [userId]);

/** Åpne avvik jeg har registrert, eller som ligger i en åpen ordre der jeg er utførende. */
export const useMyOpenDeviations = (userId: string | null) =>
  useLiveQuery(async () => {
    if (!userId) return [];
    const myOrders = new Set(alive((await db().t('work_orders').where('assignee_id').equals(userId).toArray()) as unknown as WorkOrder[])
      .filter((o) => o.status === 'apen').map((o) => o.id));
    const devs = alive(await all<Local<Deviation>>('deviations'))
      .filter((d) => d.status === 'apen' && (d.created_by === userId || (d.work_order_id != null && myOrders.has(d.work_order_id))));
    const cards = await Promise.all(devs.map(devCard));
    const rank = (d: Deviation) => (d.kind === 'avvik' ? 10 : 0) + (d.severity ?? 0);
    return cards.sort((a, b) => (a.customer?.name ?? '').localeCompare(b.customer?.name ?? '', 'nb')
      || (a.building?.name ?? '').localeCompare(b.building?.name ?? '', 'nb') || rank(b.deviation) - rank(a.deviation));
  }, [userId]);

export const useOrderDeviations = (orderId: string) =>
  useLiveQuery(async () => {
    const devs = alive((await db().t('deviations').where('work_order_id').equals(orderId).toArray()) as unknown as Local<Deviation>[]);
    const cards = await Promise.all(devs.map(devCard));
    return cards.sort((a, b) => (a.deviation.status !== 'apen' ? 1 : 0) - (b.deviation.status !== 'apen' ? 1 : 0) || (a.deviation.number ?? 0) - (b.deviation.number ?? 0));
  }, [orderId]);

/** Rader etter indeks (ikke slettede). */
export function useRows<T>(table: string, index: string, value: string | null | undefined, sort?: (a: T, b: T) => number) {
  return useLiveQuery(async () => {
    if (!value) return [] as T[];
    const l = alive((await db().t(table).where(index).equals(value).toArray()) as unknown as (T & { deleted_at?: string | null })[]) as T[];
    return sort ? l.sort(sort) : l;
  }, [table, index, value]);
}

export function useRow<T>(table: string, id: string | null | undefined) {
  return useLiveQuery(async () => (id ? ((await db().t(table).get(id)) as unknown as T | undefined) ?? null : null), [table, id]);
}

export function useTable<T>(table: string) {
  return useLiveQuery(async () => alive((await db().t(table).toArray()) as unknown as (T & { deleted_at?: string | null })[]) as T[], [table]);
}

export const usePhotos = (index: string, value: string | null | undefined) =>
  useRows<LocalAttachment>('attachments', index, value, (a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));

/** «Ikke kontrollert» fra forrige kontroll på samme anlegg (se lib/carryover). */
export const useCarryover = (inspectionId: string | null | undefined) =>
  useLiveQuery(async () => {
    if (!inspectionId) return null;
    const i = (await db().t('inspections').get(inspectionId)) as unknown as Inspection | undefined;
    if (!i) return null;
    const onInst = (await db().t('inspections').where('installation_id').equals(i.installation_id).toArray()) as unknown as Inspection[];
    const prior = priorInspections(i, onInst);
    if (!prior.length) return { ...buildCarryover([], []), performedByName: null };
    const results = (await db().t('inspection_results').where('inspection_id').anyOf(prior.map((p) => p.id)).toArray()) as unknown as InspectionResult[];
    const c = buildCarryover(prior, results);
    const by = c.previous?.performedBy ? ((await db().t('profiles').get(c.previous.performedBy)) as unknown as Profile | undefined) : undefined;
    return { ...c, performedByName: by ? by.full_name || by.email || null : null };
  }, [inspectionId]);

/** Avvik fra før på anlegget, med svaret som er gitt i denne kontrollen (se lib/previousDeviations). */
export const usePreviousDeviations = (inspectionId: string | null | undefined) =>
  useLiveQuery(async () => {
    const i = inspectionId ? ((await db().t('inspections').get(inspectionId)) as unknown as Local<Inspection> | undefined) : undefined;
    if (!i) return [];
    const devs = (await db().t('deviations').where('installation_id').equals(i.installation_id).toArray()) as unknown as Local<Deviation>[];
    const actions = devs.length ? (await db().t('deviation_actions').where('deviation_id').anyOf(devs.map((d) => d.id)).toArray()) as unknown as DeviationAction[] : [];
    return previousDeviations(i, devs, actions);
  }, [inspectionId]);

export const usePlace = (installationId: string | null | undefined) => useLiveQuery(() => placeOf(installationId), [installationId]);

/** Ventende endringer og bilder (synk-merket). */
export const usePending = () =>
  useLiveQuery(async () => {
    let changes = 0;
    for (const t of SYNC_TABLES) {
      if (!t.push) continue;
      const dirty = (await db().t(t.name).where('_dirty').equals(1).toArray()) as AttachmentRow[];
      changes += t.name === 'attachments' ? dirty.filter((a) => a._file !== 'LOCAL_PENDING' && a._file !== 'FAILED').length : dirty.length;
    }
    const files = (await db().t('attachments').where('_file').anyOf('LOCAL_PENDING', 'FAILED').toArray()) as AttachmentRow[];
    const uploads = files.filter((a) => a.deleted_at == null && a._file === 'LOCAL_PENDING').length;
    const failed = files.filter((a) => a._file === 'FAILED').length;
    const downloads = await db().t('attachments').where('_file').equals('REMOTE_ONLY').count();
    const lastOk = (await db().runs.orderBy('id').reverse().toArray()).find((r) => r.outcome === 'OK' || r.outcome === 'PARTIAL') ?? null;
    const overridden = (await db().conflicts.toArray()).filter((c) => c.resolution === 'SERVER_WON' && !(c as { reviewed?: boolean }).reviewed).length;
    return { changes, uploads, failed, downloads, lastOk, overridden };
  }, []);

/** Sjekkpunktbanken (lokalt, virker uten nett). */
export const useBank = () =>
  useLiveQuery(async () => alive(await all<CheckpointBankItem>('checkpoint_bank')), []);

/** Punkter i alle aktive maler, med malnavn – for søk «fra andre maler». */
export const useTemplateItems = () =>
  useLiveQuery(async () => {
    const templates = alive(await all<ChecklistTemplate>('checklist_templates')).filter((t) => t.is_active);
    const name = new Map(templates.map((t) => [t.id, t.name]));
    return alive(await all<ChecklistItem>('checklist_items')).filter((i) => name.has(i.template_id))
      .map((i) => ({ ...i, templateName: name.get(i.template_id)! }));
  }, []);

/** Historikk og måletrend for et anlegg, fra telefonens lokale data (virker uten nett). */
export const useInstallationHistory = (installationId: string | null | undefined) =>
  useLiveQuery(async () => {
    if (!installationId) return null;
    const inspections = alive((await db().t('inspections').where('installation_id').equals(installationId).toArray()) as unknown as Inspection[]);
    const deviations = alive((await db().t('deviations').where('installation_id').equals(installationId).toArray()) as unknown as Deviation[]);
    const devIds = deviations.map((d) => d.id);
    const actions = devIds.length ? alive((await db().t('deviation_actions').where('deviation_id').anyOf(devIds).toArray()) as unknown as DeviationAction[]) : [];
    const orderIds = [...new Set(deviations.map((d) => d.work_order_id).filter((x): x is string => !!x))];
    const orders = alive(((await Promise.all(orderIds.map((id) => db().t('work_orders').get(id)))).filter(Boolean)) as unknown as WorkOrder[]);
    const doneIds = inspections.filter((k) => k.status === 'fullfort').map((k) => k.id);
    const results = doneIds.length ? (await db().t('inspection_results').where('inspection_id').anyOf(doneIds).toArray()) as unknown as InspectionResult[] : [];
    const measurements = doneIds.length ? (await db().t('inspection_measurements').where('inspection_id').anyOf(doneIds).toArray()) as unknown as InspectionMeasurement[] : [];
    return { events: buildHistory({ inspections, deviations, actions, orders }), trends: buildTrends(inspections, results, measurements) };
  }, [installationId]);

/** Sjekkpunkter på kontrollen med et avvik som er påbegynt, men ikke lagret. */
export const useQuickDrafts = (inspectionId: string | null | undefined) =>
  useLiveQuery(async () => (inspectionId ? quickDraftResults(inspectionId) : []), [inspectionId]) ?? [];

/** Er det påbegynt en utbedring på avviket som ikke er lagret? */
export const useActionDraft = (deviationId: string) => useLiveQuery(() => hasActionDraft(deviationId), [deviationId]) ?? false;

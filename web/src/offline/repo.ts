import { measurementLinesFor } from '../lib/measurements';
import { hoursPatch } from '../lib/completion';
import { completionTimes } from '../lib/completion';
import { compressImage } from '../lib/images';
import { markedPath, type Markup } from '../lib/markup';
import { usesAg } from '../lib/labels';
import { stillOpenText } from '../lib/previousDeviations';
import { dataForNewInspection, definitionForCopy, emptyData, initialTemplates, includeInReportByDefault, fieldsOf, displayValue, hasNewTicks, rowSummary, rowLocation } from '../lib/forms';
import type {
  CheckpointBankItem,
  Attachment, ChecklistItem, ChecklistTemplate, Deviation, DeviationStatus, FormData, FormKind, FormTemplate,
  Inspection, InspectionForm, InspectionMeasurement, InspectionResult, Installation, WorkOrder, Building, Customer, PlanMarker, Tenant } from '../lib/types';
import { COMMON } from '../lib/tenants';
import { type MoveSource, type MoveTarget, moveBlocked, planMove } from '../lib/moveDeviation';
import { type AttachmentRow, localDb, type Row } from './localdb';
import { nowIso } from './time';

/*
 * Skrivevei for mobilappen (PWA). Alt lagres lokalt i IndexedDB først (dirty) og sendes
 * først når brukeren trykker «Synkroniser».
 */

export const newId = () => crypto.randomUUID();
export type Local<T> = T & { _dirty?: 0 | 1; _v?: number; _err?: string | null };
export type LocalAttachment = Local<Attachment> & { _file?: string; _terr?: string | null };

export const LOCKED_MESSAGE = 'Som utbedrer kan du registrere utbedring og lukke avviket, men ikke endre selve avviket.';
/** Synket avvik kan ikke endres i mobilappen (bare status via utbedring). */
export const isLocked = (d: Pick<Deviation, 'updated_at'>) => d.updated_at != null;
/** Synket bilde kan ikke slettes i mobilappen. */
export const isSynced = (a: Pick<Attachment, 'updated_at'>) => a.updated_at != null;

const db = () => localDb();

/** Lokal endring: øk versjon, sett dirty og klienttid. Kalles inne i [write]. */
async function save<T extends { id: string }>(table: string, row: T, now = nowIso()): Promise<T> {
  const cur = await db().t(table).get(row.id);
  const saved = { ...row, client_updated_at: now, _dirty: 1, _v: (cur?._v ?? 0) + 1, _err: null } as unknown as Row;
  await db().t(table).put(saved);
  return saved as unknown as T;
}

/** Alle lokale endringer i én transaksjon. */
let afterWrite: (() => void) | null = null;
/** Kalles etter hver lokal lagring (brukes til automatisk sending). */
export const onAfterWrite = (f: (() => void) | null) => { afterWrite = f; };

export function write<T>(fn: (now: string) => Promise<T>): Promise<T> {
  const d = db();
  return d.transaction('rw', d.tables, () => fn(nowIso())).then((v) => { afterWrite?.(); return v; });
}

// ---------------------------------------------------------------- innlogget bruker

let currentUserId: string | null = null;
export const setCurrentUser = (id: string | null) => { currentUserId = id; };
let currentRole: string | null = null;
export const setCurrentRole = (role: string | null) => { currentRole = role; };
export const currentUser = () => currentUserId;
export function requireUserId(): string {
  if (!currentUserId) throw new Error('Ikke innlogget');
  return currentUserId;
}
export async function requireOrgId(): Promise<string> {
  const p = currentUserId ? await db().t('profiles').get(currentUserId) : undefined;
  const org = p?.org_id as string | undefined;
  if (!org) throw new Error('Brukeren er ikke knyttet til en organisasjon ennå. Synkroniser, eller be admin legge deg til.');
  return org;
}

// ---------------------------------------------------------------- kunder, bygg, anlegg

export async function saveCustomer(c: Partial<Customer> & { id?: string }) {
  const orgId = await requireOrgId();
  return write(async (now) => save('customers', { org_id: orgId, created_at: now, ...c, id: c.id ?? newId() } as Customer, now));
}
export async function saveBuilding(b: Partial<Building> & { id?: string; customer_id: string }) {
  const orgId = await requireOrgId();
  return write(async (now) => save('buildings', { org_id: orgId, created_at: now, ...b, id: b.id ?? newId() } as Building, now));
}
export async function saveInstallation(i: Partial<Installation> & { id?: string; building_id: string }) {
  const orgId = await requireOrgId();
  return write(async (now) => save('installations', { org_id: orgId, discipline: 'brannalarm', created_at: now, ...i, id: i.id ?? newId() } as Installation, now));
}

// ---------------------------------------------------------------- kontroller

/** Vedlegg på ny kontroll: kopi fra forrige kontroll på anlegget, ellers maler merket «legg til automatisk». */
async function addInitialForms(orgId: string, inspectionId: string, installationId: string, discipline: string, now: string, copyOnly = false, checklistId: string | null = null) {
  const templates = (await db().t('form_templates').toArray()) as unknown as FormTemplate[];
  let copied: InspectionForm[] | null = null;
  const previous = (await db().t('inspections').where('installation_id').equals(installationId).toArray())
    .filter((p) => p.id !== inspectionId && p.deleted_at == null)
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
  for (const p of previous) {
    const forms = (await db().t('inspection_forms').where('inspection_id').equals(p.id).toArray()).filter((f) => f.deleted_at == null) as unknown as InspectionForm[];
    if (forms.length) {
      for (const f of forms) {
        await save('inspection_forms', {
          ...stripLocal(f), id: newId(), inspection_id: inspectionId, created_at: now, updated_at: null, updated_by: null,
          definition: definitionForCopy(f, templates), data: dataForNewInspection(f.kind, f.data, f.definition),
          include_in_report: includeInReportByDefault(f.kind) && f.include_in_report !== false,
        }, now);
      }
      copied = forms;
      break;
    }
  }
  if (copyOnly) return copied?.length ?? 0;
  const extra = initialTemplates(templates, discipline, checklistId, copied);
  for (const t of extra) {
    await save('inspection_forms', {
      id: newId(), org_id: orgId, inspection_id: inspectionId, template_id: t.id, title: t.name, kind: t.kind,
      definition: t.definition, data: emptyData(t.kind, t.definition), sort_order: t.sort_order, created_at: now,
      include_in_report: includeInReportByDefault(t.kind),
    }, now);
  }
  return (copied?.length ?? 0) + extra.length;
}

function stripLocal<T extends object>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!k.startsWith('_')) out[k] = v;
  return out as T;
}

/** Start ny kontroll: kontroll + alle sjekkpunkter (øyeblikksbilde) + vedlegg i én transaksjon. */
export async function startInspection(installationId: string, templateId: string): Promise<string> {
  const orgId = await requireOrgId();
  const userId = requireUserId();
  const inst = (await db().t('installations').get(installationId)) as unknown as Installation | undefined;
  const template = (await db().t('checklist_templates').get(templateId)) as unknown as ChecklistTemplate | undefined;
  if (!template) throw new Error('Malen finnes ikke lokalt. Synkroniser først.');
  const items = ((await db().t('checklist_items').where('template_id').equals(templateId).toArray()) as unknown as ChecklistItem[])
    .filter((i) => i.deleted_at == null).sort((a, b) => a.sort_order - b.sort_order);
  const id = newId();
  await write(async (now) => {
    await save('inspections', {
      id, org_id: orgId, installation_id: installationId, template_id: templateId, title: template.name,
      performed_by: userId, started_at: now, status: 'utkast', created_at: now,
    }, now);
    for (const it of items) {
      await save('inspection_results', {
        id: newId(), org_id: orgId, inspection_id: id, checklist_item_id: it.id, bank_item_id: it.bank_item_id ?? null, sort_order: it.sort_order, section: it.section,
        item_text: it.text, regulation_ref: it.regulation_ref, measurement_type: it.measurement_type,
        measurement_unit: it.measurement_unit, limit_min: it.limit_min, limit_max: it.limit_max, result: null, created_at: now,
      }, now);
    }
    await addInitialForms(orgId, id, installationId, inst?.discipline ?? '', now, false, templateId);
  });
  return id;
}

export const saveInspection = (i: Local<Inspection>) => write((now) => save('inspections', i, now));
export const startPlanned = (i: Local<Inspection>) =>
  saveInspection({ ...i, status: 'utkast', started_at: nowIso(), performed_by: i.performed_by ?? requireUserId() });
export const completeInspection = (i: Local<Inspection>, summary: string | null, day: string | null = null, hours: number | null = i.hours_spent ?? null) =>
  saveInspection({ ...i, status: 'fullfort', summary, ...completionTimes(i, day), ...hoursPatch(i, hours) });
/** Gjenåpning beholder completed_at: rapporten skal ha samme kontrolldato når kontrollen fullføres igjen. */
export const reopenInspection = (i: Local<Inspection>) => saveInspection({ ...i, status: 'utkast' });

let started: (() => void) | null = null;
/** Kalles når en planlagt kontroll er startet av seg selv (viser beskjed i appen). */
export const onAutoStart = (f: (() => void) | null) => { started = f; };
/**
 * Planlagt kontroll starter av seg selv når man begynner å utføre den: svar, kryss i vedlegg, måling, avvik eller bilde.
 * Å forberede et vedlegg (fylle inn eller importere rader) starter den ikke. Kalles SIST i transaksjonen,
 * ellers kan nettleseren lukke den før resten er skrevet.
 */
async function startIfPlanned(inspectionId: string | null | undefined, now: string) {
  const i = inspectionId ? ((await db().t('inspections').get(inspectionId)) as unknown as Local<Inspection> | undefined) : undefined;
  if (i?.status !== 'planlagt') return;
  await save('inspections', { ...i, status: 'utkast', started_at: now, performed_by: i.performed_by ?? requireUserId() }, now);
  started?.();
}

export const saveResult = (r: Local<InspectionResult>) => write(async (now) => {
  const saved = await save('inspection_results', r, now);
  await startIfPlanned(r.inspection_id, now);
  return saved;
});

/** Sett ubesvarte punkter til OK eller Ikke aktuelt. Endrer ikke punkter som er besvart. Gir punktene som ble endret. */
export async function setUnanswered(list: Local<InspectionResult>[], result: 'ok' | 'ia'): Promise<string[]> {
  const open = list.filter((r) => r.result == null);
  if (open.length) await write(async (now) => { for (const r of open) await save('inspection_results', { ...r, result }, now); await startIfPlanned(open[0].inspection_id, now); });
  return open.map((r) => r.id);
}

/** Angre [setUnanswered]. Punkter som er endret til noe annet i mellomtiden, røres ikke. */
export const undoUnanswered = (ids: string[], result: 'ok' | 'ia') => write(async (now) => {
  for (const id of ids) {
    const r = (await db().t('inspection_results').get(id)) as unknown as Local<InspectionResult> | undefined;
    if (r?.result === result) await save('inspection_results', { ...r, result: null }, now);
  }
});

// ---------------------------------------------------------------- avvik

const titleFor = (kind: string) => (kind === 'anbefaling' ? 'Ny anbefaling' : kind === 'observasjon' ? 'Ny observasjon' : 'Nytt avvik');

/** Avvik/anbefaling/observasjon fra sjekkpunkt. Avvik setter punktet til «Avvik». */
/** [opts.keepResult]: behold svaret på punktet (f.eks. «Ikke kontrollert»); title/action/severity overstyrer malens forslag. */
export async function createDeviationFrom(r: Local<InspectionResult>, kind: 'avvik' | 'anbefaling' | 'observasjon' = 'avvik',
  opts: {
    keepResult?: boolean; title?: string; action?: string | null; severity?: number | null; location?: string | null;
    /** Kategori/grad fra skjemaet (inkl. AG/TG), overstyrer kind/severity. */
    grade?: { kind: 'avvik' | 'observasjon' | 'anbefaling'; severity: number | null; grade_code?: string | null };
    cost?: number | null; comment?: string | null;
    /** Markør på plantegning (migrasjon 24). */
    planMarker?: PlanMarker | null;
  } = {}): Promise<string> {
  const insp = (await db().t('inspections').get(r.inspection_id)) as unknown as Inspection | undefined;
  if (!insp) throw new Error('Kontrollen finnes ikke');
  // Forslag til avvik/tiltak/grad: fra malpunktet, eller fra banken hvis punktet er lagt til derfra
  const item = (r.checklist_item_id ? ((await db().t('checklist_items').get(r.checklist_item_id)) as unknown as ChecklistItem | undefined) : undefined)
    ?? (r.bank_item_id ? ((await db().t('checkpoint_bank').get(r.bank_item_id)) as unknown as CheckpointBankItem | undefined) : undefined);
  const id = newId();
  const severity = opts.severity !== undefined ? opts.severity : kind === 'avvik' ? item?.default_severity ?? null : null;
  // Brannalarm bruker AG-skalaen: grad 1–3 fra malen lagres som AG1–AG3 (ellers vises «2 – Må utbedres»)
  const inst = (await db().t('installations').get(insp.installation_id)) as unknown as Installation | undefined;
  const agCode = !opts.grade && kind === 'avvik' && severity && usesAg(inst?.discipline) ? { grade_code: `AG${severity}` } : {};
  // Målingene på sjekkpunktet (Målinger-fanen) tas med i avviksteksten
  const ms = (await db().t('inspection_measurements').where('inspection_result_id').equals(r.id).toArray()) as unknown as InspectionMeasurement[];
  const measured = measurementLinesFor(r.id, ms);
  const title = opts.title ?? (kind === 'avvik' ? item?.default_deviation_title : null) ?? r.item_text;
  const tenantPrefill = await lastTenantFields(insp.id);
  await write(async (now) => {
    if (kind === 'avvik' && !opts.keepResult) await save('inspection_results', { ...r, result: 'avvik' }, now);
    await save('deviations', {
      id, org_id: r.org_id, installation_id: insp.installation_id, inspection_id: insp.id, inspection_result_id: r.id,
      title,
      description: [opts.comment, title !== r.item_text && r.item_text, r.regulation_ref && `Henvisning: ${r.regulation_ref}`,
        ...(measured.length ? measured : [r.measured_value != null && `Målt: ${r.measured_value} ${r.measurement_unit ?? ''}`.trim()]), r.comment].filter(Boolean).join('\n'),
      ...(opts.cost != null ? { cost_estimate: opts.cost } : {}),
      ...(opts.planMarker ? { plan_marker: opts.planMarker } : {}),
      action_text: opts.action !== undefined ? opts.action : kind === 'avvik' ? item?.default_deviation_action ?? null : null,
      kind, severity, status: 'apen',
      location: opts.location ?? null,
      ...tenantPrefill,
      ...agCode,
      ...(opts.grade ?? {}),
      created_by: requireUserId(), created_at: now,
    }, now);
    await startIfPlanned(insp.id, now);
  });
  return id;
}

export async function createStandaloneDeviation(installationId: string, inspectionId: string | null, kind = 'avvik',
  extra: { title?: string; description?: string | null; action_text?: string | null; severity?: number | null } = {}): Promise<string> {
  const orgId = await requireOrgId();
  const id = newId();
  const tenantPrefill = await lastTenantFields(inspectionId);
  await write(async (now) => {
    await save('deviations', {
      id, org_id: orgId, installation_id: installationId, inspection_id: inspectionId, kind, title: titleFor(kind),
      severity: null, status: 'apen', created_by: requireUserId(), created_at: now, ...tenantPrefill, ...extra,
    }, now);
    await startIfPlanned(inspectionId, now);
  });
  return id;
}

// ---------------------------------------------------------------- leietakere (migrasjon 44)
const TENANT_KEY = (inspectionId: string) => `ik:leietaker:${inspectionId}`;
/** Appen husker siste leietakervalg under kontrollen, så neste avvik får samme valg. */
export function rememberTenant(inspectionId: string | null | undefined, value: string | null) {
  if (!inspectionId) return;
  try { if (value) localStorage.setItem(TENANT_KEY(inspectionId), value); else localStorage.removeItem(TENANT_KEY(inspectionId)); } catch { /* privat modus */ }
}
async function lastTenantFields(inspectionId: string | null | undefined): Promise<Partial<Deviation>> {
  if (!inspectionId) return {};
  let v: string | null = null;
  try { v = localStorage.getItem(TENANT_KEY(inspectionId)); } catch { return {}; }
  if (!v) return {};
  if (v === COMMON) return { common_area: true };
  const t = (await db().t('tenants').get(v)) as unknown as Tenant | undefined;
  return t && !t.deleted_at && t.active !== false ? { tenant_id: t.id } : {};
}

export async function createTenant(buildingId: string, name: string, area: string | null = null): Promise<string> {
  const orgId = await requireOrgId();
  const id = newId();
  const count = await db().t('tenants').where('building_id').equals(buildingId).count();
  await write((now) => save('tenants', {
    id, org_id: orgId, building_id: buildingId, name: name.trim(), area: area?.trim() || null, active: true,
    previous_names: [], sort_order: count, created_by: requireUserId(), created_at: now,
  }, now));
  return id;
}
export const saveTenant = (t: Local<Tenant>) => write((now) => save('tenants', t, now));

/**
 * Slett feilregistrert avvik.
 *  - Ikke synket: fjernes helt fra telefonen (med bilder og utbedringer som heller ikke er synket),
 *    så det aldri får nummer.
 *  - Synket: merkes slettet (deleted_at) og sendes ved neste synk. Det forsvinner fra lister og rapport,
 *    men kan spores i databasen.
 */
export async function deleteDeviation(d: Local<Deviation>) {
  const synced = isLocked(d);
  const actions = (await db().t('deviation_actions').where('deviation_id').equals(d.id).toArray()) as Row[];
  const owners = new Set([d.id, ...actions.map((a) => a.id)]);
  const photos = ((await db().t('attachments').toArray()) as AttachmentRow[])
    .filter((a) => (a.deviation_id && owners.has(String(a.deviation_id))) || (a.deviation_action_id && owners.has(String(a.deviation_action_id))));
  // Var dette det eneste avviket på sjekkpunktet (og kontrollen pågår), nullstilles svaret «Avvik»
  const result = d.inspection_result_id ? (await db().t('inspection_results').get(d.inspection_result_id)) as unknown as Local<InspectionResult> | undefined : undefined;
  const insp = d.inspection_id ? (await db().t('inspections').get(d.inspection_id)) as unknown as Inspection | undefined : undefined;
  const others = result ? (await db().t('deviations').where('inspection_result_id').equals(result.id).toArray())
    .filter((x) => x.id !== d.id && x.deleted_at == null && x.kind === 'avvik') : [];
  const resetResult = !!result && result.result === 'avvik' && d.kind === 'avvik' && others.length === 0 && insp?.status !== 'fullfort';
  await write(async (now) => {
    if (resetResult) await save('inspection_results', { ...result!, result: null }, now);
    if (!synced) {
      for (const a of photos.filter((x) => !isSynced(x as unknown as Attachment))) {
        await db().t('attachments').delete(a.id);
        await db().files.delete(a.id);
        await db().files.delete(`orig:${a.id}`);
      }
      for (const a of actions.filter((x) => x.updated_at == null)) await db().t('deviation_actions').delete(a.id);
      await db().t('deviations').delete(d.id);
      return;
    }
    await save('deviations', { ...d, deleted_at: now }, now);
  });
}

function withStatusFields(d: Local<Deviation>, now: string): Local<Deviation> {
  if (d.status !== 'apen' && !d.closed_at) return { ...d, closed_at: now, closed_by: requireUserId() };
  if (d.status === 'apen' && d.closed_at) return { ...d, closed_at: null, closed_by: null };
  return d;
}

/**
 * Lagre avviksfelt. Kan endres også etter synk (endringene sendes som ny versjon; endres samme
 * avvik et annet sted samtidig, avgjøres det i konfliktvinduet). Utbedrer kan bare registrere utbedring.
 */
export async function saveDeviation(d: Local<Deviation>) {
  if (currentRole === 'utbedrer') throw new Error(LOCKED_MESSAGE);
  await write((now) => save('deviations', withStatusFields(d, now), now));
}

/** Der avviket ligger nå (for «Flytt avvik»). */
export async function moveSource(d: Local<Deviation>): Promise<MoveSource> {
  const one = async <T>(t: string, id: string | null) => (id ? ((await db().t(t).get(id)) as unknown as T | undefined) ?? null : null);
  const by = async <T extends { deleted_at?: string | null }>(t: string, col: string, id: string | null) =>
    (id ? ((await db().t(t).where(col).equals(id).toArray()) as unknown as T[]).filter((x) => x.deleted_at == null) : []);
  return {
    installation: await one<Installation>('installations', d.installation_id),
    inspection: await one<Inspection>('inspections', d.inspection_id),
    result: await one<InspectionResult>('inspection_results', d.inspection_result_id),
    siblings: await by<Deviation>('deviations', 'inspection_result_id', d.inspection_result_id),
    resultPhotos: await by<Attachment>('attachments', 'inspection_result_id', d.inspection_result_id),
    devPhotos: await by<Attachment>('attachments', 'deviation_id', d.id),
  };
}

/** Flytt avviket til et annet sjekkpunkt, en annen kontroll eller et annet bygg. Alt lagres samlet, også ulagrede endringer i [d]. */
export async function moveDeviation(d: Local<Deviation>, to: MoveTarget, takePhotos: boolean) {
  if (currentRole === 'utbedrer') throw new Error(LOCKED_MESSAGE);
  // Leses før transaksjonen: ellers kan den lukkes før alt er skrevet
  const src = await moveSource(d);
  const stop = moveBlocked(d, src);
  if (stop) throw new Error(stop);
  const p = planMove(d, src, to, takePhotos);
  await write(async (now) => {
    for (const a of p.movePhotos) await save('attachments', { ...a, inspection_result_id: null, deviation_id: d.id }, now);
    for (const a of p.dropPhotos) await save('attachments', { ...a, deleted_at: now }, now);
    if (p.resetOld) await save('inspection_results', { ...src.result!, result: null }, now);
    if (p.setNew) await save('inspection_results', { ...to.result!, result: 'avvik' }, now);
    await save('deviations', withStatusFields({ ...d, ...p.patch }, now), now);
  });
}

/** Utbedring/handling, med eventuell statusendring og «etter»-bilder. */
export async function registerAction(d: Local<Deviation>, comment: string, newStatus: DeviationStatus | null, photos: (File | DraftPhoto)[],
  /** Kontrollen avviket gås gjennom i. En planlagt kontroll starter. */ inspectionId?: string) {
  const userId = requireUserId();
  const actionId = newId();
  await write(async (now) => {
    const current = ((await db().t('deviations').get(d.id)) as unknown as Local<Deviation> | undefined) ?? d;
    await save('deviation_actions', {
      id: actionId, org_id: d.org_id, deviation_id: d.id, performed_by: userId, performed_at: now,
      comment: comment.trim() || null, new_status: newStatus, created_at: now,
    }, now);
    if (newStatus && newStatus !== current.status) await save('deviations', withStatusFields({ ...current, status: newStatus }, now), now);
    await startIfPlanned(inspectionId, now);
  });
  for (const f of photos) await addDraftPhoto({ table: 'deviation_actions', id: actionId }, f);
}

/** Avvik fra før: fortsatt åpent ved denne kontrollen. Gjenåpner avviket hvis det ble satt til utbedret ved en feil. */
export const confirmStillOpen = (d: Local<Deviation>, k: Inspection) => registerAction(d, stillOpenText(k), 'apen', [], k.id);
export const undoStillOpen = (actionId: string) => write(async (now) => {
  const a = await db().t('deviation_actions').get(actionId);
  if (a) await save('deviation_actions', { ...a, deleted_at: now }, now);
});

// ---------------------------------------------------------------- bilder

export type Owner =
  | { table: 'inspections' | 'inspection_results' | 'deviations' | 'deviation_actions' | 'installations' | 'buildings'; id: string }
  | { table: 'inspection_forms'; id: string; rowId: string };

const ownerColumn: Record<Owner['table'], string> = {
  inspections: 'inspection_id',
  inspection_results: 'inspection_result_id', deviations: 'deviation_id', deviation_actions: 'deviation_action_id',
  installations: 'installation_id', buildings: 'building_id', inspection_forms: 'inspection_form_id',
};

/** Bilde: komprimeres og lagres lokalt FØRST, så settes det i opplastingskøen. */
export async function addPhoto(owner: Owner, file: File | Blob, kind: Attachment['kind'] = 'foto', opts: { caption?: string | null; maxSide?: number } = {}): Promise<string> {
  const orgId = await requireOrgId();
  const { blob, width, height } = await compressImage(file, opts.maxSide);
  const id = newId();
  const d = db();
  await d.transaction('rw', d.tables, async () => {
    const now = nowIso();
    await d.files.put({ id, blob });
    await save('attachments', {
      id, org_id: orgId, [ownerColumn[owner.table]]: owner.id,
      ...(owner.table === 'inspection_forms' ? { form_row_id: owner.rowId } : {}),
      kind, storage_path: `${orgId}/${owner.table}/${owner.id}/${id}.jpg`, mime_type: 'image/jpeg',
      width, height, size_bytes: blob.size, taken_at: now, created_at: now, sort_order: 0,
      ...(opts.caption ? { caption: opts.caption } : {}),
      _file: 'LOCAL_PENDING', _attempts: 0, _next: 0, _terr: null,
    } as unknown as AttachmentRow, now);
    if (owner.table === 'inspection_results' || owner.table === 'inspection_forms') {
      await startIfPlanned((await d.t(owner.table).get(owner.id))?.inspection_id as string | undefined, now);
    }
  });
  return id;
}

/**
 * Fil som vedlegg på kontrollen (PDF eller bilde). Lagres på telefonen og lastes opp ved synk.
 * PDF-er legges bakerst i rapporten.
 */
export async function addDocument(inspectionId: string, file: File): Promise<string> {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return addPhoto({ table: 'inspections', id: inspectionId }, file, 'dokument');
  if (file.size > 25 * 1024 * 1024) throw new Error('PDF-en er større enn 25 MB');
  const orgId = await requireOrgId();
  const id = newId();
  const d = db();
  await d.transaction('rw', d.tables, async () => {
    const now = nowIso();
    await d.files.put({ id, blob: file });
    await save('attachments', {
      id, org_id: orgId, inspection_id: inspectionId, kind: 'dokument',
      storage_path: `${orgId}/inspections/${inspectionId}/${id}.pdf`, mime_type: 'application/pdf',
      width: null, height: null, size_bytes: file.size, caption: file.name.replace(/\.[^.]+$/, ''), taken_at: now, created_at: now, sort_order: 0,
      _file: 'LOCAL_PENDING', _attempts: 0, _next: 0, _terr: null,
    } as unknown as AttachmentRow, now);
  });
  return id;
}

export async function deletePhoto(a: LocalAttachment) {
  if (isSynced(a)) throw new Error('Bildet er synket og kan kun slettes på web.');
  await write((now) => save('attachments', { ...a, deleted_at: now }, now));
}

/** Originalbildet (umarkert) hvis det ligger på telefonen. null = må lastes ned (se sync.downloadOriginal). */
export async function localOriginal(a: LocalAttachment): Promise<Blob | null> {
  const d = db();
  const o = await d.files.get(`orig:${a.id}`);
  if (o) return o.blob;
  if (!a.original_path) return (await d.files.get(a.id))?.blob ?? null;
  return null;
}

/**
 * Lagre markert bilde: den markerte versjonen får ny sti (storage_path) og lastes opp ved synk.
 * Originalen blir liggende (original_path) og beholdes lokalt som «orig:<id>», så markeringen kan endres senere.
 */
/** Bilde som ikke er lagret ennå, eventuelt markert (originalen er file). */
export type DraftPhoto = { file: File | Blob; marked?: Blob; markup?: Markup };

/** Lagre et bilde fra et skjema som ikke var lagret: originalen først, så markeringen. */
export async function addDraftPhoto(owner: Owner, p: DraftPhoto | File): Promise<string> {
  const d = p instanceof Blob ? { file: p } : p;
  const id = await addPhoto(owner, d.file);
  if (d.marked && d.markup?.shapes.length) await saveMarkup({ id } as LocalAttachment, d.marked, d.markup);
  return id;
}

export async function saveMarkup(a: LocalAttachment, marked: Blob, markup: Markup): Promise<void> {
  const d = db();
  const cur = (await d.t('attachments').get(a.id)) as unknown as (AttachmentRow & Attachment) | undefined;
  if (!cur) throw new Error('Fant ikke bildet');
  const first = !cur.original_path;
  const orig = first ? (await d.files.get(a.id))?.blob : null;
  if (first && !orig) throw new Error('Bildet må lastes ned før det kan markeres');
  // Ble originalen aldri lastet opp? Da må den med (til original_path) før den markerte versjonen
  const origPending = first && (cur._file === 'LOCAL_PENDING' || cur._file === 'FAILED');
  const { blob, width, height } = await compressImage(marked);
  await write(async (now) => {
    if (first && orig) await d.files.put({ id: `orig:${a.id}`, blob: orig });
    await d.files.put({ id: a.id, blob });
    await save('attachments', {
      ...cur, storage_path: markedPath(cur.storage_path), original_path: cur.original_path ?? cur.storage_path,
      annotations: markup, mime_type: 'image/jpeg', width, height, size_bytes: blob.size,
      _file: 'LOCAL_PENDING', _attempts: 0, _next: 0, _terr: null,
      ...(first ? { _orig: origPending ? 'LOCAL_PENDING' : 'UPLOADED' } : {}),
    } as unknown as AttachmentRow, now);
  });
}

/** Prøv mislykkede opplastinger på nytt. */
export async function retryFailedUploads() {
  const d = db();
  await d.transaction('rw', d.t('attachments'), async () => {
    const rows = (await d.t('attachments').toArray()) as AttachmentRow[];
    for (const a of rows) {
      if (a._file === 'FAILED') await d.t('attachments').update(a.id, { _file: 'LOCAL_PENDING', _attempts: 0, _next: 0 });
      else if ((a._next ?? 0) > 0) await d.t('attachments').update(a.id, { _next: 0 });
    }
  });
}

// ---------------------------------------------------------------- målinger

export async function saveMeasurement(m: Local<InspectionMeasurement>) {
  await write(async (now) => {
    let sort = m.sort_order;
    if (!(await db().t('inspection_measurements').get(m.id))) {
      const all = await db().t('inspection_measurements').where('inspection_id').equals(m.inspection_id).toArray();
      sort = Math.max(0, ...all.map((x) => Number(x.sort_order ?? 0))) + 10;
    }
    await save('inspection_measurements', { ...m, sort_order: sort, created_at: m.created_at ?? now }, now);
    await startIfPlanned(m.inspection_id, now);
  });
}
export const deleteMeasurement = (m: Local<InspectionMeasurement>) => write((now) => save('inspection_measurements', { ...m, deleted_at: now }, now));

export function newMeasurement(i: Pick<Inspection, 'id' | 'org_id'>, resultId: string | null): Local<InspectionMeasurement> {
  return {
    id: newId(), org_id: i.org_id, inspection_id: i.id, inspection_result_id: resultId, element: null, type: null, unit: null,
    result: null, min_result: null, max_result: null, sort_order: 0, created_at: null, updated_at: null,
    client_updated_at: '', updated_by: null, deleted_at: null,
  };
}

/** «Importer fra sjekkpunkt»: kopier målingene fra et annet punkt (uten resultat). */
export async function copyMeasurements(inspection: Pick<Inspection, 'id' | 'org_id'>, fromResultId: string, toResultId: string) {
  const src = ((await db().t('inspection_measurements').where('inspection_result_id').equals(fromResultId).toArray()) as unknown as InspectionMeasurement[])
    .filter((m) => m.deleted_at == null);
  for (const m of src) {
    await saveMeasurement({ ...stripLocal(m), id: newId(), inspection_id: inspection.id, inspection_result_id: toResultId, result: null, created_at: null, updated_at: null });
  }
  return src.length;
}

// ---------------------------------------------------------------- vedlegg (skjema/tabell/sjekkliste)

export async function addForm(inspection: Pick<Inspection, 'id' | 'org_id'>, t: FormTemplate): Promise<string> {
  const id = newId();
  const existing = await db().t('inspection_forms').where('inspection_id').equals(inspection.id).toArray();
  await write((now) => save('inspection_forms', {
    id, org_id: inspection.org_id, inspection_id: inspection.id, template_id: t.id, title: t.name, kind: t.kind,
    definition: t.definition, data: emptyData(t.kind, t.definition), include_in_report: includeInReportByDefault(t.kind), sort_order: Math.max(0, ...existing.map((f) => Number(f.sort_order ?? 0))) + 10, created_at: now,
  }, now));
  return id;
}

export async function copyPreviousForms(inspection: Pick<Inspection, 'id' | 'org_id' | 'installation_id'>): Promise<number> {
  return write((now) => addInitialForms(inspection.org_id, inspection.id, inspection.installation_id, '', now, true));
}

export async function saveFormData(formId: string, data: FormData) {
  await write(async (now) => {
    const cur = (await db().t('inspection_forms').get(formId)) as unknown as Local<InspectionForm> | undefined;
    if (!cur) throw new Error('Vedlegget finnes ikke');
    if (JSON.stringify(cur.data) !== JSON.stringify(data)) await save('inspection_forms', { ...cur, data }, now);
    if (hasNewTicks(cur.data, data)) await startIfPlanned(cur.inspection_id, now);
  });
}

export const deleteForm = (f: Local<InspectionForm>) => write((now) => save('inspection_forms', { ...f, deleted_at: now }, now));

/**
 * Avvik fra en rad i tabellvedlegg: raden settes til «avvik» og avviket kobles til raden.
 * Med [resultId] kobles avviket også til et sjekkpunkt: punktets standardtekst blir første linje (tittel),
 * radens opplysninger kommer under, og punktet settes til «Avvik».
 */
export async function createDeviationFromRow(formId: string, rowId: string, resultId?: string | null): Promise<string> {
  const form = (await db().t('inspection_forms').get(formId)) as unknown as Local<InspectionForm>;
  const insp = (await db().t('inspections').get(form.inspection_id)) as unknown as Inspection;
  const fields = fieldsOf(form.kind as FormKind, form.definition);
  const row = (form.data.rows ?? []).find((r) => r.id === rowId);
  if (!row) throw new Error('Raden finnes ikke');
  const result = resultId ? ((await db().t('inspection_results').get(resultId)) as unknown as Local<InspectionResult> | undefined) : undefined;
  const item = result && ((result.checklist_item_id ? ((await db().t('checklist_items').get(result.checklist_item_id)) as unknown as ChecklistItem | undefined) : undefined)
    ?? (result.bank_item_id ? ((await db().t('checkpoint_bank').get(result.bank_item_id)) as unknown as CheckpointBankItem | undefined) : undefined));
  const location = rowLocation(fields, row);
  const nr = String(row.values.nr ?? '').trim();
  // «Nødlysliste nr 2-02 – Etg 2 · Gang», deretter de andre feltene
  const head = [`${form.title}${nr ? ` nr ${nr}` : ''}`, location].filter(Boolean).join(' – ');
  const placeKeys = ['nr', 'etasje', 'etg', 'omrade', 'plassering'];
  const lines = fields.filter((f) => !(result && placeKeys.includes(f.key)))
    .map((f) => { const v = displayValue(f, row.values[f.key]); return v ? `${f.label}: ${v}` : null; }).filter(Boolean) as string[];
  const severity = item?.default_severity ?? null;
  const inst = (await db().t('installations').get(insp.installation_id)) as unknown as Installation | undefined;
  const id = newId();
  const tenantPrefill = await lastTenantFields(insp.id);
  await write(async (now) => {
    const rows = (form.data.rows ?? []).map((r) => (r.id === rowId ? { ...r, status: 'avvik' as const } : r));
    await save('inspection_forms', { ...form, data: { ...form.data, rows } }, now);
    if (result) await save('inspection_results', { ...result, result: 'avvik' }, now);
    await save('deviations', {
      id, org_id: form.org_id, installation_id: insp.installation_id, inspection_id: insp.id, form_id: formId, form_row_id: rowId,
      ...(result ? { inspection_result_id: result.id } : {}),
      kind: 'avvik', severity: result ? severity : null, status: 'apen',
      ...(result && severity && usesAg(inst?.discipline) ? { grade_code: `AG${severity}` } : {}),
      title: result ? (item?.default_deviation_title ?? result.item_text) : `${form.title}: ${rowSummary(fields, row)}`,
      description: (result ? [head, ...lines] : lines).join('\n') || null,
      action_text: result ? item?.default_deviation_action ?? null : null,
      location,
      ...tenantPrefill,
      created_by: requireUserId(), created_at: now,
    }, now);
    await startIfPlanned(insp.id, now);
  });
  return id;
}

// ---------------------------------------------------------------- ordre

/** Lukk ordren med kommentar; med [closeDeviations] lukkes også åpne avvik (med utbedringslinje). */
export async function closeWorkOrder(order: Local<WorkOrder>, comment: string, closeDeviations: boolean) {
  const userId = requireUserId();
  const devs = ((await db().t('deviations').where('work_order_id').equals(order.id).toArray()) as unknown as Local<Deviation>[])
    .filter((d) => d.deleted_at == null && d.status === 'apen');
  await write(async (now) => {
    if (closeDeviations) {
      for (const d of devs) {
        await save('deviation_actions', {
          id: newId(), org_id: d.org_id, deviation_id: d.id, performed_by: userId, performed_at: now,
          comment: comment.trim() || `Lukket med ordre O-${order.number ?? ''}`, new_status: 'utbedret', created_at: now,
        }, now);
        await save('deviations', { ...d, status: 'utbedret', closed_at: now, closed_by: userId }, now);
      }
    }
    await save('work_orders', { ...order, status: 'lukket', closing_comment: comment.trim() || null, closed_at: now, closed_by: userId }, now);
  });
}

export const reopenWorkOrder = (order: Local<WorkOrder>) =>
  write((now) => save('work_orders', { ...order, status: 'apen', closed_at: null, closed_by: null }, now));

// ---------------------------------------------------------------- sjekkpunktbank

/** Neste sorteringsnummer: tillegg legges etter alle punktene i kontrollen. */
async function nextSort(inspectionId: string) {
  const all = (await db().t('inspection_results').where('inspection_id').equals(inspectionId).toArray()) as unknown as InspectionResult[];
  return all.reduce((m, r) => Math.max(m, r.sort_order), 0) + 10;
}
export const ADDED_SECTION = 'Tillegg';

/** Legg et punkt fra sjekkpunktbanken til kontrollen (teksten kopieres og låses på kontrollen). */
export async function addFromBank(inspection: Pick<Inspection, 'id' | 'org_id'>, b: CheckpointBankItem): Promise<string> {
  const id = newId();
  const sort = await nextSort(inspection.id);
  await write((now) => save('inspection_results', {
    id, org_id: inspection.org_id, inspection_id: inspection.id, checklist_item_id: null, bank_item_id: b.id, sort_order: sort,
    section: ADDED_SECTION, item_text: b.text, regulation_ref: b.regulation_ref, measurement_type: b.measurement_type,
    measurement_unit: b.measurement_unit, limit_min: b.limit_min, limit_max: b.limit_max, result: null,
    added_from: `Banken${b.code ? ` · ${b.code}` : ''}`, created_at: now,
  }, now));
  return id;
}

/** Legg et punkt fra en annen mal til kontrollen. */
export async function addFromTemplate(inspection: Pick<Inspection, 'id' | 'org_id'>, it: ChecklistItem, templateName: string): Promise<string> {
  const id = newId();
  const sort = await nextSort(inspection.id);
  await write((now) => save('inspection_results', {
    id, org_id: inspection.org_id, inspection_id: inspection.id, checklist_item_id: it.id, bank_item_id: it.bank_item_id ?? null, sort_order: sort,
    section: ADDED_SECTION, item_text: it.text, regulation_ref: it.regulation_ref, measurement_type: it.measurement_type,
    measurement_unit: it.measurement_unit, limit_min: it.limit_min, limit_max: it.limit_max, result: null,
    added_from: templateName, created_at: now,
  }, now));
  return id;
}

/** Fjern et tillegg som ikke er besvart (punkter fra malen kan ikke fjernes). */
export async function removeAdded(r: Local<InspectionResult>) {
  if (!r.added_from) throw new Error('Bare punkter som er lagt til, kan fjernes');
  if (r.result != null) throw new Error('Punktet er besvart og kan ikke fjernes');
  await write((now) => save('inspection_results', { ...r, deleted_at: now }, now));
}

/** Foreslå nytt punkt til banken. Bare admin kan godkjenne og publisere det. */
export async function proposeBankItem(p: { fag: string; text: string; note: string | null }): Promise<string> {
  const orgId = await requireOrgId();
  const id = newId();
  await write((now) => save('checkpoint_bank', {
    id, org_id: orgId, code: null, fag: p.fag, area: null, sort_order: 99999, text: p.text.trim(), measurement_type: 'none',
    status: 'forslag', proposed_by: requireUserId(), proposal_note: p.note, version: 1, created_at: now,
  }, now));
  return id;
}

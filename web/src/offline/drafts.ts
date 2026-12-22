import type { GradeChoice } from '../lib/labels';
import type { Deviation, DeviationStatus, PlanMarker } from '../lib/types';
import { localDb } from './localdb';
import type { DraftPhoto } from './repo';

/*
 * Utkast til avvik som ikke er lagret ennå. Ligger bare på telefonen og sendes aldri til serveren.
 * Hurtigarket «Nytt avvik»: ett utkast per sjekkpunkt. Teksten og bildene ligger i hver sin rad,
 * så bildene ikke skrives på nytt for hvert tastetrykk.
 * Avvikssiden: feltene som er endret, men ikke lagret.
 * «Registrer utbedring»: kommentar, ny status og bilder, ett utkast per avvik.
 */

export interface DraftText { title: string; grade: GradeChoice; location: string; action: string; comment: string; cost: number | null }
export interface DraftPlan { marker: PlanMarker; images: { overview: Blob; detail: Blob }; name: string }
export interface DraftImages { photos: DraftPhoto[]; plan: DraftPlan | null }
export interface DraftRow { id: string; inspection_id?: string; at: string; text?: DraftText; images?: DraftImages; patch?: Partial<Deviation>; action?: DraftAction }
/** status = null når statusen ikke er endret, så et gammelt utkast aldri åpner et avvik som er lukket imens. */
export interface DraftAction { comment: string; status: DeviationStatus | null }

const textId = (resultId: string) => `avvik:${resultId}`;
const imagesId = (resultId: string) => `avvik:${resultId}:bilder`;
const fieldsId = (deviationId: string) => `felt:${deviationId}`;

export async function loadQuickDraft(resultId: string): Promise<{ text: DraftText; images: DraftImages } | null> {
  const [t, i] = await localDb().drafts.bulkGet([textId(resultId), imagesId(resultId)]);
  return t?.text ? { text: t.text, images: i?.images ?? { photos: [], plan: null } } : null;
}

export const saveQuickText = (resultId: string, inspectionId: string, text: DraftText) =>
  localDb().drafts.put({ id: textId(resultId), inspection_id: inspectionId, at: new Date().toISOString(), text });

export const saveQuickImages = (resultId: string, images: DraftImages) =>
  localDb().drafts.put({ id: imagesId(resultId), at: new Date().toISOString(), images });

export const deleteQuickDraft = (resultId: string) => localDb().drafts.bulkDelete([textId(resultId), imagesId(resultId)]);

/** Sjekkpunktene på kontrollen som har et ulagret avvik. */
export const quickDraftResults = async (inspectionId: string): Promise<string[]> =>
  ((await localDb().drafts.where('inspection_id').equals(inspectionId).primaryKeys()) as string[]).map((k) => k.replace(/^avvik:/, ''));

const actionId = (deviationId: string) => `utbedring:${deviationId}`;
const actionImagesId = (deviationId: string) => `utbedring:${deviationId}:bilder`;

export async function loadActionDraft(deviationId: string): Promise<{ action: DraftAction; photos: DraftPhoto[] } | null> {
  const [a, i] = await localDb().drafts.bulkGet([actionId(deviationId), actionImagesId(deviationId)]);
  return a?.action ? { action: a.action, photos: i?.images?.photos ?? [] } : null;
}
export const saveActionText = (deviationId: string, action: DraftAction) =>
  localDb().drafts.put({ id: actionId(deviationId), at: new Date().toISOString(), action });
export const saveActionPhotos = (deviationId: string, photos: DraftPhoto[]) =>
  localDb().drafts.put({ id: actionImagesId(deviationId), at: new Date().toISOString(), images: { photos, plan: null } });
export const deleteActionDraft = (deviationId: string) => localDb().drafts.bulkDelete([actionId(deviationId), actionImagesId(deviationId)]);
export const hasActionDraft = async (deviationId: string) => (await localDb().drafts.where('id').equals(actionId(deviationId)).count()) > 0;

/** Feltene brukeren kan endre på avvikssiden. Status, nummer o.l. tas aldri med, så synk ikke overstyres av et utkast. */
const FIELDS = ['title', 'description', 'action_text', 'location', 'tenant_id', 'common_area', 'kind', 'severity', 'grade_code',
  'cost_estimate', 'responsible_profile_id', 'responsible_text', 'due_date'] as const satisfies readonly (keyof Deviation)[];

export function changedFields(stored: Partial<Deviation>, edited: Partial<Deviation>): Partial<Deviation> {
  return Object.fromEntries(FIELDS.filter((k) => (stored[k] ?? null) !== (edited[k] ?? null)).map((k) => [k, edited[k] ?? null])) as Partial<Deviation>;
}

export const loadFieldDraft = async (deviationId: string) => (await localDb().drafts.get(fieldsId(deviationId)))?.patch ?? null;

export async function saveFieldDraft(deviationId: string, patch: Partial<Deviation>) {
  if (Object.keys(patch).length === 0) await localDb().drafts.delete(fieldsId(deviationId));
  else await localDb().drafts.put({ id: fieldsId(deviationId), at: new Date().toISOString(), patch });
}

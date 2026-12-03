import type { AttachmentRow, LocalDb, Row } from './localdb';

/** Fullførte kontroller beholder bildene sine på telefonen så lenge etterpå. */
const KEEP_COMPLETED_DAYS = 30;

/**
 * Hvilke bilder skal lastes ned til denne telefonen? Bare det brukeren trenger:
 *  - bilder på mine kontroller (utførende, ansvarlig eller observatør) som ikke er fullført,
 *    eller som ble fullført de siste 30 dagene: sjekkpunkter, vedlegg og avvik fra kontrollen
 *  - åpne avvik på anleggene til mine aktive kontroller (f.eks. fra i fjor – sjekkes ut på stedet)
 *  - avvik jeg har registrert, og avvik i ordre der jeg er utførende (med utbedringsbilder)
 *  - forsidebilder og plantegninger for byggene til disse kontrollene og ordrene
 * Andre bilder kan lastes ned ved å trykke på dem (krever nett).
 */
export async function buildDownloadFilter(db: LocalDb, userId: string | null, now = Date.now()): Promise<(a: AttachmentRow) => boolean> {
  if (!userId) return () => false;
  const alive = (l: Row[]) => l.filter((x) => x.deleted_at == null);
  const cutoff = new Date(now - KEEP_COMPLETED_DAYS * 86_400_000).toISOString();

  const inspections = alive(await db.t('inspections').toArray()).filter((i) =>
    [i.performed_by, i.responsible_id, i.observer_id].includes(userId)
    && (i.status !== 'fullfort' || String(i.completed_at ?? '') >= cutoff));
  const inspectionIds = new Set(inspections.map((i) => i.id));

  const installationIds = new Set(inspections.map((i) => i.installation_id as string));
  const activeInstallations = new Set(inspections.filter((i) => i.status !== 'fullfort').map((i) => i.installation_id as string));
  const orders = alive(await db.t('work_orders').toArray()).filter((o) => o.assignee_id === userId && o.status === 'apen');
  const orderIds = new Set(orders.map((o) => o.id));

  const results = new Set((await db.t('inspection_results').toArray()).filter((r) => inspectionIds.has(r.inspection_id as string)).map((r) => r.id));
  const forms = new Set((await db.t('inspection_forms').toArray()).filter((f) => inspectionIds.has(f.inspection_id as string)).map((f) => f.id));
  const deviations = alive(await db.t('deviations').toArray()).filter((d) =>
    inspectionIds.has(d.inspection_id as string)
    || (d.status !== 'lukket' && activeInstallations.has(d.installation_id as string))
    || (d.created_by === userId && d.status !== 'lukket')
    || (d.work_order_id != null && orderIds.has(d.work_order_id as string)));
  const deviationIds = new Set(deviations.map((d) => d.id));
  deviations.forEach((d) => installationIds.add(d.installation_id as string));
  const actionIds = new Set((await db.t('deviation_actions').toArray()).filter((a) => deviationIds.has(a.deviation_id as string)).map((a) => a.id));

  const buildingIds = new Set<string>(orders.map((o) => o.building_id as string).filter(Boolean));
  for (const inst of await db.t('installations').bulkGet([...installationIds])) if (inst) buildingIds.add(inst.building_id as string);

  return (a) =>
    (a.inspection_result_id != null && results.has(a.inspection_result_id as string))
    || (a.inspection_form_id != null && forms.has(a.inspection_form_id as string))
    || (a.deviation_id != null && deviationIds.has(a.deviation_id as string))
    || (a.deviation_action_id != null && actionIds.has(a.deviation_action_id as string))
    || (a.building_id != null && (a.kind === 'forside' || a.kind === 'plantegning') && buildingIds.has(a.building_id as string));
}

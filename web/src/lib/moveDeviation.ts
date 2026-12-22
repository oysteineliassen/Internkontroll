import { usesAg } from './labels';
import { PLAN_CAPTION_PREFIX } from './planMarker';
import type { Attachment, Deviation, Inspection, InspectionResult, Installation } from './types';

/*
 * «Flytt avvik»: til et annet sjekkpunkt, en annen kontroll eller et annet bygg. Samme regler på nettsiden og i appen.
 */

export interface MoveTarget { installation: Installation; inspection: Inspection | null; result: InspectionResult | null }
/** Der avviket ligger i dag. [siblings]: andre avvik på samme sjekkpunkt. [resultPhotos]: bilder på sjekkpunktet, ikke på avviket. */
export interface MoveSource {
  installation: Installation | null; inspection: Inspection | null; result: InspectionResult | null;
  siblings: Pick<Deviation, 'id' | 'kind'>[]; resultPhotos: Attachment[]; devPhotos: Attachment[];
}

/** Hvorfor avviket ikke kan flyttes, eller null. */
export function moveBlocked(d: Deviation, from: Pick<MoveSource, 'inspection'>): string | null {
  if (d.form_id) return 'Avviket hører til en rad i en liste (vedlegg) og kan ikke flyttes. Registrer det på nytt der det skal være.';
  if (from.inspection?.status === 'fullfort') return 'Avviket er fra en fullført kontroll. Gjenåpne kontrollen før du flytter det.';
  return null;
}

export const isPlanPhoto = (a: Pick<Attachment, 'caption'>) => !!a.caption?.startsWith(`${PLAN_CAPTION_PREFIX}:`);

/** Hva som endres når avviket flyttes. Tekst, bilder, frist, ansvarlig, status og utbedringer beholdes. */
export function planMove(d: Deviation, from: MoveSource, to: MoveTarget, takePhotos: boolean) {
  const newBuilding = from.installation?.building_id !== to.installation.building_id;
  const patch: Partial<Deviation> = {
    installation_id: to.installation.id, inspection_id: to.inspection?.id ?? null, inspection_result_id: to.result?.id ?? null,
    // Leietaker, ordre og tegning hører til bygget
    ...(newBuilding && d.tenant_id ? { tenant_id: null } : {}),
    ...(newBuilding && d.work_order_id ? { work_order_id: null } : {}),
    ...(newBuilding && d.plan_marker ? { plan_marker: null } : {}),
  };
  // Brannalarm graderes med AG1–AG3, andre fag med 1–3
  const ag = usesAg(to.installation.discipline);
  if (d.grade_code !== undefined && ag !== usesAg(from.installation?.discipline)) {
    if (ag && !d.grade_code && d.kind === 'avvik' && d.severity) patch.grade_code = `AG${d.severity}`;
    if (!ag && d.grade_code?.startsWith('AG') && d.severity) patch.grade_code = null;
  }
  const leaves = !!from.result && from.result.id !== to.result?.id;
  return {
    patch, newBuilding,
    /** Det gamle sjekkpunktet blir ubesvart når det ikke har flere avvik. */
    resetOld: leaves && d.kind === 'avvik' && from.result!.result === 'avvik' && !from.siblings.some((x) => x.id !== d.id && x.kind === 'avvik'),
    /** Det nye sjekkpunktet settes til «Avvik». */
    setNew: !!to.result && d.kind === 'avvik' && to.result.result !== 'avvik',
    /** Bilder på det gamle sjekkpunktet som blir med avviket. */
    movePhotos: leaves && takePhotos ? from.resultPhotos : [],
    /** Utsnitt av plantegningen på det gamle bygget. */
    dropPhotos: newBuilding ? from.devPhotos.filter(isPlanPhoto) : [],
  };
}

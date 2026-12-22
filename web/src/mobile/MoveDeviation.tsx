import { useLiveQuery } from 'dexie-react-hooks';
import { MoveDeviationDialog, type MoveOptions } from '../components/MoveDeviationDialog';
import type { Building, Customer, Deviation, Inspection, InspectionResult, Installation } from '../lib/types';
import { localDb } from '../offline/localdb';
import { type Local, moveDeviation, moveSource } from '../offline/repo';
import { notifyError, notifyOk } from './util';

const all = async <T extends { deleted_at?: string | null }>(t: string) => ((await localDb().t(t).toArray()) as unknown as T[]).filter((x) => x.deleted_at == null);

const useResults = (inspectionId: string | null) => useLiveQuery(async () => (inspectionId
  ? ((await localDb().t('inspection_results').where('inspection_id').equals(inspectionId).toArray()) as unknown as InspectionResult[])
    .filter((r) => r.deleted_at == null).sort((a, b) => a.sort_order - b.sort_order) : undefined), [inspectionId]);

/** «Flytt avvik» i appen: virker uten nett, og bruker kontrollene som ligger på telefonen. [d] kan ha ulagrede endringer; de lagres med. */
export function MoveDeviation({ d, userId, onClose, onMoved }: { d: Local<Deviation>; userId: string; onClose: () => void; onMoved: () => void }) {
  const from = useLiveQuery(() => moveSource(d), [d.id, d.inspection_result_id, d.installation_id]);
  const options = useLiveQuery(async (): Promise<MoveOptions> => {
    const [buildings, installations, inspections, customers] = await Promise.all([all<Building>('buildings'), all<Installation>('installations'), all<Inspection>('inspections'), all<Customer>('customers')]);
    const withInst = new Set(installations.map((i) => i.building_id));
    return {
      buildings: buildings.filter((b) => withInst.has(b.id)).map((b) => ({ id: b.id, name: b.name, customer: customers.find((c) => c.id === b.customer_id) })).sort((a, b) => a.name.localeCompare(b.name, 'nb')),
      installations,
      inspections: inspections.filter((k) => k.status === 'utkast' && (k.id === d.inspection_id || [k.performed_by, k.responsible_id, k.observer_id].includes(userId))),
    };
  }, [userId, d.inspection_id]);
  return <MoveDeviationDialog mobile d={d} from={from} options={options} useResults={useResults} onClose={onClose}
    onMove={async (to, takePhotos) => {
      try { await moveDeviation(d, to, takePhotos); onMoved(); notifyOk('Avviket er flyttet'); onClose(); } catch (e) { notifyError(e); }
    }} />;
}

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { softDelete, updateRow } from '../lib/db';
import { moveBlocked, type MoveSource, type MoveTarget, planMove } from '../lib/moveDeviation';
import { q, useInstallationsWithPlace } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Attachment, Deviation, Inspection, InspectionResult, Installation } from '../lib/types';
import { MoveDeviationDialog, type MoveOptions } from './MoveDeviationDialog';
import { notifyError, notifyOk } from './Ui';

const useResults = (inspectionId: string | null) => useQuery({
  queryKey: ['inspection_results', inspectionId, 'flytt'],
  enabled: !!inspectionId,
  queryFn: () => q<InspectionResult[]>(supabase.from('inspection_results').select('*').eq('inspection_id', inspectionId!).is('deleted_at', null).order('sort_order')),
}).data;

async function loadSource(d: Deviation): Promise<MoveSource> {
  const one = async <T,>(table: string, id: string | null) => (id ? (await q<T[]>(supabase.from(table).select('*').eq('id', id)))[0] ?? null : null);
  const photos = (col: string, id: string) => q<Attachment[]>(supabase.from('attachments').select('*').eq(col, id).is('deleted_at', null));
  const [installation, inspection, result, siblings, resultPhotos, devPhotos] = await Promise.all([
    one<Installation>('installations', d.installation_id), one<Inspection>('inspections', d.inspection_id), one<InspectionResult>('inspection_results', d.inspection_result_id),
    d.inspection_result_id ? q<Deviation[]>(supabase.from('deviations').select('id, kind').eq('inspection_result_id', d.inspection_result_id).is('deleted_at', null)) : [],
    d.inspection_result_id ? photos('inspection_result_id', d.inspection_result_id) : [], photos('deviation_id', d.id),
  ]);
  return { installation, inspection, result, siblings, resultPhotos, devPhotos };
}

/** «Flytt avvik» på nettsiden. */
export function MoveDeviationWeb({ d, onClose, onMoved }: { d: Deviation; onClose: () => void; onMoved: () => void }) {
  const qc = useQueryClient();
  const from = useQuery({ queryKey: ['flytt_avvik', d.id, d.updated_at], queryFn: () => loadSource(d), staleTime: 0 });
  const insts = useInstallationsWithPlace();
  const running = useQuery({
    queryKey: ['inspections', 'pagar'],
    queryFn: () => q<Inspection[]>(supabase.from('inspections').select('*').eq('status', 'utkast').is('deleted_at', null).order('started_at', { ascending: false })),
  });
  const buildings = new Map<string, MoveOptions['buildings'][number]>();
  for (const i of insts.data ?? []) if (i.buildings) buildings.set(i.buildings.id, { id: i.buildings.id, name: i.buildings.name, customer: i.buildings.customers });
  const options: MoveOptions | undefined = insts.data && running.data && {
    buildings: [...buildings.values()].sort((a, b) => a.name.localeCompare(b.name, 'nb')), installations: insts.data, inspections: running.data.filter((k) => k.status === 'utkast'),
  };

  async function move(to: MoveTarget, takePhotos: boolean) {
    try {
      const src = await loadSource(d);
      const stop = moveBlocked(d, src);
      if (stop) throw new Error(stop);
      if (to.inspection) {
        const [now] = await q<{ status: string }[]>(supabase.from('inspections').select('*').eq('id', to.inspection.id).is('deleted_at', null));
        if (now?.status !== 'utkast') throw new Error('Kontrollen pågår ikke lenger. Velg en annen, eller gjenåpne den først.');
      }
      const p = planMove(d, src, to, takePhotos);
      // Avviket flyttes til slutt: stopper noe underveis, ligger det der det var og kan flyttes på nytt
      for (const a of p.movePhotos) await updateRow('attachments', a.id, { inspection_result_id: null, deviation_id: d.id });
      for (const a of p.dropPhotos) await softDelete('attachments', a.id);
      if (p.setNew) await updateRow('inspection_results', to.result!.id, { result: 'avvik' });
      if (p.resetOld) await updateRow('inspection_results', src.result!.id, { result: null });
      await updateRow('deviations', d.id, p.patch);
      notifyOk('Avviket er flyttet');
      onMoved();
      onClose();
    } catch (e) { notifyError(e); } finally {
      for (const k of ['deviations', 'inspection', 'inspections', 'inspection_results', 'inspection_photos', 'flytt_avvik', 'work_orders']) qc.invalidateQueries({ queryKey: [k] });
    }
  }
  return <MoveDeviationDialog d={d} from={from.data} options={options} error={from.error ?? insts.error ?? running.error} useResults={useResults} onClose={onClose} onMove={move} />;
}

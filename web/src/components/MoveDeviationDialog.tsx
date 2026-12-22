import { Alert, Button, Checkbox, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { disciplineLabel } from '../lib/labels';
import { moveBlocked, type MoveSource, type MoveTarget, planMove } from '../lib/moveDeviation';
import type { Building, Customer, Deviation, Inspection, InspectionResult, Installation } from '../lib/types';

export interface MoveOptions {
  buildings: (Pick<Building, 'id' | 'name'> & { customer?: Pick<Customer, 'name'> | null })[];
  installations: Installation[];
  /** Kontroller som pågår. */
  inspections: Inspection[];
}

/** Velg hvor avviket skal: bygg → kontroll (eller rett på anlegget) → sjekkpunkt. Brukes på nettsiden og i appen. */
export function MoveDeviationDialog({ d, from, options, useResults, onClose, onMove, error, mobile = false }: {
  d: Deviation; from: MoveSource | undefined; options: MoveOptions | undefined;
  useResults: (inspectionId: string | null) => InspectionResult[] | undefined;
  onClose: () => void; onMove: (to: MoveTarget, takePhotos: boolean) => Promise<void>; mobile?: boolean; error?: Error | null;
}) {
  const [bygg, setBygg] = useState<string | null>(null);
  const [dest, setDest] = useState<string | null>(null);
  const [resultId, setResultId] = useState<string | null>(null);
  const [takePhotos, setTakePhotos] = useState(true);
  const [busy, setBusy] = useState(false);

  const buildingId = bygg ?? from?.installation?.building_id ?? null;
  const insts = (options?.installations ?? []).filter((i) => i.building_id === buildingId);
  const instOf = (id: string) => insts.find((i) => i.id === id);
  const running = (options?.inspections ?? []).filter((k) => instOf(k.installation_id));
  // Forvalg: kontrollen avviket ligger i, så man kan gå rett på sjekkpunktet
  const here = d.inspection_id ? `k:${d.inspection_id}` : `a:${d.installation_id}`;
  const current = dest ?? (buildingId === from?.installation?.building_id ? here : null);
  const inspection = current?.startsWith('k:') ? running.find((k) => `k:${k.id}` === current) ?? null : null;
  const installation = inspection ? instOf(inspection.installation_id) : current?.startsWith('a:') ? instOf(current.slice(2)) : undefined;
  const results = useResults(inspection?.id ?? null);
  const result = results?.find((r) => r.id === resultId) ?? null;

  const blocked = from ? moveBlocked(d, from) : null;
  const same = !!installation && d.installation_id === installation.id && (d.inspection_id ?? null) === (inspection?.id ?? null) && (d.inspection_result_id ?? null) === (result?.id ?? null);
  const plan = from && installation ? planMove(d, from, { installation, inspection, result }, takePhotos) : null;

  const instLabel = (i: Installation | undefined) => (i ? [disciplineLabel(i.discipline), i.name].filter((x, n, a) => x && a.indexOf(x) === n).join(' – ') : '');
  const destData = [
    { group: 'Kontroller som pågår', items: running.map((k) => ({ value: `k:${k.id}`, label: `${instLabel(instOf(k.installation_id))}${k.number ? ` (id ${k.number})` : ''}` })) },
    { group: 'Uten kontroll, rett på anlegget', items: insts.map((i) => ({ value: `a:${i.id}`, label: instLabel(i) })) },
  ].filter((g) => g.items.length);
  const sections = new Map<string, { value: string; label: string }[]>();
  for (const r of results ?? []) {
    const s = r.section || 'Sjekkpunkter';
    sections.set(s, [...(sections.get(s) ?? []), { value: r.id, label: r.item_text }]);
  }
  const combo = { withinPortal: true, zIndex: 500 };

  const customerOf = (id: string | null | undefined) => options?.buildings.find((b) => b.id === id)?.customer?.name ?? null;
  const newCustomer = customerOf(buildingId) !== customerOf(from?.installation?.building_id) ? customerOf(buildingId) : null;
  const notes = plan && !same ? [
    newCustomer && `Avviket flyttes til en annen kunde: ${newCustomer}. Bildene blir med.`,
    plan.setNew && `Sjekkpunktet settes til «Avvik»${result?.result ? ' (det er besvart fra før)' : ''}.`,
    plan.resetOld && 'Sjekkpunktet det flyttes fra, blir ubesvart og må besvares på nytt.',
    plan.newBuilding && d.work_order_id && 'Avviket tas ut av ordren på det gamle bygget.',
    plan.newBuilding && d.tenant_id && 'Leietakeren fjernes, siden den hører til det gamle bygget.',
    plan.newBuilding && (d.plan_marker || plan.dropPhotos.length > 0) && 'Markeringen på plantegningen fjernes.',
    plan.newBuilding ? 'Se over lokasjon og ansvarlig etterpå. Teksten endres ikke.' : null,
  ].filter((x): x is string => !!x) : [];

  async function move() {
    if (!installation) return;
    setBusy(true);
    try { await onMove({ installation, inspection, result }, takePhotos); } finally { setBusy(false); }
  }

  return (
    <Modal opened onClose={busy ? () => undefined : onClose} title="Flytt avvik" size="lg" centered={mobile} zIndex={400}>
      {error ? <Alert color="red">Kunne ikke hente opplysningene. Lukk og prøv igjen. ({error.message})</Alert> : !from || !options ? <Text size="sm" c="dimmed">Henter …</Text> : blocked ? (
        <Stack>
          <Alert color="orange">{blocked}</Alert>
          <Group justify="flex-end"><Button variant="default" onClick={onClose}>Lukk</Button></Group>
        </Stack>
      ) : (
        <Stack gap="md">
          <Text size="sm" c="dimmed">«{d.title}»</Text>
          <Select label="Bygg" searchable allowDeselect={false} value={buildingId} nothingFoundMessage="Ingen treff" comboboxProps={combo} limit={100}
            data={options.buildings.map((b) => ({ value: b.id, label: [b.name, b.customer?.name].filter(Boolean).join(' – ') }))}
            onChange={(v) => { if (v && v !== buildingId) { setBygg(v); setDest(null); setResultId(null); } }} />
          <Select label="Flytt til" placeholder={insts.length ? 'Velg kontroll eller anlegg' : 'Bygget har ingen anlegg'} disabled={!insts.length} allowDeselect={false}
            value={destData.some((g) => g.items.some((x) => x.value === current)) ? current : null} data={destData} comboboxProps={combo}
            description={mobile ? 'Bare dine kontroller som pågår, vises. Andres kontroller velger du på nettsiden.' : 'Bare kontroller som pågår, vises. Planlagte må startes og fullførte gjenåpnes først.'}
            onChange={(v) => { setDest(v); setResultId(null); }} />
          {inspection && (
            <Select label="Sjekkpunkt" placeholder={results ? 'Uten sjekkpunkt' : 'Henter …'} searchable clearable value={resultId} nothingFoundMessage="Ingen treff"
              data={[...sections].map(([group, items]) => ({ group, items }))} onChange={setResultId} comboboxProps={combo} maxDropdownHeight={320} />
          )}
          {from.result && from.resultPhotos.length > 0 && !same && from.result.id !== result?.id && (
            <Checkbox checked={takePhotos} onChange={(e) => setTakePhotos(e.currentTarget.checked)}
              label={`Ta med ${from.resultPhotos.length === 1 ? 'bildet' : `${from.resultPhotos.length} bilder`} som ligger på sjekkpunktet`} />
          )}
          {notes.length > 0 && <Alert color="blue" p="sm"><Stack gap={4}>{notes.map((n) => <Text key={n} size="sm">{n}</Text>)}</Stack></Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={busy}>Avbryt</Button>
            <Button color="dark" loading={busy} disabled={!installation || same || (!!inspection && !results)} onClick={() => void move()}>Flytt avviket</Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

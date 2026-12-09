import { Alert, Badge, Button, Checkbox, FileButton, Group, Loader, Modal, ScrollArea, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconFileImport, IconInfoCircle } from '@tabler/icons-react';
import { useState } from 'react';
import type { FormField } from '../lib/types';
import type { PanelImport } from '../lib/panelImport';
import { notifyError } from './Ui';

/**
 * Innlesing fra sentralfil (Beta). Filen leses lokalt i nettleseren – ingenting sendes noe sted.
 * Viser en forhåndsvisning der man kan endre og velge bort rader før de fylles inn i vedlegget.
 */
export type PanelImportTarget = 'detectors' | 'controls' | 'panel';

type Rec = Record<string, string>;
interface Preview { result: PanelImport; rows: (Rec & { __on: string })[] }

const TARGET_TEXT: Record<PanelImportTarget, string> = {
  detectors: 'Rader med samme sløyfe og adresse som finnes fra før oppdateres (testet-dato beholdes). Nye rader legges til.',
  controls: 'Rader med samme adresse som finnes fra før oppdateres. Nye legges til under de ferdige radene.',
  panel: 'Bare feltene som er krysset av fylles inn.',
};

const PANEL_KEYS: { key: string; from: (r: PanelImport) => string | undefined; replace?: boolean }[] = [
  { key: 'fabrikat', from: (r) => r.panel.fabrikat, replace: true },
  { key: 'sentraltype', from: (r) => r.panel.sentraltype, replace: true },
  { key: 'programvareversjon', from: (r) => r.panel.programvareversjon, replace: true },
  { key: 'antall_sloyfer', from: (r) => r.panel.antall_sloyfer },
  { key: 'antall_detektorer', from: (r) => r.panel.antall_detektorer },
  { key: 'antall_manuelle', from: (r) => r.panel.antall_manuelle },
  { key: 'konfig_lagret', from: () => 'ja' },
];

/** Avgjør om vedlegget kan fylles fra sentralfil (detektorliste, Styringer eller Brannalarmsentral). */
export function panelImportTarget(kind: string, fields: FormField[]): PanelImportTarget | null {
  const has = (k: string) => fields.some((f) => f.key === k);
  if (kind === 'detectors') return 'detectors';
  if (kind === 'table' && has('styring') && has('utlost_av')) return 'controls';
  if (kind === 'fields' && has('fabrikat') && has('sentraltype')) return 'panel';
  return null;
}

export function PanelImportButton({ target, fields, current, onApply }: {
  target: PanelImportTarget; fields: FormField[]; current?: Rec; onApply: (rows: Rec[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);

  async function read(file: File | null) {
    if (!file) return;
    setBusy(true);
    try {
      const [{ parsePanelFile }, { browserPanelDeps }] = await Promise.all([import('../lib/panelImport'), import('../lib/panelImport/browserDeps')]);
      const result = await parsePanelFile(file.name, new Uint8Array(await file.arrayBuffer()), browserPanelDeps);
      let rows: Preview['rows'];
      if (target === 'detectors') rows = result.detectors.map((d) => ({ ...d, __on: '1' }));
      else if (target === 'controls') rows = result.controls.map((c) => ({ ...c, __on: '1' }));
      else {
        rows = PANEL_KEYS.filter((p) => fields.some((f) => f.key === p.key)).map((p) => {
          const v = p.from(result) ?? '';
          const cur = current?.[p.key] ?? '';
          const on = v !== '' && v !== cur && (p.replace || cur === '');
          return { key: p.key, value: v, __on: on ? '1' : '' };
        });
      }
      setPreview({ result, rows });
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  const setCell = (i: number, k: string, v: string) =>
    setPreview((p) => p && { ...p, rows: p.rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const chosen = preview?.rows.filter((r) => r.__on) ?? [];
  const allOn = !!preview && chosen.length === preview.rows.length;

  const cols: { key: string; label: string; w?: number }[] = target === 'detectors'
    ? [{ key: 'sloyfe', label: 'Sløyfe', w: 70 }, { key: 'adresse', label: 'Adresse', w: 100 }, { key: 'type', label: 'Type', w: 140 }, { key: 'sone', label: 'Sone', w: 180 }, { key: 'plassering', label: 'Plassering' }]
    : [{ key: 'styring', label: 'Styring' }, { key: 'adresse', label: 'Adresse', w: 140 }, { key: 'utlost_av', label: 'Utløses av' }];
  const label = (k: string) => fields.find((f) => f.key === k)?.label ?? k;

  return (
    <>
      <Group gap="xs" mb="sm">
        <FileButton onChange={read} accept=".xml,.bz2,.tar,.gfd,.gfl,.fepx,.fep,.bck,.mdb,.json,.fsc,.ac">
          {(props) => <Button {...props} size="xs" variant="light" leftSection={busy ? <Loader size={14} /> : <IconFileImport size={16} />} disabled={busy}>Les inn fra sentralfil</Button>}
        </FileButton>
        <Badge size="sm" variant="outline" color="grape">Beta</Badge>
        <Text size="xs" c="dimmed">AutroPrime, AutroSafe, Elotec, Eltek FireWin, Nortek, Esmi, Siemens. Filen leses bare her i nettleseren.</Text>
      </Group>

      <Modal opened={!!preview} onClose={() => setPreview(null)} size={target === 'panel' ? 'lg' : '100%'}
        title={<Group gap="xs"><Text fw={600}>Innlesing fra sentralfil</Text><Badge size="sm" variant="outline" color="grape">Beta</Badge></Group>}>
        {preview && (
          <Stack gap="sm">
            <Text size="sm"><b>{preview.result.format}</b>{preview.result.site ? ` · ${preview.result.site}` : ''}</Text>
            {preview.result.notes.map((n) => <Alert key={n} color="yellow" variant="light" icon={<IconInfoCircle size={18} />} p="xs"><Text size="sm">{n}</Text></Alert>)}
            <Text size="sm" c="dimmed">{TARGET_TEXT[target]} Du kan rette i feltene før du fyller inn.</Text>

            {!preview.rows.length ? (
              <Text size="sm">Fant ingen {target === 'detectors' ? 'detektorer' : target === 'controls' ? 'styringer' : 'opplysninger'} i filen.</Text>
            ) : target === 'panel' ? (
              <Table withTableBorder>
                <Table.Thead><Table.Tr><Table.Th w={36} /><Table.Th>Felt</Table.Th><Table.Th>Nå</Table.Th><Table.Th>Fra filen</Table.Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {preview.rows.map((r, i) => (
                    <Table.Tr key={r.key}>
                      <Table.Td><Checkbox checked={!!r.__on} onChange={(e) => setCell(i, '__on', e.currentTarget.checked ? '1' : '')} aria-label={`Fyll inn ${label(r.key)}`} /></Table.Td>
                      <Table.Td><Text size="sm">{label(r.key)}</Text></Table.Td>
                      <Table.Td><Text size="sm" c="dimmed">{current?.[r.key] || '–'}</Text></Table.Td>
                      <Table.Td><TextInput size="xs" value={r.value} onChange={(e) => setCell(i, 'value', e.currentTarget.value)} /></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            ) : (
              <ScrollArea.Autosize mah="60vh" type="auto">
                <Table withTableBorder withColumnBorders stickyHeader style={{ minWidth: 700 }}>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th w={36}><Checkbox checked={allOn} indeterminate={!allOn && chosen.length > 0} aria-label="Velg alle"
                        onChange={(e) => { const on = e.currentTarget.checked ? '1' : ''; setPreview((p) => p && { ...p, rows: p.rows.map((r) => ({ ...r, __on: on })) }); }} /></Table.Th>
                      {cols.map((c) => <Table.Th key={c.key} w={c.w}>{c.label}</Table.Th>)}
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {preview.rows.map((r, i) => (
                      <Table.Tr key={i} style={{ opacity: r.__on ? 1 : 0.45 }}>
                        <Table.Td><Checkbox checked={!!r.__on} onChange={(e) => setCell(i, '__on', e.currentTarget.checked ? '1' : '')} aria-label="Ta med" /></Table.Td>
                        {cols.map((c) => (
                          <Table.Td key={c.key} p={2}>
                            <input className="ik-cell" value={r[c.key] ?? ''} onChange={(e) => setCell(i, c.key, e.currentTarget.value)}
                              list={c.key === 'type' ? 'ik-det-types' : undefined}
                              style={{ width: '100%', border: 0, background: 'transparent', font: 'inherit', fontSize: 13, padding: '4px 6px' }} />
                          </Table.Td>
                        ))}
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
                <datalist id="ik-det-types">
                  {['Røyk', 'Varme', 'Multi', 'Flamme', 'Linjedetektor', 'Aspirasjon', 'Manuell melder', 'Sirene/klokke', 'Annet'].map((t) => <option key={t} value={t} />)}
                </datalist>
              </ScrollArea.Autosize>
            )}

            <Group justify="space-between">
              <Text size="sm" c="dimmed">{chosen.length} av {preview.rows.length} valgt</Text>
              <Group gap="xs">
                <Button variant="default" onClick={() => setPreview(null)}>Avbryt</Button>
                <Button disabled={!chosen.length} onClick={() => {
                  onApply(chosen.map(({ __on: _, ...rest }) => rest));
                  setPreview(null);
                }}>Fyll inn{chosen.length ? ` (${chosen.length})` : ''}</Button>
              </Group>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}

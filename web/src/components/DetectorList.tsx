import {
  ActionIcon, Badge, Box, Button, Checkbox, FileButton, Group, Menu, Modal, Progress, SegmentedControl, Select, Stack, Text, TextInput,
} from '@mantine/core';
import { IconDownload, IconPencil, IconPlus, IconSearch, IconTrash, IconUpload } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { coverage, type Coverage, detectorIdentity, type DetectorSort, fromSheet, mergeImport, sortDetectors, toSheet, toggleTested } from '../lib/detectors';
import { newId } from '../lib/db';
import { downloadFile, parseCsv, parseXlsx, toCsv, toXlsx } from '../lib/sheet';
import type { DetectorData, DetectorRow, FormField } from '../lib/types';

const fmt = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso ?? '');

function CoverageTile({ title, c }: { title: string; c: Coverage }) {
  const color = c.total === 0 ? 'gray' : c.ok ? 'green' : 'orange';
  return (
    <Box p={10} style={{ flex: 1, minWidth: 150, borderRadius: 10, border: '1px solid var(--mantine-color-gray-3)', background: 'white' }}>
      <Group justify="space-between" gap={6} wrap="nowrap">
        <Text size="sm" fw={600} truncate style={{ minWidth: 0 }}>{title}</Text>
        <Badge color={color} variant="light" style={{ flexShrink: 0, overflow: 'visible' }}>{c.total ? `${Math.round(c.pct)} %` : '–'}</Badge>
      </Group>
      <Text size="xs" c="dimmed">{c.tested} av {c.need} testet · mål {c.target} % av {c.total}</Text>
      <Progress mt={6} value={c.need ? Math.min(100, (c.tested * 100) / c.need) : 100} color={color} size={6} radius="xl" />
    </Box>
  );
}

/**
 * Detektorliste: kryss av «Testet» (dato settes automatisk), telling mot mål, sortering etter adresse,
 * sone eller sist testet, søk, rediger rader, import/eksport (CSV og Excel). Brukes på nettsiden og i appen.
 */
/**
 * Linja under adressen: sonenavnet (og plassering hvis den er noe annet).
 * Sløyfen vises bare når den ikke allerede står i adressen (1.001 = sløyfe 1; Autronica «A1 004» = sløyfe A1).
 */
export function subLine(v: Record<string, string | undefined>): string {
  const ad = v.adresse ?? '';
  const inAddr = !!v.sloyfe && (ad.startsWith(`${v.sloyfe}.`) || ad.startsWith(`${v.sloyfe} `) || /^[A-Z]\d/.test(ad) && ad.slice(1).startsWith(`${v.sloyfe} `));
  const plass = v.plassering && v.plassering !== v.sone ? v.plassering : '';
  return [!inAddr && v.sloyfe && `Sløyfe ${v.sloyfe}`, v.sone, plass].filter(Boolean).join(' · ');
}

/** Når sonen er det som skiller detektorene: plassering under sonen, og adressen bare når den ikke er lik på alle. */
export function zoneSubLine(v: Record<string, string | undefined>, sameAddress: boolean): string {
  const plass = v.plassering && v.plassering !== v.sone ? v.plassering : '';
  return [plass, !sameAddress && v.adresse && `Adresse ${v.adresse}`].filter(Boolean).join(' · ');
}

/** Regneark detektorlisten kan importere (også ved dra og slipp). */
export const SHEET_ACCEPT = '.csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function DetectorListEditor({ title, columns, data, onChange, readOnly, file }: {
  title: string; columns: FormField[]; data: DetectorData; onChange: (d: DetectorData) => void; readOnly?: boolean;
  /** Regneark dratt inn i vinduet: importeres som med «Importer». */
  file?: File | null;
}) {
  // Starter med det som skiller detektorene på anlegget (adresse eller sone), til brukeren velger selv
  const [picked, setSort] = useState<DetectorSort | null>(null);
  const identity = useMemo(() => detectorIdentity(data.rows), [data.rows]);
  const sort = picked ?? identity;
  const showBy = sort === 'sist_testet' ? identity : sort;
  const hasZones = data.rows.some((r) => (r.values.sone ?? '').trim());
  const sameAddress = new Set(data.rows.map((r) => `${r.values.sloyfe ?? ''}|${r.values.adresse ?? ''}`)).size <= 1;
  const nameOf = (r: DetectorRow) => (showBy === 'sone' ? r.values.sone || '(uten sone)' : r.values.adresse || '(uten adresse)');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<DetectorRow | null>(null);
  const [imp, setImp] = useState<{ rows: DetectorRow[]; unknown: string[]; name: string } | null>(null);
  const today = dayjs().format('YYYY-MM-DD');
  const cov = coverage(data);
  const s = q.trim().toLowerCase();
  const shown = useMemo(() => sortDetectors(data.rows, sort)
    .filter((r) => !s || Object.values(r.values).some((v) => String(v ?? '').toLowerCase().includes(s))), [data.rows, sort, s]);
  const setRows = (rows: DetectorRow[]) => onChange({ ...data, rows });

  useEffect(() => { if (file && !readOnly) void readFile(file); }, [file]); // eslint-disable-line react-hooks/exhaustive-deps
  async function readFile(f: File | null) {
    if (!f) return;
    try {
      const sheet = /\.xlsx$/i.test(f.name) ? parseXlsx(new Uint8Array(await f.arrayBuffer())) : parseCsv(await f.text());
      const res = fromSheet(columns, sheet);
      setImp({ ...res, name: f.name });
    } catch (e) {
      setImp({ rows: [], unknown: [`Kunne ikke lese filen: ${e instanceof Error ? e.message : e}`], name: f.name });
    }
  }
  const exportAs = (kind: 'csv' | 'xlsx', empty = false) => {
    const sheet = toSheet(columns, empty ? [] : data.rows);
    const name = empty ? `${title.replace(/[^\p{L}\p{N}]+/gu, '_')}_mal` : `${title.replace(/[^\p{L}\p{N}]+/gu, '_')}_${today}`;
    if (kind === 'csv') downloadFile(`${name}.csv`, toCsv(sheet), 'text/csv;charset=utf-8');
    else downloadFile(`${name}.xlsx`, toXlsx(sheet, 'Detektorliste') as unknown as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };

  return (
    <Stack gap="sm">
      <Group gap="sm" align="stretch">
        <CoverageTile title="Manuelle meldere" c={cov.manual} />
        <CoverageTile title="Detektorer" c={cov.detectors} />
      </Group>
      <Checkbox size="sm" disabled={readOnly} checked={!!data.cannot_scan} onChange={(e) => onChange({ ...data, cannot_scan: e.currentTarget.checked })}
        label="Sløyfen kan ikke skannes (mål 25 % av detektorene i stedet for 10 %)" />

      <Group gap="xs" wrap="wrap">
        <SegmentedControl size="xs" value={sort} onChange={(v) => setSort(v as DetectorSort)}
          data={[{ value: 'adresse', label: 'Adresse' }, ...(hasZones || sort === 'sone' ? [{ value: 'sone', label: 'Sone' }] : []), { value: 'sist_testet', label: 'Sist testet' }]} />
        <TextInput size="xs" placeholder="Søk" leftSection={<IconSearch size={14} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ flex: 1, minWidth: 120 }} />
        {!readOnly && <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setEdit({ id: newId(), values: {}, tested: false, last_tested: null })}>Ny</Button>}
        {!readOnly && (
          <FileButton accept={SHEET_ACCEPT} onChange={(f) => void readFile(f)}>
            {(props) => <Button {...props} size="xs" variant="default" leftSection={<IconUpload size={14} />}>Importer</Button>}
          </FileButton>
        )}
        <Menu position="bottom-end" withinPortal>
          <Menu.Target><Button size="xs" variant="default" leftSection={<IconDownload size={14} />}>Eksporter</Button></Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>Listen</Menu.Label>
            <Menu.Item disabled={!data.rows.length} onClick={() => exportAs('xlsx')}>Excel (.xlsx)</Menu.Item>
            <Menu.Item disabled={!data.rows.length} onClick={() => exportAs('csv')}>CSV</Menu.Item>
            <Menu.Divider />
            <Menu.Label>Tom mal (bare overskrifter)</Menu.Label>
            <Menu.Item onClick={() => exportAs('xlsx', true)}>Tom mal – Excel (.xlsx)</Menu.Item>
            <Menu.Item onClick={() => exportAs('csv', true)}>Tom mal – CSV</Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>

      {data.rows.length === 0 && <Text size="sm" c="dimmed">Ingen detektorer ennå. Legg til med «Ny», importer en liste fra sentralen (CSV/Excel), eller eksporter en tom mal og fyll den ut.</Text>}
      <Stack gap={0} style={{ border: data.rows.length ? '1px solid var(--mantine-color-gray-3)' : undefined, borderRadius: 10, overflow: 'hidden', background: 'white' }}>
        {shown.map((r) => (
          <Group key={r.id} gap={10} px={10} py={8} wrap="nowrap" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)', background: r.tested ? '#F1F8F2' : undefined }}>
            <Checkbox size="lg" color="green" disabled={readOnly} checked={r.tested} aria-label={`Testet ${nameOf(r)}`}
              onChange={() => setRows(data.rows.map((x) => (x.id === r.id ? toggleTested(x, today) : x)))} />
            <Box style={{ flex: 1, minWidth: 0 }} onClick={() => !readOnly && setEdit(r)}>
              <Group gap={6} wrap="nowrap">
                <Text fw={700} size="sm">{nameOf(r)}</Text>
                {r.values.type && <Badge size="sm" variant="light" color={/manuell/i.test(r.values.type) ? 'red' : 'gray'}>{r.values.type}</Badge>}
              </Group>
              <Text size="xs" c="dimmed" lineClamp={2}>{(showBy === 'sone' ? zoneSubLine(r.values, sameAddress) : subLine(r.values)) || ' '}</Text>
            </Box>
            <Text size="xs" c={r.tested ? 'green.8' : 'dimmed'} ta="right" w={92} fw={r.tested ? 600 : 400}>
              {r.tested ? `Testet ${fmt(r.last_tested)}` : r.last_tested ? `Sist ${fmt(r.last_tested)}` : 'Ikke registrert'}
            </Text>
            {!readOnly && <ActionIcon variant="subtle" color="gray" onClick={() => setEdit(r)} aria-label="Rediger"><IconPencil size={16} /></ActionIcon>}
          </Group>
        ))}
      </Stack>

      <Modal opened={edit != null} onClose={() => setEdit(null)} title={data.rows.some((r) => r.id === edit?.id) ? 'Rediger detektor' : 'Ny detektor'} centered>
        {edit && <Stack gap="sm">
          {columns.map((c) => c.type === 'select' && c.options
            ? <Select key={c.key} label={c.label} data={[...new Set([...c.options, ...(edit.values[c.key] ? [edit.values[c.key]] : [])])]}
                value={edit.values[c.key] || null} searchable clearable comboboxProps={{ withinPortal: true }}
                onChange={(v) => setEdit({ ...edit, values: { ...edit.values, [c.key]: v ?? '' } })} />
            : <TextInput key={c.key} label={c.label} value={edit.values[c.key] ?? ''} data-autofocus={c.key === 'adresse' || undefined}
                onChange={(e) => { const v = e.currentTarget.value; setEdit({ ...edit, values: { ...edit.values, [c.key]: v } }); }} />)}
          <TextInput label="Sist testet" placeholder="dd.mm.åååå" value={fmt(edit.last_tested)} onChange={(e) => {
            const v = e.currentTarget.value.trim(); const m = v.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
            setEdit({ ...edit, last_tested: m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v || null });
          }} />
          <Group justify="space-between">
            {data.rows.some((r) => r.id === edit.id)
              ? <Button variant="subtle" color="red" leftSection={<IconTrash size={14} />} onClick={() => { setRows(data.rows.filter((r) => r.id !== edit.id)); setEdit(null); }}>Slett</Button>
              : <span />}
            <Group gap="xs">
              <Button variant="default" onClick={() => setEdit(null)}>Avbryt</Button>
              <Button onClick={() => {
                const exists = data.rows.some((r) => r.id === edit.id);
                setRows(exists ? data.rows.map((r) => (r.id === edit.id ? edit : r)) : [...data.rows, edit]);
                setEdit(null);
              }}>Lagre</Button>
            </Group>
          </Group>
        </Stack>}
      </Modal>

      <Modal opened={imp != null} onClose={() => setImp(null)} title={`Importer ${imp?.name ?? ''}`} centered>
        {imp && <Stack gap="sm">
          <Text size="sm">Fant <b>{imp.rows.length}</b> {imp.rows.length === 1 ? 'rad' : 'rader'}{imp.rows.some((r) => r.last_tested) ? ' (med dato sist testet)' : ''}.</Text>
          {imp.unknown.length > 0 && <Text size="xs" c="dimmed">Kolonner som ikke ble brukt: {imp.unknown.join(', ')}</Text>}
          {imp.rows.slice(0, 5).map((r) => <Text key={r.id} size="xs" ff="monospace">{[r.values.sloyfe, r.values.adresse, r.values.type, r.values.sone, r.values.plassering].filter(Boolean).join(' · ')}</Text>)}
          {imp.rows.length > 5 && <Text size="xs" c="dimmed">… og {imp.rows.length - 5} til</Text>}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setImp(null)}>Avbryt</Button>
            {data.rows.length > 0 && <Button variant="light" color="red" disabled={!imp.rows.length} onClick={() => { setRows(imp.rows); setImp(null); }}>Erstatt listen</Button>}
            <Button disabled={!imp.rows.length} onClick={() => { setRows(mergeImport(data.rows, imp.rows)); setImp(null); }}>
              {data.rows.length ? 'Legg til / oppdater' : 'Importer'}
            </Button>
          </Group>
        </Stack>}
      </Modal>
    </Stack>
  );
}

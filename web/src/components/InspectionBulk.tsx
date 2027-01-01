import { Button, Checkbox, Group, Menu, Modal, NumberInput, Progress, Select, Stack, Text, TextInput } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import {
  IconCheck, IconChevronDown, IconCircleCheck, IconEdit, IconFileSpreadsheet, IconFileTypePdf, IconLockOpen, IconMail, IconSquareCheck,
} from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { updateRow } from '../lib/db';
import { INSPECTION_STATUS, MONTHS, controlNumber, disciplineLabel, fmtDate, intervalLabel, plannedLabel } from '../lib/labels';
import { useMe } from '../lib/auth';
import { placeLabel, profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Building, Customer, Organization } from '../lib/types';
import { downloadFile, toXlsx } from '../lib/sheet';
import type { InspectionWithPlace } from '../pages/Inspections';
import { CompleteManyModal } from './CompleteInspection';
import { HoursInput } from './HoursInput';
import { IntervalInput } from './IntervalInput';
import { notifyError, notifyOk } from './Ui';

/** Felt som kan endres på flere kontroller samtidig. Bare feltene som krysses av, endres. */
type FieldKey = 'project_number' | 'title' | 'planned' | 'planned_date' | 'performed_by' | 'responsible_id' | 'observer_id' | 'interval_months' | 'hour_estimate' | 'hours_spent';
const FIELDS: { key: FieldKey; label: string }[] = [
  { key: 'project_number', label: 'Prosjektnr.' },
  { key: 'title', label: 'Tittel' },
  { key: 'planned', label: 'Kontrollmåned og år' },
  { key: 'planned_date', label: 'Kontrolldato' },
  { key: 'performed_by', label: 'Utføres av' },
  { key: 'responsible_id', label: 'Ansvarlig' },
  { key: 'observer_id', label: 'Observatør' },
  { key: 'interval_months', label: 'Intervall' },
  { key: 'hour_estimate', label: 'Timeestimat' },
  { key: 'hours_spent', label: 'Timer brukt' },
];

/** Handlingsmeny for valgte kontroller (egen utforming): endre flere, PDF, fullført, lås opp, Excel. */
export function InspectionBulkMenu({ selected, all, setSelected }: {
  selected: InspectionWithPlace[]; all: InspectionWithPlace[]; setSelected: (ids: string[]) => void;
}) {
  const qc = useQueryClient();
  const { orgId } = useMe();
  const profiles = useProfiles();
  const [editing, setEditing] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [printing, setPrinting] = useState<{ done: number; total: number } | null>(null);
  const n = selected.length;
  const ongoing = selected.filter((k) => k.status === 'utkast');
  const completed = selected.filter((k) => k.status === 'fullfort');
  const printable = selected.filter((k) => k.status !== 'planlagt');
  const allMarked = all.length > 0 && n === all.length;
  const refresh = () => qc.invalidateQueries({ queryKey: ['inspections'] });

  // completed_at beholdes, så rapportene får samme kontrolldato når kontrollene fullføres igjen
  async function reopen(list: InspectionWithPlace[]) {
    try {
      for (const k of list) await updateRow('inspections', k.id, { status: 'utkast' });
      refresh();
      notifyOk(`${list.length} kontroller låst opp. Kontrolldatoen beholdes.`);
    } catch (e) { notifyError(e); refresh(); }
  }

  async function printPdf() {
    const ids = printable.map((k) => k.id);
    setPrinting({ done: 0, total: ids.length });
    try {
      const { downloadInspectionReports } = await import('../lib/report/generate');
      const failed = await downloadInspectionReports(ids, (done) => setPrinting({ done, total: ids.length }));
      if (failed) notifyError(`${failed} av ${ids.length} rapporter kunne ikke lages`);
      else notifyOk(`${ids.length} rapporter lastet ned`);
    } catch (e) { notifyError(e); } finally { setPrinting(null); }
  }

  /** E-postutkast per bygg med PDF-ene vedlagt, tekst og mottakere (se lib/reportMail). */
  async function sendMail() {
    const list = printable;
    setPrinting({ done: 0, total: list.length });
    try {
      const [{ renderInspectionReport, uniqueName }, mail] = await Promise.all([import('../lib/report/generate'), import('../lib/reportMail')]);
      const byBuilding = new Map<string, InspectionWithPlace[]>();
      for (const k of list) {
        const b = k.installations?.buildings?.id ?? 'ukjent';
        byBuilding.set(b, [...(byBuilding.get(b) ?? []), k]);
      }
      const bIds = [...byBuilding.keys()].filter((x) => x !== 'ukjent');
      const buildings = bIds.length ? await q<Building[]>(supabase.from('buildings').select('*').in('id', bIds)) : [];
      const cIds = [...new Set(buildings.map((b) => b.customer_id))];
      const customers = cIds.length ? await q<Customer[]>(supabase.from('customers').select('*').in('id', cIds)) : [];
      const org = await q<Organization>(supabase.from('organizations').select('*').eq('id', orgId).single());
      let done = 0;
      let missingTo = 0;
      for (const [bId, ks] of byBuilding) {
        const b = buildings.find((x) => x.id === bId);
        const c = customers.find((x) => x.id === b?.customer_id) ?? null;
        const taken = new Set<string>();
        const files: { name: string; blob: Blob }[] = [];
        const ordered = [...ks].sort((a, z) => (a.installations?.discipline ?? '').localeCompare(z.installations?.discipline ?? '', 'nb'));
        for (const k of ordered) {
          const { blob, filename } = await renderInspectionReport(k.id);
          files.push({ name: uniqueName(filename, taken), blob });
          setPrinting({ done: ++done, total: list.length });
        }
        const rcp = b ? mail.recipients(b, c, org, profiles.data ?? []) : { to: [], cc: [] };
        if (!rcp.to.length) missingTo++;
        const when = ordered.map((k) => k.completed_at ?? k.started_at ?? '').filter(Boolean).sort().pop();
        const m = mail.mailText({
          building: b?.name ?? 'bygget', customer: c?.name ?? '', year: when ? dayjs(when).year() : dayjs().year(),
          projectNumbers: [...new Set(ordered.map((k) => (k.project_number ?? k.case_number)?.trim()).filter((x): x is string => !!x))],
          disciplines: ordered.map((k) => k.installations?.discipline ?? ''),
          titles: ordered.map((k) => k.title),
          intro: org.report_mail_intro, outro: org.report_mail_outro, note: c?.mail_note,
        });
        const eml = await mail.reportMailEml({ ...rcp, ...m, files });
        downloadFile(`E-post - ${(b?.name ?? 'rapporter').replace(/[\\/:*?"<>|]+/g, ' ')}.eml`, eml, 'message/rfc822');
        await new Promise((r) => setTimeout(r, 400));
      }
      notifyOk(`${byBuilding.size === 1 ? 'E-posten er' : `${byBuilding.size} e-poster er`} lastet ned – åpne fila for å se over og sende fra Outlook`
        + (missingTo ? `. ${missingTo} mangler mottaker: fyll inn «E-post for servicerapporter» eller kontaktperson på bygget` : ''));
    } catch (e) { notifyError(e); } finally { setPrinting(null); }
  }

  function exportExcel() {
    const head = ['Kontrollnr', 'Tittel', 'Kunde', 'Bygg', 'Anlegg', 'Fag', 'Status', 'Planlagt', 'Kontrolldato', 'Utført', 'Utføres av', 'Ansvarlig', 'Intervall'];
    const rows = selected.map((k) => {
      const i = k.installations;
      return [
        controlNumber(k), k.title ?? '', i?.buildings?.customers?.name ?? '', i?.buildings?.name ?? '', i?.name ?? '', i ? disciplineLabel(i.discipline) : '',
        INSPECTION_STATUS[k.status]?.label ?? k.status, plannedLabel(k), k.planned_date ? fmtDate(k.planned_date) : '', k.completed_at ? fmtDate(k.completed_at) : '',
        profileName(profiles.data, k.performed_by), profileName(profiles.data, k.responsible_id), k.interval_months ? intervalLabel(k.interval_months) : '',
      ].map((x) => x ?? '');
    });
    downloadFile(`kontroller-${dayjs().format('YYYY-MM-DD')}.xlsx`, toXlsx([head, ...rows], 'Kontroller'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  return (
    <>
      <CompleteManyModal list={ongoing} opened={completing} onClose={() => setCompleting(false)} onDone={refresh} />
      <Menu position="bottom-end" withinPortal width={270}>
        <Menu.Target>
          <Button size="xs" color={n ? 'dark' : 'gray'} variant={n ? 'filled' : 'default'} rightSection={<IconChevronDown size={14} />}>
            {n ? `Valgte (${n})` : 'Velg kontroller'}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>{n ? `${n} kontroller valgt` : 'Kryss av kontroller i listen'}</Menu.Label>
          <Menu.Item leftSection={<IconEdit size={16} />} disabled={!n} onClick={() => setEditing(true)}>Endre valgte …</Menu.Item>
          <Menu.Item leftSection={<IconFileTypePdf size={16} />} disabled={!printable.length} onClick={printPdf}>
            Last ned PDF ({printable.length} {printable.length === 1 ? 'fil' : 'filer'})
          </Menu.Item>
          <Menu.Item leftSection={<IconMail size={16} />} disabled={!printable.length} onClick={() => sendMail()}>
            Send rapport på e-post{printable.length ? ` (${printable.length})` : ''}
          </Menu.Item>
          <Menu.Item leftSection={<IconCircleCheck size={16} />} disabled={!ongoing.length} onClick={() => setCompleting(true)}>
            Sett som fullført{ongoing.length ? ` (${ongoing.length})` : ''}
          </Menu.Item>
          <Menu.Item leftSection={<IconLockOpen size={16} />} disabled={!completed.length} onClick={() => reopen(completed)}>
            Lås opp{completed.length ? ` (${completed.length})` : ''}
          </Menu.Item>
          <Menu.Item leftSection={<IconFileSpreadsheet size={16} />} disabled={!n} onClick={exportExcel}>Eksporter til Excel</Menu.Item>
          <Menu.Divider />
          <Menu.Item leftSection={allMarked ? <IconSquareCheck size={16} /> : <IconCheck size={16} />} onClick={() => setSelected(allMarked ? [] : all.map((k) => k.id))}>
            {allMarked ? 'Fjern alle valg' : `Velg alle (${all.length})`}
          </Menu.Item>
          {n > 0 && !allMarked && <Menu.Item onClick={() => setSelected([])}>Fjern alle valg</Menu.Item>}
        </Menu.Dropdown>
      </Menu>
      <BulkEditModal opened={editing} list={selected} onClose={() => setEditing(false)} onDone={refresh} />
      <Modal opened={!!printing} onClose={() => undefined} withCloseButton={false} centered title="Lager PDF-rapporter">
        {printing && (
          <Stack gap="xs">
            <Text size="sm">{printing.done} av {printing.total} ferdig. Én fil per kontroll.</Text>
            <Progress value={(printing.done / Math.max(1, printing.total)) * 100} animated />
            <Text size="xs" c="dimmed">Spør nettleseren om å tillate flere nedlastinger, svar ja.</Text>
          </Stack>
        )}
      </Modal>
    </>
  );
}

function BulkEditModal({ opened, list, onClose, onDone }: { opened: boolean; list: InspectionWithPlace[]; onClose: () => void; onDone: () => void }) {
  const profiles = useProfiles();
  const now = dayjs();
  const [on, setOn] = useState<FieldKey[]>([]);
  const [busy, setBusy] = useState(false);
  const [v, setV] = useState({
    title: '', project_number: '', planned_year: now.year(), planned_month: now.month() + 1, planned_date: null as string | null,
    performed_by: null as string | null, responsible_id: null as string | null, observer_id: null as string | null,
    interval_months: null as number | null, hour_estimate: null as number | null, hours_spent: null as number | null,
  });
  const staff = (profiles.data ?? []).filter((p) => p.active && p.role !== 'forvalter').map((p) => ({ value: p.id, label: p.full_name || p.email || p.id }));
  const toggle = (k: FieldKey) => setOn((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const close = () => { setOn([]); onClose(); };

  async function save() {
    const patch: Record<string, unknown> = {};
    if (on.includes('title')) patch.title = v.title.trim() || null;
    if (on.includes('project_number')) patch.project_number = v.project_number.trim() || null;
    if (on.includes('planned')) { patch.planned_year = v.planned_year; patch.planned_month = v.planned_month; }
    if (on.includes('planned_date')) {
      patch.planned_date = v.planned_date;
      if (v.planned_date) { patch.planned_year = dayjs(v.planned_date).year(); patch.planned_month = dayjs(v.planned_date).month() + 1; }
    }
    for (const k of ['performed_by', 'responsible_id', 'observer_id', 'interval_months', 'hour_estimate', 'hours_spent'] as const) if (on.includes(k)) patch[k] = v[k];
    if (!Object.keys(patch).length) return notifyError('Kryss av minst ett felt som skal endres');
    setBusy(true);
    try {
      for (const k of list) await updateRow('inspections', k.id, patch);
      notifyOk(`${list.length} kontroller endret`);
      onDone();
      close();
    } catch (e) { notifyError(e); onDone(); } finally { setBusy(false); }
  }

  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }));
  const input = (k: FieldKey) => {
    switch (k) {
      case 'project_number': return <TextInput aria-label="Prosjektnr." placeholder="Prosjektnr. – tom = fjern" value={v.project_number} onChange={(e) => set('project_number', e.currentTarget.value)} />;
      case 'title': return <TextInput aria-label="Tittel" placeholder="Tom = malens navn" value={v.title} onChange={(e) => set('title', e.currentTarget.value)} />;
      case 'planned': return (
        <Group grow>
          <Select aria-label="Kontrollmåned" data={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} value={String(v.planned_month)}
            onChange={(x) => set('planned_month', Number(x ?? 1))} allowDeselect={false} comboboxProps={{ withinPortal: true }} />
          <NumberInput aria-label="Kontrollår" min={2000} max={2100} value={v.planned_year} onChange={(x) => set('planned_year', Number(x) || now.year())} />
        </Group>
      );
      case 'planned_date': return (
        <DateInput aria-label="Kontrolldato" valueFormat="DD.MM.YYYY" clearable placeholder="Tom = fjern dato" popoverProps={{ withinPortal: true }}
          value={v.planned_date ? dayjs(v.planned_date).toDate() : null} onChange={(d) => set('planned_date', d ? dayjs(d).format('YYYY-MM-DD') : null)} />
      );
      case 'performed_by': case 'responsible_id': case 'observer_id': return (
        <Select aria-label={FIELDS.find((f) => f.key === k)!.label} data={staff} clearable searchable placeholder="Tom = ingen"
          value={v[k]} onChange={(x) => set(k, x)} comboboxProps={{ withinPortal: true }} />
      );
      case 'interval_months': return <IntervalInput value={v.interval_months} onChange={(x) => set('interval_months', x)} />;
      case 'hours_spent': return <HoursInput aria-label="Timer brukt" placeholder="Timer per kontroll" value={v.hours_spent} onChange={(x) => set('hours_spent', x)} />;
      case 'hour_estimate': return (
        <NumberInput aria-label="Timeestimat" min={0} decimalScale={1} decimalSeparator="," value={v.hour_estimate ?? ''}
          onChange={(x) => set('hour_estimate', x === '' ? null : Number(x))} />
      );
    }
  };

  return (
    <Modal opened={opened} onClose={close} title={`Endre ${list.length} kontroller`} size="lg">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">Kryss av feltene som skal endres. Felt som ikke er krysset av, beholder verdien sin på hver kontroll.</Text>
        {FIELDS.map((f) => (
          <Stack key={f.key} gap={6} p="xs" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8, background: on.includes(f.key) ? 'var(--mantine-color-blue-light)' : undefined }}>
            <Checkbox label={f.label} checked={on.includes(f.key)} onChange={() => toggle(f.key)} />
            {on.includes(f.key) && input(f.key)}
          </Stack>
        ))}
        <Text size="xs" c="dimmed">Gjelder: {list.slice(0, 4).map((k) => `${controlNumber(k)} ${placeLabel(k.installations)}`).join(' · ')}{list.length > 4 ? ` … og ${list.length - 4} til` : ''}</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>Avbryt</Button>
          <Button loading={busy} disabled={!on.length} onClick={save}>Lagre på {list.length} kontroller</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

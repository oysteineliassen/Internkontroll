import { Button, Group, Menu, Modal, Stack, Text, Textarea } from '@mantine/core';
import {
  IconCheck, IconChevronDown, IconCircleCheck, IconEdit, IconFileSpreadsheet, IconMail, IconPrinter, IconSquareCheck, IconTool, IconTrash, IconUsers,
} from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useMe } from '../lib/auth';
import { csvCell } from '../lib/csv';
import { insertRow, softDelete, statusPatch, updateRow } from '../lib/db';
import { categoryInfo, devNumber, fmtDate, statusLabel } from '../lib/labels';
import { placeLabel } from '../lib/queries';
import type { DeviationWithPlace } from '../lib/types';
import { FormModal } from './FormModal';
import { TenantSelect } from './TenantSelect';
import { tenantFields } from '../lib/tenants';
import { confirmDelete, notifyError, notifyOk } from './Ui';

const columns = (d: DeviationWithPlace) => [
  devNumber(d), d.title, categoryInfo(d).label, statusLabel(d.status), placeLabel(d.installations), d.location ?? '',
  d.description ?? '', d.action_text ?? '', d.due_date ? fmtDate(d.due_date) : '', d.cost_estimate != null ? String(d.cost_estimate) : '',
];
const HEAD = ['Nr', 'Avvik', 'Grad', 'Status', 'Sted', 'Lokasjon', 'Beskrivelse', 'Tiltak', 'Frist', 'Prisoverslag (kr)'];

/** Excel: semikolon-separert CSV med BOM (åpnes riktig i norsk Excel). */
function exportExcel(rows: DeviationWithPlace[]) {
  const csv = '﻿' + [HEAD, ...rows.map(columns)].map((r) => r.map(csvCell).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `avvik-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Utskriftsvennlig liste i nytt vindu – «Lagre som PDF» i utskriftsdialogen. */
function printList(rows: DeviationWithPlace[]) {
  const h = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
  const body = rows.map((d) => `<tr>${columns(d).slice(0, 9).map((v) => `<td>${h(v)}</td>`).join('')}</tr>`).join('');
  const w = window.open('', '_blank');
  if (!w) { notifyError('Nettleseren blokkerte vinduet – tillat popup for å skrive ut'); return; }
  w.document.write(`<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>Avviksliste</title><style>
    body{font:12px system-ui,sans-serif;margin:24px;color:#222}h1{font-size:18px;margin:0 0 4px}p{color:#666;margin:0 0 14px}
    table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}
    th{background:#2B2D42;color:#fff;font-weight:600}tr{page-break-inside:avoid}@page{size:A4 landscape;margin:12mm}
  </style></head><body><h1>Avviksliste</h1><p>${rows.length} avvik · ${new Date().toLocaleDateString('nb-NO')}</p>
  <table><thead><tr>${HEAD.slice(0, 9).map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
  <script>window.onload=()=>setTimeout(()=>window.print(),200)</script></body></html>`);
  w.document.close();
}

function sendEmail(rows: DeviationWithPlace[]) {
  const lines = rows.map((d) => `${devNumber(d)} ${d.title} (${categoryInfo(d).label}) – ${placeLabel(d.installations)}${d.due_date ? `, frist ${fmtDate(d.due_date)}` : ''}${d.action_text ? `\n   Tiltak: ${d.action_text}` : ''}`);
  const body = `Hei,\n\nHer er ${rows.length === 1 ? 'avviket' : `${rows.length} avvik`} som må følges opp:\n\n${lines.join('\n')}\n\n`;
  const subject = rows.length === 1 ? `Avvik ${devNumber(rows[0])}: ${rows[0].title}` : `${rows.length} avvik til oppfølging`;
  window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.slice(0, 1800))}`;
}

/** Meny for merkede avvik (egen utforming): lukk, rediger, slett, merk, e-post, ordre, utskrift og Excel. */
export function DeviationBulkMenu({ selected, all, setSelected, onOrder, onOpen }: {
  selected: DeviationWithPlace[]; all: DeviationWithPlace[]; setSelected: (ids: string[]) => void;
  onOrder: () => void; onOpen: (id: string) => void;
}) {
  const { orgId, userId, isAdmin, isForvalter } = useMe();
  const qc = useQueryClient();
  const [closing, setClosing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tenanting, setTenanting] = useState(false);
  const n = selected.length;
  // Leietaker kan bare settes når alle valgte avvik er på samme bygg
  const bIds = [...new Set(selected.map((d) => d.installations?.buildings?.id ?? ''))];
  const oneBuilding = bIds.length === 1 && bIds[0] ? bIds[0] : null;
  const open = selected.filter((d) => d.status === 'apen');
  const refresh = () => qc.invalidateQueries({ queryKey: ['deviations'] });
  const allMarked = all.length > 0 && n === all.length;
  return (
    <>
      <Menu position="bottom-end" withinPortal width={260}>
        <Menu.Target>
          <Button size="xs" color={n ? 'dark' : 'gray'} variant={n ? 'filled' : 'default'} rightSection={<IconChevronDown size={14} />}>
            {n ? `${n} valgt` : 'Velg avvik'}
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>{n ? `${n} avvik valgt` : 'Trykk på avvik for å velge'}</Menu.Label>
          <Menu.Item leftSection={<IconCircleCheck size={16} />} disabled={!open.length} onClick={() => setClosing(true)}>Lukk avvik{open.length ? ` (${open.length})` : ''}</Menu.Item>
          {!isForvalter && <><Menu.Item leftSection={<IconEdit size={16} />} disabled={!n} onClick={() => (n === 1 ? onOpen(selected[0].id) : setEditing(true))}>{n > 1 ? 'Endre frist / ansvarlig' : 'Rediger'}</Menu.Item>
          <Menu.Item leftSection={<IconUsers size={16} />} disabled={!oneBuilding} onClick={() => setTenanting(true)}
            title={n && !oneBuilding ? 'Velg avvik fra ett bygg' : undefined}>Sett leietaker{n && !oneBuilding ? ' (ett bygg om gangen)' : ''}</Menu.Item></>}
          <Menu.Item leftSection={<IconTool size={16} />} disabled={!n} onClick={onOrder}>Lag ordre</Menu.Item>
          {isAdmin && <Menu.Item leftSection={<IconTrash size={16} />} color="red" disabled={!n}
            onClick={() => confirmDelete(n === 1 ? 'avviket' : `${n} avvik`, async () => { for (const d of selected) await softDelete('deviations', d.id); setSelected([]); refresh(); notifyOk('Slettet'); })}>Slett</Menu.Item>}
          <Menu.Divider />
          <Menu.Item leftSection={allMarked ? <IconSquareCheck size={16} /> : <IconCheck size={16} />} onClick={() => setSelected(allMarked ? [] : all.map((d) => d.id))}>
            {allMarked ? 'Merk ingen' : `Merk alle (${all.length})`}
          </Menu.Item>
          <Menu.Divider />
          <Menu.Item leftSection={<IconMail size={16} />} disabled={!n} onClick={() => sendEmail(selected)}>Send på e-post</Menu.Item>
          <Menu.Item leftSection={<IconPrinter size={16} />} disabled={!n} onClick={() => printList(selected)}>Skriv ut / lagre som PDF</Menu.Item>
          <Menu.Item leftSection={<IconFileSpreadsheet size={16} />} disabled={!n} onClick={() => exportExcel(selected)}>Eksporter til Excel</Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <CloseManyModal opened={closing} count={open.length} onClose={() => setClosing(false)} onSubmit={async (comment) => {
        const now = new Date().toISOString();
        for (const d of open) {
          await insertRow('deviation_actions', orgId, { deviation_id: d.id, performed_by: userId, performed_at: now, comment: comment || null, new_status: 'utbedret' });
          await updateRow('deviations', d.id, statusPatch(d, 'utbedret', userId, now));
        }
        refresh();
        notifyOk(`${open.length} avvik lukket`);
      }} />
      {tenanting && oneBuilding && <SetTenantModal buildingId={oneBuilding} count={n} onClose={() => setTenanting(false)} onSubmit={async (v) => {
        for (const d of selected) await updateRow('deviations', d.id, tenantFields(v));
        refresh();
        notifyOk(`Leietaker satt på ${n} avvik`);
      }} />}
      <FormModal opened={editing} onClose={() => setEditing(false)} title={`Endre ${n} avvik`} submitLabel="Lagre"
        fields={[
          { key: 'due_date', label: 'Ny frist', type: 'date', description: 'Tomt = uendret' },
          { key: 'responsible_profile_id', label: 'Ny ansvarlig', type: 'profile', description: 'Tomt = uendret' },
        ]}
        initial={{ due_date: null, responsible_profile_id: null }}
        onSubmit={async (v) => {
          const patch = Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && x !== ''));
          if (!Object.keys(patch).length) return;
          for (const d of selected) await updateRow('deviations', d.id, patch);
          refresh();
          notifyOk(`${n} avvik endret`);
        }} />
    </>
  );
}

function SetTenantModal({ buildingId, count, onClose, onSubmit }: { buildingId: string; count: number; onClose: () => void; onSubmit: (v: string | null) => Promise<void> }) {
  const [v, setV] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal opened onClose={onClose} title={`Sett leietaker på ${count} avvik`}>
      <Stack>
        <TenantSelect buildingId={buildingId} value={v} onChange={setV} />
        <Text size="xs" c="dimmed">Tomt = ikke angitt.</Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} onClick={async () => {
            setBusy(true);
            try { await onSubmit(v); onClose(); } catch (e) { notifyError(e); } finally { setBusy(false); }
          }}>Lagre</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function CloseManyModal({ opened, count, onClose, onSubmit }: { opened: boolean; count: number; onClose: () => void; onSubmit: (comment: string) => Promise<void> }) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal opened={opened} onClose={onClose} title={`Lukk ${count} avvik`}>
      <Stack>
        <Text size="sm">Avvikene får status «Utbedret».</Text>
        <Textarea label="Kommentar (valgfritt)" autosize minRows={2} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button color="green" loading={busy} onClick={async () => {
            setBusy(true);
            try { await onSubmit(comment.trim()); setComment(''); onClose(); } catch (e) { notifyError(e); } finally { setBusy(false); }
          }}>Lukk avvik</Button>
        </Group>
      </Stack>
    </Modal>
  );
}


import { Alert, Badge, Button, Card, Group, Table, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CardTable } from '../components/CardTable';
import { FormModal, type Field } from '../components/FormModal';
import { Loading, PageHeader, notifyError, notifyOk } from '../components/Ui';
import { useMe } from '../lib/auth';
import { certState, type Certificate } from '../lib/certificates';
import { blanksToNull, updateRow } from '../lib/db';
import { DISCIPLINES, disciplineLabel, fmtDate } from '../lib/labels';
import { q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';

const STATE = { utlopt: ['red', 'Utløpt'], snart: ['orange', 'Utløper snart'], ok: ['green', 'Gyldig'] } as const;
const personName = (p: Profile) => p.full_name || p.email || 'Ukjent';

/** Sertifikater og hvilke kontroller (fag) de brukes på i rapporten. Admin ser alles, andre bare sine egne. */
export function CertificatesPage() {
  const profiles = useProfiles();
  const { isAdmin, userId } = useMe();
  const qc = useQueryClient();
  const [edit, setEdit] = useState<{ p?: Profile; c?: Certificate } | null>(null);
  const people = (profiles.data ?? []).filter((p) => (isAdmin || p.id === userId) && (p.role === 'admin' || p.role === 'tekniker' || p.certificates?.length));
  const ready = people.length === 0 || people.some((p) => p.certificates !== undefined);
  const list = people.flatMap((p) => (p.certificates ?? []).map((c) => ({ p, c })));
  const without = people.filter((p) => p.active && !p.certificates?.length);

  const fields: Field[] = [
    ...(edit?.c || !isAdmin ? [] : [{ key: 'user', label: 'Person', type: 'select', required: true, searchable: true, options: people.filter((p) => p.active).map((p) => ({ value: p.id, label: personName(p) })) } as Field]),
    { key: 'name', label: 'Sertifikat', type: 'text', required: true, placeholder: 'F.eks. NEMKO-sertifikat' },
    { key: 'number', label: 'Nummer', type: 'text' },
    { key: 'disciplines', label: 'Brukes på', type: 'multiselect', options: DISCIPLINES, placeholder: 'Alle kontroller', description: 'Velg fagene sertifikatet skal stå på i rapporten. Tomt = alle.' },
    { key: 'valid_from', label: 'Gyldig fra (valgfri)', type: 'date' },
    { key: 'valid_to', label: 'Gyldig til (valgfri)', type: 'date', description: 'Et utløpt sertifikat vises ikke på kontroller utført etter datoen.' },
  ];

  /** Leser personen på nytt først, så en annens endring ikke blir overskrevet. */
  async function change(userId: string, fn: (l: Certificate[]) => Certificate[]) {
    const fresh = await q<Profile>(supabase.from('profiles').select('*').eq('id', userId).single());
    await updateRow('profiles', userId, { certificates: fn(fresh.certificates ?? []) });
    await qc.invalidateQueries({ queryKey: ['profiles'] });
  }
  const remove = (p: Profile, c: Certificate) => modals.openConfirmModal({
    title: `Slette ${c.name}?`,
    children: <Text size="sm">Sertifikatet fjernes{isAdmin ? ` fra ${personName(p)}` : ''}, også i gamle rapporter som lastes ned på nytt. Er det bare utløpt, så sett «Gyldig til» i stedet.</Text>,
    labels: { confirm: 'Slett', cancel: 'Avbryt' }, confirmProps: { color: 'red' },
    onConfirm: () => { change(p.id, (l) => l.filter((x) => x.id !== c.id)).then(() => notifyOk('Slettet'), notifyError); },
  });

  return (
    <>
      <PageHeader title={isAdmin ? 'Sertifikater' : 'Mine sertifikater'} subtitle="Vises på kontrolløren i rapporten"
        actions={<Button leftSection={<IconPlus size={16} />} disabled={!ready} onClick={() => setEdit({})}>Nytt sertifikat</Button>} />
      {profiles.isLoading ? <Loading what="sertifikater" /> : !ready ? <Alert color="orange">Databasen mangler migrasjon 57. Kjør den i Supabase først.</Alert> : (
        <Card withBorder p={0}>
          <CardTable minWidth={760}>
            <Table highlightOnHover>
              <Table.Thead><Table.Tr>
                {isAdmin && <Table.Th>Person</Table.Th>}<Table.Th>Sertifikat</Table.Th><Table.Th>Nummer</Table.Th><Table.Th>Brukes på</Table.Th><Table.Th>Gyldig til</Table.Th><Table.Th>Status</Table.Th><Table.Th />
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {list.map(({ p, c }) => {
                  const [color, label] = STATE[certState(c)];
                  return (
                    <Table.Tr key={c.id}>
                      {isAdmin && <Table.Td fw={500}>{personName(p)}</Table.Td>}<Table.Td>{c.name}</Table.Td><Table.Td>{c.number || '–'}</Table.Td>
                      <Table.Td><Group gap={4}>{c.disciplines?.length ? c.disciplines.map((d) => <Badge key={d} variant="light" color="gray" tt="none">{disciplineLabel(d)}</Badge>) : 'Alle kontroller'}</Group></Table.Td>
                      <Table.Td>{c.valid_to ? fmtDate(c.valid_to) : '–'}</Table.Td>
                      <Table.Td><Badge variant="dot" color={color}>{label}</Badge></Table.Td>
                      <Table.Td><Group gap={4} wrap="nowrap" justify="flex-end">
                        <Button size="compact-xs" variant="subtle" onClick={() => setEdit({ p, c })}>Rediger</Button>
                        <Button size="compact-xs" variant="subtle" color="red" onClick={() => remove(p, c)}>Slett</Button>
                      </Group></Table.Td>
                    </Table.Tr>
                  );
                })}
                {list.length === 0 && <Table.Tr><Table.Td colSpan={7}><Text c="dimmed" ta="center" py="md">Ingen sertifikater ennå</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </CardTable>
        </Card>
      )}
      {isAdmin && ready && without.length > 0 && <Text size="sm" c="dimmed" mt="md">Uten sertifikat: {without.map(personName).join(', ')}</Text>}
      <FormModal opened={edit != null} onClose={() => setEdit(null)} title={edit?.c ? (isAdmin ? `Rediger sertifikat – ${personName(edit.p!)}` : 'Rediger sertifikat') : 'Nytt sertifikat'} fields={fields}
        initial={{ user: null, name: edit?.c?.name ?? '', number: edit?.c?.number ?? '', disciplines: edit?.c?.disciplines ?? [], valid_from: edit?.c?.valid_from ?? null, valid_to: edit?.c?.valid_to ?? null }}
        onSubmit={async ({ user, ...v }) => {
          if (v.valid_from && v.valid_to && String(v.valid_from) > String(v.valid_to)) throw new Error('«Gyldig til» må være etter «Gyldig fra»');
          const c = { ...blanksToNull(v), id: edit?.c?.id ?? crypto.randomUUID() } as Certificate;
          await change(edit?.p?.id ?? (isAdmin ? String(user) : userId), (l) => (l.some((x) => x.id === c.id) ? l.map((x) => (x.id === c.id ? c : x)) : [...l, c]));
        }} />
    </>
  );
}

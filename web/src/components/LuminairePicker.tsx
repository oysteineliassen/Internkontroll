import { ActionIcon, Badge, Button, Group, Modal, ScrollArea, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconArrowLeft, IconChevronRight, IconSearch } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { batteryLabel, loadUsage, luminaireLabel, showArtnr, sortByUsage } from '../lib/luminaires';
import type { Luminaire } from '../lib/types';

/**
 * Velg armatur fra armaturregisteret: først produsent, så armaturene fra den produsenten.
 * Begge listene sorteres etter bruk på denne enheten (nylig bruk teller mest), ellers alfabetisk.
 */
export function LuminairePicker({ opened, items, onClose, onPick, fullScreen }: {
  opened: boolean; items: Luminaire[]; onClose: () => void; onPick: (l: Luminaire) => void; fullScreen?: boolean;
}) {
  const [maker, setMaker] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  useEffect(() => { if (opened) { setMaker(null); setSearch(''); } }, [opened]);
  const usage = useMemo(() => (opened ? loadUsage() : {}), [opened]);
  const active = useMemo(() => items.filter((l) => l.active !== false && !l.deleted_at), [items]);

  const makers = useMemo(() => {
    const by = new Map<string, Luminaire[]>();
    for (const l of active) by.set(l.produsent, [...(by.get(l.produsent) ?? []), l]);
    return sortByUsage([...by.entries()], ([, list]) => list.map((l) => l.id), ([name]) => name, usage);
  }, [active, usage]);

  const s = search.trim().toLowerCase();
  const list = useMemo(() => {
    const pool = active.filter((l) => (!maker || l.produsent === maker)
      && (!s || [l.produsent, l.merke, l.modell, l.variant, showArtnr(l), l.beskrivelse].join(' ').toLowerCase().includes(s)));
    return sortByUsage(pool, (l) => [l.id], (l) => luminaireLabel(l), usage);
  }, [active, maker, s, usage]);

  const showList = !!maker || !!s;
  return (
    <Modal opened={opened} onClose={onClose} fullScreen={fullScreen} size="lg" padding="md" zIndex={400} /* foran fullskjermvisningen av raden */
      title={(
        <Group gap="xs" wrap="nowrap">
          {maker && <ActionIcon variant="subtle" onClick={() => { setMaker(null); setSearch(''); }} aria-label="Tilbake til produsenter"><IconArrowLeft size={18} /></ActionIcon>}
          <Text fw={600}>{maker ?? 'Velg armatur'}</Text>
        </Group>
      )}>
      <Stack gap="sm">
        <TextInput leftSection={<IconSearch size={16} />} placeholder={maker ? `Søk i ${maker}` : 'Søk modell, artikkelnr …'} value={search}
          onChange={(e) => setSearch(e.currentTarget.value)} data-autofocus={!fullScreen || undefined} />
        {active.length === 0 && (
          <Text size="sm" c="dimmed">Armaturregisteret er tomt. Det fylles på under Administrasjon → Armaturregister (og hentes til appen ved synk).</Text>
        )}
        <ScrollArea.Autosize mah={fullScreen ? 'calc(100dvh - 150px)' : 460} type="auto">
          <Stack gap={6}>
            {!showList && makers.map(([name, ls]) => (
              <UnstyledButton key={name} onClick={() => setMaker(name)} p="sm"
                style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 10 }}>
                <Group justify="space-between" wrap="nowrap">
                  <Text fw={600}>{name}</Text>
                  <Group gap={6} wrap="nowrap"><Text size="sm" c="dimmed">{ls.length}</Text><IconChevronRight size={16} /></Group>
                </Group>
              </UnstyledButton>
            ))}
            {showList && list.map((l) => (
              <UnstyledButton key={l.id} onClick={() => onPick(l)} p="sm"
                style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 10 }}>
                <Text fw={600} size="sm">{[l.modell, l.variant && !/^standard$/i.test(l.variant) ? l.variant : ''].filter(Boolean).join(' · ')}</Text>
                <Text size="xs" c="dimmed">
                  {[!maker ? l.produsent : '', showArtnr(l) ? `Art.nr ${showArtnr(l)}` : '', l.beskrivelse].filter(Boolean).join(' · ')}
                </Text>
                <Group gap={4} mt={4}>
                  {l.lystype.map((t) => <Badge key={t} size="xs" variant="light">{t}</Badge>)}
                  {batteryLabel(l) && <Badge size="xs" variant="light" color="gray">{batteryLabel(l)}</Badge>}
                </Group>
              </UnstyledButton>
            ))}
            {showList && list.length === 0 && <Text size="sm" c="dimmed">Ingen treff</Text>}
          </Stack>
        </ScrollArea.Autosize>
        {!fullScreen && <Group justify="flex-end"><Button variant="default" onClick={onClose}>Avbryt</Button></Group>}
      </Stack>
    </Modal>
  );
}

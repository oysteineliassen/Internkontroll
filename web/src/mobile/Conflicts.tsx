import { Box, Button, Group, Stack, Text, Textarea, UnstyledButton } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { choiceLabel, fmtDate, fmtDateTime, type GradeChoice, statusLabel } from '../lib/labels';
import type { Profile } from '../lib/types';
import { type ConflictField, type ConflictItem, editableFields, resolveConflict, setPendingReview, unreviewedConflicts, usePendingReview } from '../offline/conflicts';
import { useTable } from './data';
import { C, DarkHeader, Empty, RESULT_LABEL, Screen } from './ui';
import { useSyncAction } from './useSync';
import { notifyError, notifyOk } from './util';

type Choice = 'stored' | 'mine' | 'both';
const SEV: Record<string, string> = { '3': '3 – Haster', '2': '2 – Må utbedres', '1': '1 – Bør utbedres' };
const TABLE: Record<string, string> = {
  deviations: 'Avvik', inspection_results: 'Sjekkpunkt', inspections: 'Kontroll', work_orders: 'Ordre', inspection_measurements: 'Måling',
  customers: 'Kunde', buildings: 'Bygg', installations: 'Anlegg', schedule_tasks: 'Årshjul', inspection_forms: 'Vedlegg', deviation_actions: 'Utbedring',
};

function describe(c: ConflictItem) {
  const r = { ...c.mine, ...c.stored } as Record<string, unknown>;
  const t = TABLE[c.table] ?? c.table;
  if (c.table === 'deviations') return `${t} ${r.number != null ? `#${r.number} ` : ''}${r.title ?? ''}`;
  if (c.table === 'inspection_results') return `${t}: ${r.item_text ?? ''}`;
  if (c.table === 'inspections') return `${t} ${r.number ?? ''} ${r.title ?? ''}`;
  if (c.table === 'work_orders') return `${t} O-${r.number ?? ''} ${r.title ?? ''}`;
  if (c.table === 'inspection_measurements') return `${t}: ${[r.element, r.type].filter(Boolean).join(' · ')}`;
  if (c.table === 'inspection_forms') return `${t}: ${r.title ?? ''}`;
  return `${t}: ${r.name ?? r.title ?? ''}`;
}

/** Gjennomgang av konflikter: lagret og egen versjon side om side, valg per felt, redigerbar tekst. */
export function ConflictsPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const beforeSync = params.get('synk') === '1';
  const pending = usePendingReview();
  const profiles = useTable<Profile>('profiles') ?? [];
  const runSync = useSyncAction();
  const [after, setAfter] = useState<ConflictItem[] | null>(null);
  useEffect(() => { if (!beforeSync) void unreviewedConflicts().then(setAfter); }, [beforeSync]);
  const items = beforeSync ? pending : after ?? [];
  // Valg per sak og felt: før synk er «min» utgangspunktet (tekst: begge), etter synk «lagret»
  const [choice, setChoice] = useState<Record<string, Choice>>({});
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const keyOf = (c: ConflictItem, f: ConflictField) => `${c.table}:${c.rowId}:${f.key}`;
  const pick = (c: ConflictItem, f: ConflictField): Choice => {
    const locked = editableFields(c.table, c.mine);
    if (locked && !locked.has(f.key)) return 'stored';
    return choice[keyOf(c, f)] ?? (beforeSync ? (f.text && f.stored != null && f.mine != null ? 'both' : 'mine') : 'stored');
  };
  const valueFor = (c: ConflictItem, f: ConflictField) => {
    const k = keyOf(c, f);
    if (f.text && edited[k] !== undefined) return edited[k] || null;
    const ch = pick(c, f);
    if (ch === 'both') return [f.stored, f.mine].filter((x) => x != null && x !== '').join('\n');
    return ch === 'mine' ? f.mine : f.stored;
  };
  const name = (id: unknown) => { const p = profiles.find((x) => x.id === id); return p ? p.full_name || p.email : null; };
  const show = (f: ConflictField, v: unknown): string => {
    if (f.display) return f.display(v);
    if (v == null || v === '') return '(tomt)';
    if (f.key === 'grade_code') return choiceLabel(String(v) as GradeChoice);
    if (typeof v === 'boolean') return v ? 'Ja' : 'Nei';
    if (f.key === 'status') return statusLabel(String(v));
    if (f.key === 'severity') return SEV[String(v)] ?? 'Ikke gradert';
    if (f.key === 'result') return RESULT_LABEL[String(v)] ?? String(v);
    if (/_id$/.test(f.key)) return name(v) ?? 'Ukjent bruker';
    if (/date$/.test(f.key)) return fmtDate(String(v));
    if (typeof v === 'object') return 'Endret innhold';
    return String(v);
  };

  const confirm = async (skip = false) => {
    setBusy(true);
    try {
      if (!skip) for (const c of items) await resolveConflict(c, Object.fromEntries(c.fields.map((f) => [f.key, valueFor(c, f)])));
      if (beforeSync) { setPendingReview([]); nav(-1); await runSync({ skipReview: true }); }
      else { notifyOk('Gjennomgang lagret. Trykk synk for å sende.'); nav(-1); }
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  };
  const count = useMemo(() => items.reduce((n, c) => n + c.fields.length, 0), [items]);

  return (
    <Screen
      top={<DarkHeader title={beforeSync ? 'Før synk: se gjennom' : 'Endringer som ble overstyrt'} onBack={() => nav(-1)} />}
      bottom={items.length ? (
        <Group h={64} px={10} gap={8} wrap="nowrap" bg="white" style={{ borderTop: `1px solid ${C.line}`, paddingBottom: 'env(safe-area-inset-bottom)', boxSizing: 'content-box' }}>
          {beforeSync && <Button variant="default" size="md" style={{ flex: 1 }} disabled={busy} onClick={() => void confirm(true)}>Hopp over</Button>}
          <Button color="dark" size="md" style={{ flex: 1.4 }} loading={busy} onClick={() => void confirm()}>{beforeSync ? 'Bekreft og synk' : 'Bekreft'}</Button>
        </Group>
      ) : undefined}
    >
      {items.length === 0 ? <Empty>Ingen konflikter å gå gjennom.</Empty> : (
        <Stack gap="sm" p={12}>
          <Text size="sm">
            {beforeSync
              ? `${items.length === 1 ? 'Én sak' : `${items.length} saker`} du har endret, er også endret et annet sted siden du sist synket (på nettsiden, en annen telefon eller ved en oppdatering av systemet). ${count === 1 ? 'Ett punkt' : `${count} punkter`} må avklares. Velg hva som skal gjelde før noe sendes: «Lagret» er versjonen som ligger i systemet, «Din» er endringen på denne telefonen. «Begge» tar med begge tekstene, og du kan redigere resultatet.`
              : 'Disse endringene dine ble ikke lagret fordi noen andre endret det samme. Velg «Din» for å legge dem inn igjen.'}
          </Text>
          {items.map((c) => {
            const locked = editableFields(c.table, c.mine);
            return (
              <Box key={`${c.table}:${c.rowId}`} bg="white" p={12} style={{ borderRadius: 12, border: `1px solid ${C.line}` }}>
                <Text fw={700}>{describe(c)}</Text>
                <Text size="xs" c="dimmed">Lagret versjon endret {fmtDateTime(String(c.stored.updated_at ?? ''))}{name(c.stored.updated_by) ? ` av ${name(c.stored.updated_by)}` : ''}</Text>
                {c.fields.map((f) => {
                  const ch = pick(c, f);
                  const k = keyOf(c, f);
                  const frozen = !!locked && !locked.has(f.key);
                  const Side = ({ which, label }: { which: Choice; label: string }) => (
                    <UnstyledButton disabled={frozen} onClick={() => { setChoice((s) => ({ ...s, [k]: which })); setEdited((s) => { const n = { ...s }; delete n[k]; return n; }); }}
                      style={{ flex: 1, minWidth: 0, borderRadius: 10, padding: 10, border: `2px solid ${ch === which ? C.header : C.line}`, background: which === 'mine' ? '#E3F2FD' : '#F5F7FA' }}>
                      <Text size="xs" fw={700} c="dimmed">{label}{ch === which ? ' ✓' : ''}</Text>
                      <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{show(f, which === 'mine' ? f.mine : f.stored)}</Text>
                    </UnstyledButton>
                  );
                  return (
                    <Box key={f.key} mt="sm">
                      <Text size="sm" fw={600} mb={4}>{f.label}</Text>
                      <Group gap={8} align="stretch" wrap="nowrap">
                        <Side which="stored" label="Lagret" />
                        <Side which="mine" label="Din" />
                      </Group>
                      {frozen && <Text size="xs" c="dimmed" mt={4}>Avviket er låst etter synk – dette feltet kan bare endres på nettsiden.</Text>}
                      {f.text && !frozen && <>
                        <Group gap={6} mt={6}>
                          <UnstyledButton onClick={() => { setChoice((s) => ({ ...s, [k]: 'both' })); setEdited((s) => { const n = { ...s }; delete n[k]; return n; }); }}
                            px={10} py={4} style={{ borderRadius: 14, border: `1px solid ${ch === 'both' ? C.header : C.line}`, background: ch === 'both' ? C.header : 'white', color: ch === 'both' ? 'white' : undefined, fontSize: 13, fontWeight: 600 }}>
                            Begge
                          </UnstyledButton>
                          <Text size="xs" c="dimmed">Resultatet kan redigeres:</Text>
                        </Group>
                        <Textarea mt={4} autosize minRows={2} value={String(valueFor(c, f) ?? '')}
                          onChange={(e) => { const v = e.currentTarget.value; setEdited((s) => ({ ...s, [k]: v })); }} aria-label={`${f.label}: resultat`} />
                      </>}
                    </Box>
                  );
                })}
              </Box>
            );
          })}
        </Stack>
      )}
    </Screen>
  );
}

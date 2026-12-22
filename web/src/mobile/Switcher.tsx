import { Box, SegmentedControl } from '@mantine/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { disciplineLabel } from '../lib/labels';
import type { Inspection, Installation } from '../lib/types';
import { localDb as db } from '../offline/localdb';
import { currentUser, type Local } from '../offline/repo';
import { findBase, goBackSteps, historyIdx, setTrail } from './trail';

/*
 * Bryter mellom to kontroller som er i gang på samme bygg (f.eks. brannalarm og nødlys).
 * Appen husker siste side i hver kontroll (sjekkliste, punkt eller vedlegg), og bryteren
 * tar deg rett dit. Rulleposisjonen huskes av Screen (scrollKey).
 */
const KEY = (id: string) => `ik.m.sted.${id}`;
const getSpot = (id: string) => { try { return localStorage.getItem(KEY(id)); } catch { return null; } };
const setSpot = (id: string, path: string) => { try { localStorage.setItem(KEY(id), path); } catch { /* privat modus */ } };

/** Huskede steder brukes bare når siden faktisk hører til kontrollen (og ikke er slettet), ellers åpnes sjekklisten. */
async function validSpot(id: string): Promise<string | null> {
  const spot = getSpot(id);
  const m = spot && /^\/m\/(vedlegg|punkt)\/([^/?]+)/.exec(spot);
  if (!m) return spot?.startsWith(`/m/kontroll/${id}`) ? spot : null;
  const row = await db().t(m[1] === 'vedlegg' ? 'inspection_forms' : 'inspection_results').get(m[2]);
  return row && !row.deleted_at && row.inspection_id === id ? spot : null;
}

/** Under et bytte vises den gamle sjekklisten et øyeblikk. Den skal ikke huskes som siste sted. */
let movingTo: string | null = null;

export interface SwitchOption { id: string; label: string }

/** Den andre kontrollen i gang på samme bygg (maks én til), i fast rekkefølge. */
export async function switchPair(inspectionId: string): Promise<SwitchOption[]> {
  const t = (n: string) => db().t(n);
  const me = (await t('inspections').get(inspectionId)) as unknown as Local<Inspection> | undefined;
  if (!me || me.deleted_at || me.status !== 'utkast') return [];
  const inst = (await t('installations').get(me.installation_id)) as unknown as Installation | undefined;
  if (!inst) return [];
  const siblings = ((await t('installations').where('building_id').equals(inst.building_id).toArray()) as unknown as Installation[]);
  const byInst = new Map(siblings.map((s) => [s.id, s]));
  const all = (await t('inspections').toArray()) as unknown as Local<Inspection>[];
  const other = all
    .filter((i) => i.id !== me.id && !i.deleted_at && i.status === 'utkast' && byInst.has(i.installation_id)
      && [i.performed_by, i.responsible_id, i.observer_id].includes(currentUser()))
    .sort((a, b) => (b.started_at ?? b.created_at ?? '').localeCompare(a.started_at ?? a.created_at ?? ''))[0];
  if (!other) return [];
  const pair = [me, other].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id));
  const label = (i: Local<Inspection>) => {
    const ins = i.id === me.id ? inst : byInst.get(i.installation_id);
    return disciplineLabel(ins?.discipline ?? '') || ins?.name || i.title || 'Kontroll';
  };
  const labels = pair.map(label);
  // Samme fag på begge: bruk anleggsnavnet
  if (labels[0] === labels[1]) pair.forEach((i, k) => { labels[k] = byInst.get(i.installation_id)?.name || i.title || labels[k]; });
  return pair.map((i, k) => ({ id: i.id, label: labels[k] }));
}

/**
 * Bryterlinje under toppfeltet. Vises bare når to kontroller er i gang på samme bygg.
 * [ready] = raden på siden hører til adressen. Rett etter et bytte står forrige rad et øyeblikk, og da
 * må ikke den nye adressen huskes som siste sted i den forrige kontrollen.
 */
export function InspectionSwitch({ inspectionId, ready = true }: { inspectionId: string | null | undefined; ready?: boolean }) {
  const nav = useNavigate();
  const loc = useLocation();
  const here = loc.pathname + loc.search;
  useEffect(() => {
    if (!inspectionId || !ready || (movingTo && movingTo !== inspectionId)) return;
    movingTo = null;
    setSpot(inspectionId, here);
  }, [inspectionId, here, ready]);
  const pair = useLiveQuery(() => (inspectionId ? switchPair(inspectionId) : Promise.resolve([])), [inspectionId]) ?? [];
  if (!inspectionId || pair.length < 2) return null;
  const go = async (id: string) => {
    if (id === inspectionId || movingTo) return;
    movingTo = id;
    setTimeout(() => { if (movingTo === id) movingTo = null; }, 2000);
    const list = `/m/kontroll/${id}`;
    const spot = await validSpot(id).catch(() => null);
    // Byttet erstatter sidene til den forrige kontrollen, så «tilbake» alltid er like kort:
    // vedlegg/punkt → sjekklisten → oversikten, uansett hvor mange ganger man har byttet.
    const base = findBase([inspectionId, id]);
    if (base != null) await goBackSteps(historyIdx() - base);
    nav(list, { replace: true });
    setTrail(historyIdx(), list);
    if (spot && spot !== list) nav(spot);
  };
  return (
    <Box px={12} pb={8} pt={2}>
      <SegmentedControl fullWidth size="sm" radius="xl" className="ik-seg-dark" value={inspectionId} onChange={(id) => void go(id)}
        data={pair.map((p) => ({ value: p.id, label: p.label }))} aria-label="Bytt kontroll" />
    </Box>
  );
}

import { Button, FileButton, Group, Image, Paper, SegmentedControl, Stack, Text } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { updateRow } from '../lib/db';
import { geocode } from '../lib/lookup';
import { supabase } from '../lib/supabase';
import type { Building, Customer } from '../lib/types';
import { notifyError, notifyOk } from './Ui';

export interface MapPoint { lat: number; lng: number; label: string }

/** Kartverkets topografiske kart (åpne data, ingen nøkkel). Ingen adresser sendes til tredjepart. */
const TILES = 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png';

export function MapView({ points, w, h }: { points: MapPoint[]; w: number | string; h: number }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current || points.length === 0) return;
    const map = L.map(el.current, { attributionControl: true, scrollWheelZoom: false });
    L.tileLayer(TILES, { maxZoom: 18, attribution: '© Kartverket' }).addTo(map);
    for (const p of points) {
      L.circleMarker([p.lat, p.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#E53935', fillOpacity: 1 })
        .bindTooltip(p.label, { direction: 'top', offset: [0, -6] }).addTo(map);
    }
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 14);
    else map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [24, 24], maxZoom: 15 });
    return () => { map.remove(); };
  }, [JSON.stringify(points)]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={el} style={{ width: w, height: h, borderRadius: 8, overflow: 'hidden' }} onClick={(e) => e.stopPropagation()} />;
}

/** Koordinater for byggene; mangler de (eldre bygg), slås adressen opp hos Kartverket og lagres. */
export function useBuildingPoints(buildings: Pick<Building, 'id' | 'name' | 'address' | 'postal_code' | 'city' | 'lat' | 'lng'>[] | undefined) {
  const qc = useQueryClient();
  const key = (buildings ?? []).map((b) => `${b.id}:${b.lat ?? ''}`).join(',');
  return useQuery({
    queryKey: ['points', key],
    enabled: (buildings ?? []).some((b) => b.address),
    staleTime: Infinity,
    queryFn: async () => {
      const out: MapPoint[] = [];
      let saved = false;
      for (const b of buildings ?? []) {
        if (b.lat != null && b.lng != null) { out.push({ lat: b.lat, lng: b.lng, label: b.name }); continue; }
        if (!b.address) continue;
        const g = await geocode(b.address, b.postal_code, b.city).catch(() => null);
        if (!g) continue;
        out.push({ ...g, label: b.name });
        await updateRow('buildings', b.id, { lat: g.lat, lng: g.lng }).then(() => { saved = true; }).catch(() => undefined);
      }
      if (saved) void qc.invalidateQueries({ queryKey: ['building'] });
      return out;
    },
  });
}

/**
 * Bilde/logo eller kart. Viser alltid bildet/logoen først (state nullstilles når siden åpnes på nytt).
 * Kartvalget vises bare når minst ett bygg har adresse.
 */
export function MediaOrMap({ media, points, mediaLabel, w = 260, h = 150, dark }: {
  media: ReactNode; points: MapPoint[] | undefined; mediaLabel: string; w?: number; h?: number; dark?: boolean;
}) {
  const [mode, setMode] = useState<'media' | 'map'>('media');
  const canMap = (points?.length ?? 0) > 0;
  return (
    <Stack gap={6} w={w} maw="100%" style={{ position: 'relative' }} onClick={(e) => { if ((e.target as HTMLElement).closest('.mantine-SegmentedControl-root')) e.stopPropagation(); }}>
      {mode === 'map' && canMap ? <MapView points={points!} w={w} h={h} /> : media}
      {canMap && (
        <SegmentedControl size="xs" value={mode} onChange={(v) => setMode(v as 'media' | 'map')}
          data={[{ value: 'media', label: mediaLabel }, { value: 'map', label: 'Kart' }]}
          className={dark ? 'ik-seg-dark' : undefined} />
      )}
    </Stack>
  );
}

export function useLogoUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['logo', path], enabled: !!path, staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('attachments').createSignedUrl(path!, 3600);
      if (error) throw new Error(error.message);
      return data.signedUrl;
    },
  });
}

const initials = (name: string) => name.split(/\s+/).filter((w) => /^[\p{L}\d]/u.test(w) && !/^(AS|ASA|SA|BRL)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

/**
 * Kantfargen i et bilde (snitt av hjørnene). Brukes som bakgrunn rundt logoen, slik at en logo
 * med egen bakgrunnsfarge ser ut til å fylle hele feltet uten å bli beskåret.
 * Gir null for gjennomsiktige/ujevne hjørner eller hvis bildet ikke kan leses (CORS).
 */
export function edgeColor(img: HTMLImageElement): string | null {
  try {
    const c = document.createElement('canvas'); const n = 24;
    c.width = n; c.height = n;
    const ctx = c.getContext('2d', { willReadFrequently: true }); if (!ctx) return null;
    ctx.drawImage(img, 0, 0, n, n);
    const px = [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data);
    if (px.some((p) => p[3] < 250)) return null;
    const avg = [0, 1, 2].map((i) => Math.round(px.reduce((s, p) => s + p[i], 0) / 4));
    if (px.some((p) => [0, 1, 2].some((i) => Math.abs(p[i] - avg[i]) > 24))) return null;
    return `rgb(${avg.join(',')})`;
  } catch { return null; }
}

/** Kundelogo, eller initialer når logo mangler. */
export function CustomerLogo({ customer, w = 260, h = 150 }: { customer: Customer; w?: number; h?: number }) {
  const url = useLogoUrl(customer.logo_path);
  const [bg, setBg] = useState<string | null>(null);
  useEffect(() => setBg(null), [url.data]);
  return (
    <Paper w={w} h={h} radius="md" style={{ background: bg ?? '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', transition: 'background .2s' }}>
      {url.data
        ? <Image src={url.data} crossOrigin="anonymous" alt={`Logo ${customer.name}`} fit="contain"
            w={bg ? w : w - 32} h={bg ? h : h - 32} onLoad={(e) => setBg(edgeColor(e.currentTarget))} />
        : <Text fw={700} fz={42} c="gray.5">{initials(customer.name) || '?'}</Text>}
    </Paper>
  );
}

/** Hent logo fra kundens hjemmeside (Edge Function «fetch-logo» henter og lagrer den hos oss). */
export async function fetchLogo(customerId: string) {
  const { data, error } = await supabase.functions.invoke('fetch-logo', { body: { customer_id: customerId } });
  if (error) {
    let msg = error.message;
    try { const ctx = await (error as { context?: Response }).context?.json(); if (ctx?.error) msg = ctx.error; } catch { /* ignorer */ }
    if (/Failed to send|not found|404/i.test(msg)) msg = 'Edge Function «fetch-logo» er ikke installert ennå (se README).';
    throw new Error(msg);
  }
  return data as { logo_path: string };
}

/** Knapper for logo: last opp eller hent fra hjemmeside. */
export function LogoActions({ customer }: { customer: Customer }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const done = async () => { await qc.invalidateQueries({ queryKey: ['customer'] }); await qc.invalidateQueries({ queryKey: ['customers'] }); await qc.invalidateQueries({ queryKey: ['logo'] }); };
  async function upload(file: File | null) {
    if (!file) return;
    setBusy(true);
    try {
      // Logoen lastes opp uendret (bevarer gjennomsiktighet i PNG/SVG)
      if (file.size > 2 * 1024 * 1024) throw new Error('Logoen er for stor (maks 2 MB)');
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${customer.org_id}/logos/${customer.id}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('attachments').upload(path, file, { upsert: true, contentType: file.type || 'image/png' });
      if (error) throw new Error(error.message);
      await updateRow('customers', customer.id, { logo_path: path });
      await done();
      notifyOk('Logoen er lagret');
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  async function fromWeb() {
    setBusy(true);
    try { await fetchLogo(customer.id); await done(); notifyOk('Logo hentet fra hjemmesiden'); }
    catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  return (
    <Group gap="xs">
      <FileButton accept="image/*" onChange={upload}>{(p) => <Button {...p} size="compact-xs" variant="default" loading={busy}>Last opp logo</Button>}</FileButton>
      {customer.website && <Button size="compact-xs" variant="subtle" loading={busy} onClick={fromWeb}>Hent fra hjemmeside</Button>}
    </Group>
  );
}

import { Button, Group, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { C } from './ui';

/**
 * Ny versjon av appen: service workeren melder fra (se main.tsx/registerSW),
 * og brukeren trykker «Oppdater». Lokale data påvirkes ikke.
 */
let updateFn: ((reload?: boolean) => Promise<void>) | null = null;
const listeners = new Set<() => void>();
export function announceUpdate(fn: (reload?: boolean) => Promise<void>) {
  updateFn = fn;
  listeners.forEach((l) => l());
}

export function UpdateBanner() {
  const [available, setAvailable] = useState(updateFn != null);
  useEffect(() => {
    const l = () => setAvailable(true);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  if (!available) return null;
  return (
    <Group justify="space-between" px="md" py={8} style={{ background: C.obs, color: 'white', position: 'fixed', left: 0, right: 0, bottom: 'calc(72px + env(safe-area-inset-bottom))', zIndex: 300 }}>
      <Text size="sm" fw={600}>Ny versjon av appen er klar</Text>
      <Button size="xs" color="dark" onClick={() => updateFn?.(true)}>Oppdater</Button>
    </Group>
  );
}

/** Samme melding på nettsiden (PC): nederst i midten. */
export function DesktopUpdateBanner() {
  const [available, setAvailable] = useState(updateFn != null);
  useEffect(() => {
    const l = () => setAvailable(true);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  if (!available) return null;
  return (
    <Group gap="md" px="md" py={8} style={{ background: C.header, color: 'white', position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 20, zIndex: 300, borderRadius: 10, boxShadow: '0 6px 20px rgba(0,0,0,.25)' }}>
      <Text size="sm" fw={600}>Ny versjon av nettsiden er klar</Text>
      <Button size="xs" color="red" onClick={() => updateFn?.(true)}>Oppdater</Button>
    </Group>
  );
}

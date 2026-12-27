import { Button, Group } from '@mantine/core';
import { useState, type ReactNode } from 'react';

/** Viser de første radene i en lang liste, med «Vis flere» under. Tusenvis av rader på én gang gjør siden treg. */
export function useShowMore<T>(rows: T[], page = 100): { shown: T[]; more: ReactNode } {
  const [count, setCount] = useState(page);
  return {
    shown: rows.length > count ? rows.slice(0, count) : rows,
    more: rows.length > count
      ? <Group justify="center" my="md"><Button variant="default" onClick={() => setCount((n) => n + page)}>Vis flere ({rows.length - count} til)</Button></Group>
      : null,
  };
}

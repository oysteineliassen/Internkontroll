import { Textarea } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { joinDevText, splitDevText } from '../lib/devText';

/** Ett felt for avviket: første linje = tittel, resten = beskrivelse. */
export function DeviationTextField({ title, description, onChange, disabled, size }: {
  title: string | null | undefined; description: string | null | undefined;
  onChange: (v: { title: string; description: string | null }) => void; disabled?: boolean; size?: string;
}) {
  const [text, setText] = useState(() => joinDevText(title, description));
  const last = useRef(text);
  // Ny verdi utenfra (annet avvik, lagret på nytt): oppdater feltet
  useEffect(() => {
    const joined = joinDevText(title, description);
    if (joined.trim() !== last.current.trim()) { setText(joined); last.current = joined; }
  }, [title, description]);
  return (
    <Textarea label="Avvik" required autosize minRows={4} disabled={disabled} size={size}
      description="Første linje er overskriften i lister og rapport"
      value={text} onChange={(e) => { const t = e.currentTarget.value; setText(t); last.current = t; onChange(splitDevText(t)); }} />
  );
}

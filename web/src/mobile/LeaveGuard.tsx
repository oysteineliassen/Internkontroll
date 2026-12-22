import { Button, Modal, Stack, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { setBackGuard } from '../lib/backGuard';
import { historyIdx } from './trail';

/**
 * Varsel før man går tilbake med ulagrede verdier. Gjelder både pilen/«Avbryt» i appen og telefonens
 * egen tilbakeknapp: den fanges opp før siden byttes, og historikken settes tilbake dit den var.
 */
export function useLeaveGuard(dirty: boolean) {
  const nav = useNavigate();
  const [asking, setAsking] = useState(false);
  const state = useRef(dirty);
  state.current = dirty;
  const open = useRef(false); // true = brukeren har valgt, slipp gjennom

  useEffect(() => {
    if (!dirty) return;
    open.current = false;
    const here = historyIdx();
    let restoring = false;
    return setBackGuard((e) => {
      const to = (e.state as { idx?: number } | null)?.idx ?? here - 1;
      if (restoring && to === here) { restoring = false; return true; }
      if (open.current || !state.current || to >= here) return false;
      restoring = true;
      window.history.go(here - to);
      setAsking(true);
      return true;
    });
  }, [dirty]);

  return {
    asking,
    /** Pilen og «Avbryt»: spør når noe er ulagret. */
    back: () => { if (state.current) setAsking(true); else nav(-1); },
    /** Etter lagring, sletting eller «Forkast»: gå tilbake uten å spørre. */
    leave: () => { open.current = true; setAsking(false); nav(-1); },
    stay: () => setAsking(false),
  };
}

export function LeaveDialog({ guard, text, onSave }: { guard: ReturnType<typeof useLeaveGuard>; text: string; onSave: () => void }) {
  return (
    <Modal opened={guard.asking} onClose={guard.stay} title="Vil du lagre før du går tilbake?" centered zIndex={400}>
      <Stack gap="xs">
        <Text size="sm" mb={4}>{text}</Text>
        <Button color="dark" size="md" onClick={() => { guard.stay(); onSave(); }}>Lagre</Button>
        <Button variant="light" color="red" size="md" onClick={guard.leave}>Forkast endringene</Button>
        <Button variant="subtle" color="gray" size="md" onClick={guard.stay}>Fortsett å fylle ut</Button>
      </Stack>
    </Modal>
  );
}

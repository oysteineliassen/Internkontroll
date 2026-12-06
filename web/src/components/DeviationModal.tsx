import { CloseButton, Modal } from '@mantine/core';
import { useEffect } from 'react';
import { DeviationDetail } from '../pages/DeviationDetail';

/**
 * Avviket i stor popup over lista – nesten kant til kant, lista skimtes bak.
 * Lukkes med krysset, Esc, Backspace (når man ikke skriver i et felt) eller nettleserens tilbakeknapp.
 */
export function DeviationModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace') return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      // Ikke lukk når en annen dialog (f.eks. «Lukk avvik») ligger over
      if (document.querySelectorAll('.mantine-Modal-content').length > 1) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, onClose]);
  return (
    <Modal opened={!!id} onClose={onClose} withCloseButton={false} size="calc(100vw - 48px)" padding="lg" radius="md"
      overlayProps={{ backgroundOpacity: 0.45, blur: 1 }} yOffset={24} xOffset={24}
      styles={{ content: { minHeight: 'calc(100vh - 48px)' }, body: { position: 'relative' } }}>
      <CloseButton data-autofocus size="xl" aria-label="Lukk" onClick={onClose} pos="absolute" top={8} right={8} style={{ zIndex: 5 }} />
      {id && <DeviationDetail id={id} onClose={onClose} />}
    </Modal>
  );
}

/**
 * Avviket skrives i ett felt «Avvik». Første linje lagres som tittel (vises i lister, ordre og rapport),
 * resten som beskrivelse.
 */
export const joinDevText = (title: string | null | undefined, description: string | null | undefined) =>
  (title ?? '') + (description != null && description !== '' ? `\n${description}` : '');

export function splitDevText(text: string): { title: string; description: string | null } {
  const i = text.indexOf('\n');
  if (i < 0) return { title: text, description: null };
  return { title: text.slice(0, i), description: text.slice(i + 1) };
}

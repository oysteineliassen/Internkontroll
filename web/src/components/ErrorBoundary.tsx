import { Alert, Button, Code, Group, Text } from '@mantine/core';
import { Component, type ReactNode } from 'react';

/** Feil i en side viser en melding i stedet for en helt hvit side. Nullstilles når man går til en annen side (key). */
export class PageErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <Alert color="red" title="Noe gikk galt på denne siden" mt="md">
        <Text size="sm" mb="xs">Prøv å laste siden på nytt. Hvis feilen kommer igjen, send gjerne et skjermbilde av denne meldingen.</Text>
        <Code block mb="sm">{error.message}</Code>
        <Group gap="xs">
          <Button size="xs" onClick={() => window.location.reload()}>Last inn på nytt</Button>
          <Button size="xs" variant="default" onClick={() => { window.location.hash = '#/'; }}>Til oversikten</Button>
        </Group>
      </Alert>
    );
  }
}

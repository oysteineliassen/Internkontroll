import { describe, expect, it } from 'vitest';
import { deviationDetails, type DetailSource } from '../deviationDetails';

const dev = (o: Partial<DetailSource>): DetailSource => ({ title: 'Signaldioden viser batterifeil', description: null, location: null, ...o });
const formRow = { formTitle: 'Nødlysliste', values: [['Nr', '150A'], ['Etg', '1'], ['Plassering', 'Gang'], ['Armatur', 'LED-X'], ['Kommentar', '4,8V / 1,2Ah NiMh']] as [string, string][] };

describe('opplysninger på et avvik (rapporten og infovinduet)', () => {
  it('avvik fra nødlyslisten: hver opplysning vises én gang', () => {
    const r = deviationDetails(dev({ location: 'Etg 1 · Gang', formRow, description: 'Nødlysliste nr 150A – Etg 1 · Gang\nArmatur: LED-X\nKommentar: 4,8V / 1,2Ah NiMh' }));
    expect(r).toEqual({ rows: [['Nr. i nødlysliste', '150A'], ['Armatur', 'LED-X'], ['Kommentar', '4,8V / 1,2Ah NiMh']], text: null });
  });
  it('ingenting forsvinner når raden, plasseringen eller teksten er endret etterpå', () => {
    const r = deviationDetails(dev({ location: 'Etg 12 · Trapp', formRow, description: 'Nødlysliste nr 150A – Etg 1 · Gang\nArmatur: LED-Y\nHenger løst.\nNødlysliste mangler ved sentralen.' }));
    expect(r.rows).toEqual([['Nr. i nødlysliste', '150A'], ['Etg', '1'], ['Plassering', 'Gang'], ['Armatur', 'LED-X'], ['Kommentar', '4,8V / 1,2Ah NiMh'], ['Armatur', 'LED-Y']]);
    expect(r.text).toBe('Henger løst.\nNødlysliste mangler ved sentralen.');
  });
  it('infovinduet har ikke raden, og leser nummeret fra første linje', () => {
    const d = { location: '1.etg · Marihøna', description: 'Nødlysliste nr 150A – 1.etg · Marihøna\nArmatur: LED-X' };
    expect(deviationDetails(dev({ ...d, form_id: 'f' }))).toEqual({ rows: [['Nr. i nødlysliste', '150A'], ['Armatur', 'LED-X']], text: null });
    // Plasseringen er endret, eller avviket kommer ikke fra en liste: linjen står som den er
    expect(deviationDetails(dev({ ...d, form_id: 'f', location: '2.etg' })).text).toContain('Nødlysliste nr 150A');
    expect(deviationDetails(dev({ location: null, description: 'Detektor nr 12' })).text).toBe('Detektor nr 12');
  });
  it('importert avvik uten vedleggsrad: linjene med etikett blir kolonner, resten er tekst', () => {
    const r = deviationDetails(dev({ location: 'Utvendig', description: 'Signaldiode signaliserer feil.\nNr: 152\nPlassering: Utvendig\nM/L: L\nFabr./Type: LED-E\n230V/24V: 230V' }));
    expect(r.rows.map(([k]) => k)).toContain('Nr');
    expect(r.rows).not.toContainEqual(['Plassering', 'Utvendig']);
    expect(r.text).toContain('Signaldiode signaliserer feil.');
  });
  it('vanlig tekst med kolon står som den er skrevet', () => {
    const t = 'Merk: sirenen er demontert.\nBør kontrolleres på nytt.\nKontakt: vaktmester';
    expect(deviationDetails(dev({ description: t }))).toEqual({ rows: [], text: t });
    expect(deviationDetails(dev({ description: 'Målt: 58 dB' })).text).toBe('Målt: 58 dB');
  });
  it('sjekkpunktteksten og tittelen gjentas ikke, og tomme linjer mellom avsnitt beholdes', () => {
    expect(deviationDetails(dev({ fromCheckpoint: 'Er dioden OK?', description: 'Er dioden OK?\nBlinker gult.\n\nSkiftes.' })).text).toBe('Blinker gult.\n\nSkiftes.');
    // Med kommentar legger appen sjekkpunktet etter kommentaren
    expect(deviationDetails(dev({ fromCheckpoint: 'Er dioden OK?', description: 'Blinker gult.\nEr dioden OK?\nHenvisning: NS 3960' })).text).toBe('Blinker gult.\nHenvisning: NS 3960');
    expect(deviationDetails(dev({ description: 'Signaldioden viser  batterifeil' }))).toEqual({ rows: [], text: null });
  });
});

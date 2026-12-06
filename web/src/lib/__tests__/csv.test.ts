import { describe, expect, it } from 'vitest';
import { csvCell } from '../csv';

describe('csvCell', () => {
  it('nøytraliserer formler', () => {
    expect(csvCell('=HYPERLINK("http://x","klikk")')).toBe(`"'=HYPERLINK(""http://x"",""klikk"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2+3')).toBe("'-2+3");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tx')).toBe("'\tx");
  });
  it('lar vanlig tekst være', () => {
    expect(csvCell('Røykdetektor mangler')).toBe('Røykdetektor mangler');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('12 500')).toBe('12 500');
  });
});

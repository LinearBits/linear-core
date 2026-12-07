import { describe, expect, it } from 'vitest';
import { csvCell, quotedCsvCell } from './csv';

describe('csv helpers', () => {
  it('keeps plain integers, decimals, and scientific numbers numeric', () => {
    expect(csvCell(0)).toBe('0');
    expect(csvCell('-5')).toBe('-5');
    expect(csvCell(-25.5)).toBe('-25.5');
    expect(csvCell('1e-5')).toBe('1e-5');
    expect(quotedCsvCell('-5')).toBe('"-5"');
  });

  it('neutralizes formula prefixes including tabs, CRs, and leading whitespace', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell(' =CMD()')).toBe("' =CMD()");
    expect(csvCell('  -1+1')).toBe("'  -1+1");
    expect(csvCell('\t=CMD()')).toBe("'\t=CMD()");
    expect(quotedCsvCell('\t=CMD()')).toBe('"\'\t=CMD()"');
    expect(csvCell('\r+SUM(A1)')).toBe('"\'\r+SUM(A1)"');
    expect(quotedCsvCell('@IMPORT')).toBe('"\'@IMPORT"');
  });

  it('handles quotes, commas, newlines, nullish values, and objects', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell({ a: 1 })).toBe('"{""a"":1}"');
  });
});

import { describe, expect, it } from 'vitest';
import {
  formatDateWithWareki,
  formatYearWithWareki,
  parseWarekiYear,
  toWarekiCode,
} from './wareki.js';

describe('wareki', () => {
  it('converts western year to wareki code with era boundaries', () => {
    expect(toWarekiCode(2026)).toBe('R8');
    expect(toWarekiCode(2019, 5, 1)).toBe('R1');
    expect(toWarekiCode(2019, 4, 30)).toBe('H31');
    expect(toWarekiCode(1989, 1, 8)).toBe('H1');
    expect(toWarekiCode(1989, 1, 7)).toBe('S64');
    expect(toWarekiCode(1988)).toBe('S63');
    expect(toWarekiCode(1900)).toBeNull();
  });

  it('formats year and date strings with wareki', () => {
    expect(formatYearWithWareki(2026)).toBe('2026 (R8)');
    expect(formatDateWithWareki('2026-11-28')).toBe('2026/11/28 (R8)');
    expect(formatDateWithWareki('2023-04')).toBe('2023/04 (R5)');
    expect(formatDateWithWareki('2019-04-30')).toBe('2019/04/30 (H31)');
    expect(formatDateWithWareki(null)).toBe('—');
  });

  it('parses wareki strings back to western year', () => {
    expect(parseWarekiYear('R8')).toBe(2026);
    expect(parseWarekiYear('令和元年')).toBe(2019);
    expect(parseWarekiYear('H30')).toBe(2018);
    expect(parseWarekiYear('昭和63年')).toBe(1988);
    expect(parseWarekiYear('invalid')).toBeNull();
  });
});

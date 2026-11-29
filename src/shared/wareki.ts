interface EraDef {
  code: 'R' | 'H' | 'S' | 'T';
  name: string;
  startYear: number;
  startMonth: number;
  startDay: number;
}

const ERAS: EraDef[] = [
  { code: 'R', name: '令和', startYear: 2019, startMonth: 5, startDay: 1 },
  { code: 'H', name: '平成', startYear: 1989, startMonth: 1, startDay: 8 },
  { code: 'S', name: '昭和', startYear: 1926, startMonth: 12, startDay: 25 },
  { code: 'T', name: '大正', startYear: 1912, startMonth: 7, startDay: 30 },
];

function findEra(year: number, month = 6, day = 15): EraDef | null {
  for (const era of ERAS) {
    if (
      year > era.startYear ||
      (year === era.startYear &&
        (month > era.startMonth || (month === era.startMonth && day >= era.startDay)))
    ) {
      return era;
    }
  }
  return null;
}

/**
 * 西暦年（および任意の月・日）から和暦の短縮表記（例: "R8", "H30"）を返す。
 */
export function toWarekiCode(year: number, month = 6, day = 15): string | null {
  if (!Number.isInteger(year) || year < 1912) return null;
  const era = findEra(year, month, day);
  if (!era) return null;
  const eraYear = year - era.startYear + 1;
  return `${era.code}${eraYear}`;
}

/**
 * 西暦年を "2026 (R8)" 形式でフォーマットする。
 */
export function formatYearWithWareki(year: number, month = 6, day = 15): string {
  const code = toWarekiCode(year, month, day);
  return code ? `${year} (${code})` : String(year);
}

/**
 * "YYYY-MM-DD" または "YYYY-MM" 形式の日付文字列を和暦補助付き（例: "2026/11/28 (R8)"）で返す。
 */
export function formatDateWithWareki(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const trimmed = dateStr.trim();

  const fullMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (fullMatch) {
    const year = Number(fullMatch[1]);
    const month = Number(fullMatch[2]);
    const day = Number(fullMatch[3]);
    const code = toWarekiCode(year, month, day);
    const padM = String(month).padStart(2, '0');
    const padD = String(day).padStart(2, '0');
    return code ? `${year}/${padM}/${padD} (${code})` : `${year}/${padM}/${padD}`;
  }

  const ymMatch = /^(\d{4})-(\d{1,2})$/.exec(trimmed);
  if (ymMatch) {
    const year = Number(ymMatch[1]);
    const month = Number(ymMatch[2]);
    const code = toWarekiCode(year, month, 15);
    const padM = String(month).padStart(2, '0');
    return code ? `${year}/${padM} (${code})` : `${year}/${padM}`;
  }

  return trimmed;
}

/**
 * 和暦文字列（例: "R8", "令和8年", "H30", "昭和63"）を西暦年に変換する。
 */
export function parseWarekiYear(input: string): number | null {
  const normalized = input.trim().replace(/\s+/g, '');
  const match = /^(R|H|S|T|令和|平成|昭和|大正)(元|\d+)年?$/i.exec(normalized);
  if (!match) return null;

  const prefix = match[1]?.toUpperCase();
  const eraYearRaw = match[2];
  if (!prefix || !eraYearRaw) return null;

  const eraYear = eraYearRaw === '元' ? 1 : Number(eraYearRaw);
  if (!Number.isInteger(eraYear) || eraYear < 1) return null;

  const era = ERAS.find((e) => e.code === prefix || e.name === prefix);
  if (!era) return null;

  return era.startYear + eraYear - 1;
}

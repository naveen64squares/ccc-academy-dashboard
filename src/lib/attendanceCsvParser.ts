import type { AttendanceLog, CurrencyCode, Student } from '../types/database';

export type DateOrderMode = 'MDY' | 'DMY';

export interface ParsedAttendanceCsvRow {
  rowIndex: number;
  rawTimestamp: string;
  rawStudentName: string;
  cleanedStudentName: string;
  rawDate: string;
  parsedDate: string | null; // YYYY-MM-DD
  rawTime: string;
  parsedTime: string | null; // HH:MM
  rawDuration: string;
  durationMinutes: number | null;
  topic: string;
  matchedStudentId: string | null;
  matchConfidence: 'exact' | 'fuzzy' | 'none';
}

export interface CsvParseOutput {
  rows: ParsedAttendanceCsvRow[];
  detectedDateOrder: DateOrderMode;
  missingColumns: string[];
}

/**
 * Minimal RFC-4180 compliant CSV parser supporting quoted fields,
 * embedded commas, newlines inside quotes, and escaped double quotes ("").
 */
export function parseRfc4180Csv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, ''); // strip UTF-8 BOM if present
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export function cleanStudentDisplayName(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, ' ') // strip (USA), (Bangalore), (Online), etc.
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[-–—]\s*(group\s+session|group|batch|private|1[- ]?on[- ]?1|online|offline|trial|demo).*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeNameKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferStudentRegionFromRawName(raw: string): {
  country: string;
  timezone: string;
  currency: CurrencyCode;
} {
  const tagMatches = Array.from(raw.matchAll(/\(([^)]+)\)/g)).map((m) =>
    m[1].trim().toLowerCase(),
  );
  const combined = tagMatches.join(' ');

  if (/\b(usa|u\.s\.a\.?|u\.s\.?|united states|america)\b/.test(combined)) {
    return { country: 'USA', timezone: 'America/New_York', currency: 'USD' };
  }
  if (/\b(uk|u\.k\.?|united kingdom|england|london)\b/.test(combined)) {
    return { country: 'UK', timezone: 'Europe/London', currency: 'GBP' };
  }
  if (/\b(singapore|sg)\b/.test(combined)) {
    return { country: 'Singapore', timezone: 'Asia/Singapore', currency: 'SGD' };
  }
  if (/\b(uae|dubai|abu dhabi|sharjah)\b/.test(combined)) {
    return { country: 'UAE', timezone: 'Asia/Dubai', currency: 'AED' };
  }
  if (/\b(canada|toronto|vancouver)\b/.test(combined)) {
    return { country: 'Canada', timezone: 'America/Toronto', currency: 'USD' };
  }
  if (/\b(australia|sydney|melbourne)\b/.test(combined)) {
    return { country: 'Australia', timezone: 'Australia/Sydney', currency: 'USD' };
  }
  if (/\b(germany|berlin|munich|europe|france|paris)\b/.test(combined)) {
    return { country: 'Europe', timezone: 'Europe/Berlin', currency: 'EUR' };
  }

  return { country: 'India', timezone: 'Asia/Kolkata', currency: 'INR' };
}

function normalizeForMatch(value: string): string {
  return normalizeNameKey(value);
}

export function matchStudentFuzzy(
  rawName: string,
  students: Student[],
): { studentId: string | null; confidence: 'exact' | 'fuzzy' | 'none'; cleanedName: string } {
  const cleanedName = cleanStudentDisplayName(rawName);
  const normRaw = normalizeForMatch(rawName);
  const normClean = normalizeForMatch(cleanedName);

  if (!normClean && !normRaw) {
    return { studentId: null, confidence: 'none', cleanedName };
  }

  // 1. Exact match (cleaned or raw)
  for (const s of students) {
    const normStudent = normalizeForMatch(s.full_name);
    if (normStudent && (normStudent === normClean || normStudent === normRaw)) {
      return { studentId: s.id, confidence: 'exact', cleanedName };
    }
  }

  // 2. Prefix / substring / token similarity match
  const cleanTokens = normClean.split(' ').filter((t) => t.length >= 2);
  let bestId: string | null = null;
  let bestScore = 0;

  for (const s of students) {
    const normStudent = normalizeForMatch(s.full_name);
    if (!normStudent) continue;

    let score = 0;

    if (
      normClean.length >= 3 &&
      (normStudent.startsWith(normClean) || normClean.startsWith(normStudent))
    ) {
      score = Math.max(score, 0.88);
    } else if (
      normClean.length >= 4 &&
      (normStudent.includes(normClean) || normClean.includes(normStudent))
    ) {
      score = Math.max(score, 0.78);
    }

    const stuTokens = normStudent.split(' ').filter((t) => t.length >= 2);
    if (cleanTokens.length > 0 && stuTokens.length > 0) {
      let overlap = 0;
      for (const ct of cleanTokens) {
        if (stuTokens.some((st) => st === ct || (ct.length >= 4 && (st.startsWith(ct) || ct.startsWith(st))))) {
          overlap++;
        }
      }
      const tokenScore = overlap / Math.max(cleanTokens.length, stuTokens.length);
      // Boost when first name matches cleanly
      const firstMatch =
        cleanTokens[0] && stuTokens[0] && cleanTokens[0] === stuTokens[0] ? 0.2 : 0;
      score = Math.max(score, Math.min(0.95, tokenScore + firstMatch));
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = s.id;
    }
  }

  if (bestId && bestScore >= 0.55) {
    return { studentId: bestId, confidence: 'fuzzy', cleanedName };
  }

  return { studentId: null, confidence: 'none', cleanedName };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function detectDateOrder(rawDates: string[]): DateOrderMode {
  let dmyEvidence = 0;
  let mdyEvidence = 0;

  for (const raw of rawDates) {
    const m = raw.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dmyEvidence++;
    else if (b > 12 && a <= 12) mdyEvidence++;
  }

  if (dmyEvidence > mdyEvidence) return 'DMY';
  if (mdyEvidence > dmyEvidence) return 'MDY';
  return 'MDY'; // Google Forms default (MM-DD-YY / MM/DD/YYYY)
}

export function parseClassDate(raw: string, order: DateOrderMode): string | null {
  const s = raw.trim();
  if (!s) return null;

  // ISO format YYYY-MM-DD
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    return isValidYmd(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  // Numeric M-D-Y or D-M-Y (handles 2-digit YY and 4-digit YYYY)
  const parts = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (parts) {
    const first = Number(parts[1]);
    const second = Number(parts[2]);
    let year = Number(parts[3]);
    if (year < 100) year += 2000;

    let month: number;
    let day: number;
    if (order === 'MDY') {
      month = first;
      day = second;
      if (!isValidYmd(year, month, day) && isValidYmd(year, second, first)) {
        month = second;
        day = first;
      }
    } else {
      day = first;
      month = second;
      if (!isValidYmd(year, month, day) && isValidYmd(year, first, second)) {
        month = first;
        day = second;
      }
    }

    return isValidYmd(year, month, day) ? `${year}-${pad2(month)}-${pad2(day)}` : null;
  }

  // Natural language fallback (e.g., "Dec 20, 2026")
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = parsed.getMonth() + 1;
    const d = parsed.getDate();
    if (isValidYmd(y, m, d)) return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  return null;
}

export function parseClassTime(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // Match "6:00:00 AM", "6:00 PM", "06:30am"
  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampm) {
    let hour = Number(ampm[1]);
    const min = Number(ampm[2]);
    const suffix = ampm[4].toUpperCase();
    if (hour < 1 || hour > 12 || min < 0 || min > 59) return null;
    if (suffix === 'PM' && hour !== 12) hour += 12;
    if (suffix === 'AM' && hour === 12) hour = 0;
    return `${pad2(hour)}:${pad2(min)}`;
  }

  // Match 24-hour "17:30" or "17:30:00"
  const h24 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24) {
    const hour = Number(h24[1]);
    const min = Number(h24[2]);
    if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
    return `${pad2(hour)}:${pad2(min)}`;
  }

  return null;
}

export function parseDurationMinutes(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Handle "1.5 hr", "1 hr", "2 hours"
  const hrMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/i);
  if (hrMatch) {
    const mins = Math.round(Number(hrMatch[1]) * 60);
    return Number.isFinite(mins) && mins > 0 ? mins : null;
  }

  // Handle "60 Mins", "45 min", "90m", "60"
  const numMatch = s.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const val = Math.round(Number(numMatch[1]));
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  return null;
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normHeaders = headers.map((h) => h.toLowerCase().trim());
  for (const cand of candidates) {
    const exact = normHeaders.findIndex((h) => h === cand);
    if (exact >= 0) return exact;
  }
  for (const cand of candidates) {
    const partial = normHeaders.findIndex((h) => h.includes(cand));
    if (partial >= 0) return partial;
  }
  return -1;
}

export function parseAttendanceCsv(
  csvText: string,
  students: Student[],
  overrideDateOrder?: DateOrderMode,
): CsvParseOutput {
  const table = parseRfc4180Csv(csvText);
  if (table.length < 2) {
    return { rows: [], detectedDateOrder: overrideDateOrder ?? 'MDY', missingColumns: [] };
  }

  const headers = table[0];
  const idxTimestamp = findColumnIndex(headers, ['timestamp']);
  const idxStudent = findColumnIndex(headers, ['student name', 'student']);
  const idxDate = findColumnIndex(headers, ['date of class', 'class date', 'session date', 'date']);
  const idxTime = findColumnIndex(headers, ['time of class', 'class time', 'session time', 'time']);
  const idxDuration = findColumnIndex(headers, ['duration of class', 'duration']);
  const idxTopic = findColumnIndex(headers, ['topic covered', 'topic', 'notes']);

  const missingColumns: string[] = [];
  if (idxStudent < 0) missingColumns.push('Student Name');
  if (idxDate < 0) missingColumns.push('Date of class');

  const dataRows = table.slice(1);
  const detectedDateOrder =
    overrideDateOrder ??
    detectDateOrder(dataRows.map((r) => (idxDate >= 0 ? r[idxDate] ?? '' : '')));

  const rows: ParsedAttendanceCsvRow[] = dataRows.map((cells, i) => {
    const rawTimestamp = idxTimestamp >= 0 ? cells[idxTimestamp] ?? '' : '';
    const rawStudentName = idxStudent >= 0 ? cells[idxStudent] ?? '' : '';
    const rawDate = idxDate >= 0 ? cells[idxDate] ?? '' : '';
    const rawTime = idxTime >= 0 ? cells[idxTime] ?? '' : '';
    const rawDuration = idxDuration >= 0 ? cells[idxDuration] ?? '' : '';
    const topic = idxTopic >= 0 ? cells[idxTopic] ?? '' : '';

    const match = matchStudentFuzzy(rawStudentName, students);

    return {
      rowIndex: i + 1,
      rawTimestamp,
      rawStudentName,
      cleanedStudentName: match.cleanedName,
      rawDate,
      parsedDate: parseClassDate(rawDate, detectedDateOrder),
      rawTime,
      parsedTime: parseClassTime(rawTime),
      rawDuration,
      durationMinutes: parseDurationMinutes(rawDuration),
      topic,
      matchedStudentId: match.studentId,
      matchConfidence: match.confidence,
    };
  });

  return { rows, detectedDateOrder, missingColumns };
}

export function normalizeTimeKey(time: string | null | undefined): string {
  if (!time) return '';
  const m = time.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${pad2(Number(m[1]))}:${m[2]}` : '';
}

export function buildAttendanceDupKey(
  studentId: string,
  sessionDate: string,
  sessionTime: string | null | undefined,
): string {
  return `${studentId}|${sessionDate}|${normalizeTimeKey(sessionTime)}`;
}

export function isDuplicateAttendanceLog(
  studentId: string,
  sessionDate: string,
  sessionTime: string | null | undefined,
  existingLogs: AttendanceLog[],
): boolean {
  const key = buildAttendanceDupKey(studentId, sessionDate, sessionTime);
  return existingLogs.some(
    (l) => buildAttendanceDupKey(l.student_id, l.session_date, l.session_time) === key,
  );
}

export function formatImportedNotes(durationMinutes: number | null, topic: string): string | null {
  const cleanTopic = topic.trim();
  if (durationMinutes && cleanTopic) return `${durationMinutes} mins · ${cleanTopic}`;
  if (cleanTopic) return cleanTopic;
  if (durationMinutes) return `${durationMinutes} mins`;
  return null;
}

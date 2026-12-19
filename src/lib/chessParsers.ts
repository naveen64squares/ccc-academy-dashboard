import { Chess } from 'chess.js';
import type { Puzzle, PuzzleDifficulty } from '../types/database';

export type ParsedPuzzleDraft = Omit<Puzzle, 'id' | 'created_at'>;

export interface ParseResult {
  valid: ParsedPuzzleDraft[];
  errors: string[];
}

export const SAMPLE_CSV_TEMPLATE = `title,fen,solution_moves,theme,difficulty
"Back-Rank Mate in 1","6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1","Rd8#","Checkmate","Beginner"
"Deflection Mate in 2","3qr1k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1","Qxe8+ Qxe8 Rxe8#","Checkmate","Intermediate"
"Royal Knight Fork","2q1k3/8/8/5N2/8/8/8/4K3 w - - 0 1","Nd6+ Kd7 Nxc8","Tactics","Beginner"`;

function normalizeDifficulty(raw: string | undefined): PuzzleDifficulty {
  const val = (raw ?? '').trim().toLowerCase();
  if (val.startsWith('beg')) return 'Beginner';
  if (val.startsWith('adv')) return 'Advanced';
  return 'Intermediate';
}

function splitCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function validateFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function parsePuzzlesCsv(csvText: string): ParseResult {
  const valid: ParsedPuzzleDraft[] = [];
  const errors: string[] = [];

  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { valid, errors: ['CSV file is empty.'] };
  }

  const firstCells = splitCsvRow(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCells.includes('fen') || firstCells.includes('title');
  const startIdx = hasHeader ? 1 : 0;

  const colIndex = (name: string, fallback: number) => {
    if (!hasHeader) return fallback;
    const idx = firstCells.indexOf(name);
    return idx >= 0 ? idx : fallback;
  };

  const titleIdx = colIndex('title', 0);
  const fenIdx = colIndex('fen', 1);
  const movesIdx = colIndex('solution_moves', 2);
  const themeIdx = colIndex('theme', 3);
  const diffIdx = colIndex('difficulty', 4);

  for (let i = startIdx; i < lines.length; i++) {
    const cells = splitCsvRow(lines[i]);
    const title = cells[titleIdx] || `Puzzle #${i}`;
    const fen = cells[fenIdx] || '';
    const rawMoves = cells[movesIdx] || '';
    const theme = cells[themeIdx] || 'Tactics';
    const difficulty = normalizeDifficulty(cells[diffIdx]);

    if (!validateFen(fen)) {
      errors.push(`Row ${i + 1} ("${title}"): Invalid FEN string.`);
      continue;
    }

    const moves = rawMoves
      .split(/[\s,;]+/)
      .map((m) => m.trim())
      .filter((m) => m && !/^\d+\.+$/.test(m));

    if (moves.length === 0) {
      errors.push(`Row ${i + 1} ("${title}"): Missing solution_moves.`);
      continue;
    }

    valid.push({ title, fen, solution_moves: moves, theme, difficulty });
  }

  return { valid, errors };
}

export function parsePuzzlesPgn(pgnText: string): ParseResult {
  const valid: ParsedPuzzleDraft[] = [];
  const errors: string[] = [];

  const cleaned = pgnText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return { valid, errors: ['PGN content is empty.'] };
  }

  // Split multi-game PGNs on blank line before a new [Tag "..."] block
  const blocks = cleaned.split(/\n(?=\[(?:Event|Site|FEN)\s+")/g).filter((b) => b.trim());

  blocks.forEach((block, index) => {
    const getTag = (tag: string) => {
      const m = block.match(new RegExp(`\\[${tag}\\s+"([^"]*)"\\]`, 'i'));
      return m?.[1]?.trim() ?? '';
    };

    const title = getTag('Title') || getTag('Event') || `PGN Position #${index + 1}`;
    const fen = getTag('FEN') || new Chess().fen();
    const theme = getTag('Theme') || 'Tactics';
    const difficulty = normalizeDifficulty(getTag('Difficulty'));

    if (!validateFen(fen)) {
      errors.push(`Game ${index + 1} ("${title}"): Invalid [FEN] header.`);
      return;
    }

    const moveSection = block
      .replace(/^\[.*\]$/gm, '')
      .replace(/\{[^}]*\}/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, '')
      .trim();

    const tokens = moveSection
      .split(/\s+/)
      .map((t) => t.replace(/^\d+\.+/, '').trim())
      .filter(Boolean);

    if (tokens.length === 0) {
      errors.push(`Game ${index + 1} ("${title}"): No SAN moves found.`);
      return;
    }

    valid.push({ title, fen, solution_moves: tokens, theme, difficulty });
  });

  return { valid, errors };
}

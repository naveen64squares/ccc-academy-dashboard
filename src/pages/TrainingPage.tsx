import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  CheckCircle2,
  Copy,
  Download,
  FlipVertical2,
  Lightbulb,
  Puzzle as PuzzleIcon,
  Radio,
  RotateCcw,
  Swords,
  Undo2,
  Upload,
  XCircle,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { useRealtimeChessRoom, type ChessRoomEvent } from '../hooks/useRealtimeChessRoom';
import {
  parsePuzzlesCsv,
  parsePuzzlesPgn,
  SAMPLE_CSV_TEMPLATE,
  type ParseResult,
} from '../lib/chessParsers';
import type { Puzzle } from '../types/database';

function formatSanHistory(history: string[]): Array<{ num: number; white: string; black?: string }> {
  const rows: Array<{ num: number; white: string; black?: string }> = [];
  for (let i = 0; i < history.length; i += 2) {
    rows.push({
      num: Math.floor(i / 2) + 1,
      white: history[i],
      black: history[i + 1],
    });
  }
  return rows;
}

export function TrainingPage() {
  const { user } = useAuth();
  const { puzzles, completedPuzzleIds, addPuzzles, markPuzzleCompleted } = useAcademyData();

  const canUpload = user?.role === 'master_admin' || user?.role === 'coach';
  const [activeTab, setActiveTab] = useState<'board' | 'puzzles'>('board');

  // --- TAB 1: SHARED VIRTUAL CHESSBOARD ---
  const gameRef = useRef(new Chess());
  const [boardFen, setBoardFen] = useState<string>(gameRef.current.fen());
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [roomId, setRoomId] = useState('ccc-elite-u16');
  const [fenInput, setFenInput] = useState('');
  const [pgnInput, setPgnInput] = useState('');
  const [boardNotice, setBoardNotice] = useState<string | null>(null);
  const [lastMoveSquares, setLastMoveSquares] = useState<Record<string, React.CSSProperties>>({});

  const flashNotice = (msg: string) => {
    setBoardNotice(msg);
    setTimeout(() => setBoardNotice(null), 3000);
  };

  const syncFromGame = useCallback(() => {
    setBoardFen(gameRef.current.fen());
    const hist = gameRef.current.history({ verbose: true });
    const last = hist[hist.length - 1];
    if (last) {
      setLastMoveSquares({
        [last.from]: { backgroundColor: 'rgba(231, 175, 48, 0.35)' },
        [last.to]: { backgroundColor: 'rgba(231, 175, 48, 0.45)' },
      });
    } else {
      setLastMoveSquares({});
    }
  }, []);

  const handleRemoteUpdate = useCallback(
    (evt: ChessRoomEvent) => {
      try {
        const next = new Chess();
        if (evt.pgn && evt.pgn.trim()) {
          next.loadPgn(evt.pgn);
        } else {
          next.load(evt.fen);
        }
        gameRef.current = next;
        syncFromGame();
        if (evt.orientation) setOrientation(evt.orientation);
      } catch {
        // Ignore malformed remote payload safely
      }
    },
    [syncFromGame],
  );

  const realtime = useRealtimeChessRoom({
    roomId,
    senderName: user?.full_name ?? 'Member',
    senderRole: user?.role ?? 'student',
    onRemoteUpdate: handleRemoteUpdate,
  });

  const handleClassroomDrop = (sourceSquare: Square, targetSquare: Square): boolean => {
    try {
      const move = gameRef.current.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: 'q',
      });
      if (!move) return false;
      syncFromGame();
      realtime.broadcastPosition({
        fen: gameRef.current.fen(),
        pgn: gameRef.current.pgn(),
        lastMoveSan: move.san,
        orientation,
      });
      return true;
    } catch {
      return false;
    }
  };

  const handleUndo = () => {
    const undone = gameRef.current.undo();
    if (!undone) return;
    syncFromGame();
    realtime.broadcastPosition({
      fen: gameRef.current.fen(),
      pgn: gameRef.current.pgn(),
      lastMoveSan: 'Undo',
      orientation,
    });
  };

  const handleResetBoard = () => {
    gameRef.current.reset();
    syncFromGame();
    realtime.broadcastPosition({
      fen: gameRef.current.fen(),
      pgn: '',
      lastMoveSan: 'Reset',
      orientation,
    });
  };

  const handleLoadFen = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      gameRef.current = new Chess(fenInput.trim());
      syncFromGame();
      realtime.broadcastPosition({
        fen: gameRef.current.fen(),
        pgn: '',
        lastMoveSan: 'FEN loaded',
        orientation,
      });
      flashNotice('FEN position loaded onto classroom board.');
    } catch {
      flashNotice('Invalid FEN string. Please verify the position format.');
    }
  };

  const handleLoadPgn = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next = new Chess();
      next.loadPgn(pgnInput.trim());
      gameRef.current = next;
      syncFromGame();
      realtime.broadcastPosition({
        fen: gameRef.current.fen(),
        pgn: gameRef.current.pgn(),
        lastMoveSan: 'PGN loaded',
        orientation,
      });
      flashNotice('PGN game loaded successfully.');
    } catch {
      flashNotice('Invalid PGN text. Check move notation and headers.');
    }
  };

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flashNotice(`${label} copied to clipboard.`);
    } catch {
      flashNotice(`Could not copy ${label}.`);
    }
  };

  const sanRows = formatSanHistory(gameRef.current.history());
  const gameStatus = useMemo(() => {
    const g = gameRef.current;
    if (g.isCheckmate()) return `Checkmate! ${g.turn() === 'w' ? 'Black' : 'White'} wins.`;
    if (g.isStalemate()) return 'Draw by stalemate.';
    if (g.isDraw()) return 'Draw.';
    const side = g.turn() === 'w' ? 'White to move' : 'Black to move';
    return g.inCheck() ? `${side} — Check!` : side;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardFen]);

  // --- TAB 2: PUZZLE & ENDGAME TRAINER ---
  const [themeFilter, setThemeFilter] = useState('all');
  const [diffFilter, setDiffFilter] = useState('all');
  const [activePuzzleId, setActivePuzzleId] = useState<string>(puzzles[0]?.id ?? '');
  const puzzleGameRef = useRef(new Chess());
  const [puzzleFen, setPuzzleFen] = useState<string>('');
  const [stepIndex, setStepIndex] = useState(0);
  const [puzzleFeedback, setPuzzleFeedback] = useState<{
    tone: 'neutral' | 'success' | 'error';
    text: string;
  }>({ tone: 'neutral', text: 'Find the best move!' });
  const [showHint, setShowHint] = useState(false);
  const [hintSquares, setHintSquares] = useState<Record<string, React.CSSProperties>>({});

  // Bulk Upload Modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFormat, setUploadFormat] = useState<'csv' | 'pgn'>('csv');
  const [uploadText, setUploadText] = useState('');
  const [parsePreview, setParsePreview] = useState<ParseResult | null>(null);
  const [uploadToast, setUploadToast] = useState<string | null>(null);

  const uniqueThemes = useMemo(
    () => Array.from(new Set(puzzles.map((p) => p.theme))).sort(),
    [puzzles],
  );

  const filteredPuzzles = useMemo(
    () =>
      puzzles.filter(
        (p) =>
          (themeFilter === 'all' || p.theme === themeFilter) &&
          (diffFilter === 'all' || p.difficulty === diffFilter),
      ),
    [puzzles, themeFilter, diffFilter],
  );

  const activePuzzle: Puzzle | undefined =
    puzzles.find((p) => p.id === activePuzzleId) ?? filteredPuzzles[0] ?? puzzles[0];

  const loadPuzzle = useCallback((puzzle: Puzzle | undefined) => {
    if (!puzzle) return;
    try {
      const g = new Chess(puzzle.fen);
      puzzleGameRef.current = g;
      setPuzzleFen(g.fen());
      setStepIndex(0);
      setShowHint(false);
      setHintSquares({});
      setPuzzleFeedback({
        tone: 'neutral',
        text: `${g.turn() === 'w' ? 'White' : 'Black'} to move — find the winning continuation.`,
      });
    } catch {
      setPuzzleFeedback({ tone: 'error', text: 'Could not load puzzle FEN.' });
    }
  }, []);

  useEffect(() => {
    loadPuzzle(activePuzzle);
  }, [activePuzzle?.id, loadPuzzle]);

  const handleToggleHint = () => {
    if (!activePuzzle) return;
    if (showHint) {
      setShowHint(false);
      setHintSquares({});
      return;
    }
    const expectedSan = activePuzzle.solution_moves[stepIndex];
    if (!expectedSan) return;
    const probe = new Chess(puzzleGameRef.current.fen());
    const legalMoves = probe.moves({ verbose: true });
    const match = legalMoves.find(
      (m) => m.san.replace(/[+#]/g, '') === expectedSan.replace(/[+#]/g, ''),
    );
    if (match) {
      setHintSquares({
        [match.from]: {
          backgroundColor: 'rgba(212, 148, 26, 0.45)',
          boxShadow: 'inset 0 0 0 2px #d4941a',
        },
      });
    }
    setShowHint(true);
  };

  const handlePuzzleDrop = (sourceSquare: Square, targetSquare: Square): boolean => {
    if (!activePuzzle) return false;
    const expectedSan = activePuzzle.solution_moves[stepIndex];
    if (!expectedSan) return false;

    const g = puzzleGameRef.current;
    let move;
    try {
      move = g.move({ from: sourceSquare, to: targetSquare, promotion: 'q' });
    } catch {
      return false;
    }
    if (!move) return false;

    const playedClean = move.san.replace(/[+#]/g, '');
    const expectedClean = expectedSan.replace(/[+#]/g, '');

    if (playedClean !== expectedClean) {
      g.undo();
      setPuzzleFen(g.fen());
      setPuzzleFeedback({
        tone: 'error',
        text: `${move.san} isn't the best move here. Try again!`,
      });
      return false;
    }

    // Correct move!
    setPuzzleFen(g.fen());
    setShowHint(false);
    setHintSquares({});

    const nextIdx = stepIndex + 1;
    if (nextIdx >= activePuzzle.solution_moves.length) {
      markPuzzleCompleted(activePuzzle.id);
      setStepIndex(nextIdx);
      setPuzzleFeedback({
        tone: 'success',
        text: `Solved! ${move.san} completes "${activePuzzle.title}".`,
      });
      return true;
    }

    // Auto-play opponent's reply move
    const replySan = activePuzzle.solution_moves[nextIdx];
    setPuzzleFeedback({
      tone: 'success',
      text: `Correct (${move.san})! Playing reply…`,
    });

    setTimeout(() => {
      try {
        const reply = puzzleGameRef.current.move(replySan);
        setPuzzleFen(puzzleGameRef.current.fen());
        const afterReplyIdx = nextIdx + 1;
        setStepIndex(afterReplyIdx);
        if (afterReplyIdx >= activePuzzle.solution_moves.length) {
          markPuzzleCompleted(activePuzzle.id);
          setPuzzleFeedback({
            tone: 'success',
            text: `Puzzle complete! Line finished with ${reply?.san ?? replySan}.`,
          });
        } else {
          setPuzzleFeedback({
            tone: 'neutral',
            text: `Opponent played ${reply?.san ?? replySan}. Find the next best move!`,
          });
        }
      } catch {
        setStepIndex(nextIdx);
      }
    }, 380);

    return true;
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const isPgn = file.name.toLowerCase().endsWith('.pgn');
    const fmt = isPgn ? 'pgn' : 'csv';
    setUploadFormat(fmt);
    setUploadText(text);
    setParsePreview(fmt === 'pgn' ? parsePuzzlesPgn(text) : parsePuzzlesCsv(text));
  };

  const handlePreviewParse = () => {
    setParsePreview(
      uploadFormat === 'pgn' ? parsePuzzlesPgn(uploadText) : parsePuzzlesCsv(uploadText),
    );
  };

  const handleImportConfirmed = async () => {
    if (!parsePreview || parsePreview.valid.length === 0) return;
    const count = await addPuzzles(parsePreview.valid);
    setShowUploadModal(false);
    setUploadText('');
    setParsePreview(null);
    setUploadToast(`Imported ${count} chess position${count === 1 ? '' : 's'} into the trainer!`);
    setTimeout(() => setUploadToast(null), 4000);
  };

  const downloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ccc-puzzles-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const solvedCount = puzzles.filter((p) => completedPuzzleIds.includes(p.id)).length;
  const solvedPct = puzzles.length > 0 ? Math.round((solvedCount / puzzles.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Chess Training Studio</h2>
          <p className="text-sm text-slate-500">
            Shared classroom board with Supabase Realtime sync &amp; interactive puzzle/endgame trainer.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveTab('board')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'board' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Swords className="h-3.5 w-3.5" />
            Virtual Classroom Board
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('puzzles')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'puzzles' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <PuzzleIcon className="h-3.5 w-3.5" />
            Puzzle Trainer ({solvedCount}/{puzzles.length})
          </button>
        </div>
      </div>

      {uploadToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {uploadToast}
        </div>
      )}

      {/* TAB 1: INTERACTIVE SHARED VIRTUAL CHESSBOARD */}
      {activeTab === 'board' && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Board Column */}
          <div className="card p-4 sm:p-5 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <StatusBadge
                  label={realtime.isLiveSupabase ? 'Realtime Live' : 'Local Demo Sync'}
                  tone={realtime.isLiveSupabase ? 'green' : 'gold'}
                  dot
                />
                <span className="text-xs font-semibold text-navy-900">{gameStatus}</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Radio className="h-3.5 w-3.5 text-gold-600" />
                <input
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-mono text-navy-900 w-36"
                  title="Classroom session room ID"
                  aria-label="Session Room ID"
                />
              </div>
            </div>

            <div className="mx-auto w-full max-w-[520px] rounded-xl overflow-hidden shadow-md ring-1 ring-slate-300">
              <Chessboard
                position={boardFen}
                onPieceDrop={handleClassroomDrop}
                boardOrientation={orientation}
                customDarkSquareStyle={{ backgroundColor: '#3d5378' }}
                customLightSquareStyle={{ backgroundColor: '#eef2f6' }}
                customSquareStyles={lastMoveSquares}
                animationDuration={180}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <FlipVertical2 className="h-3.5 w-3.5" />
                  Flip Board
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={gameRef.current.history().length === 0}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={handleResetBoard}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
              <span className="text-[11px] text-slate-500">{realtime.lastSyncLabel}</span>
            </div>
          </div>

          {/* Move History & FEN/PGN Controls */}
          <div className="space-y-4 lg:col-span-5">
            {boardNotice && (
              <div className="rounded-lg border border-gold-200 bg-gold-50 px-3 py-2 text-xs font-medium text-gold-900">
                {boardNotice}
              </div>
            )}

            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-navy-900">Move History (SAN)</h3>
                <button
                  type="button"
                  onClick={() => void copyText('PGN', gameRef.current.pgn() || '')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-gold-700 hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy PGN
                </button>
              </div>
              <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-mono">
                {sanRows.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 font-sans">
                    Drag pieces on the board to start the lesson.
                  </p>
                ) : (
                  <div className="grid grid-cols-[36px_1fr_1fr] gap-y-1">
                    {sanRows.map((row) => (
                      <div key={row.num} className="contents">
                        <span className="text-slate-400">{row.num}.</span>
                        <span className="font-semibold text-navy-900">{row.white}</span>
                        <span className="text-slate-700">{row.black ?? ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-navy-900">FEN Position</h3>
                <button
                  type="button"
                  onClick={() => void copyText('FEN', boardFen)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-gold-700 hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy FEN
                </button>
              </div>
              <code className="block truncate rounded-lg bg-slate-100 px-3 py-2 text-[11px] text-slate-700">
                {boardFen}
              </code>
              <form onSubmit={handleLoadFen} className="flex gap-2">
                <input
                  value={fenInput}
                  onChange={(e) => setFenInput(e.target.value)}
                  placeholder="Paste FEN to load…"
                  className="input-field py-1.5 text-xs font-mono"
                />
                <button type="submit" className="btn-primary text-xs py-1.5 px-3 shrink-0">
                  Load
                </button>
              </form>
            </div>

            <div className="card p-5 space-y-3">
              <h3 className="text-sm font-semibold text-navy-900">Paste PGN Game</h3>
              <form onSubmit={handleLoadPgn} className="space-y-2">
                <textarea
                  rows={3}
                  value={pgnInput}
                  onChange={(e) => setPgnInput(e.target.value)}
                  placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6..."
                  className="input-field text-xs font-mono"
                />
                <button type="submit" className="btn-secondary text-xs py-1.5 w-full">
                  Load PGN onto Board
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PUZZLE & ENDGAME TRAINER */}
      {activeTab === 'puzzles' && (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Puzzle Solver Board */}
          <div className="card p-4 sm:p-5 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  {activePuzzle?.title ?? 'Select a puzzle'}
                </h3>
                {activePuzzle && (
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge label={activePuzzle.theme} tone="gold" />
                    <StatusBadge label={activePuzzle.difficulty} tone="slate" />
                    {completedPuzzleIds.includes(activePuzzle.id) && (
                      <StatusBadge label="Solved ✓" tone="green" dot />
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleHint}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <Lightbulb className="h-3.5 w-3.5 text-gold-600" />
                  {showHint ? 'Hide Hint' : 'Hint'}
                </button>
                <button
                  type="button"
                  onClick={() => loadPuzzle(activePuzzle)}
                  className="btn-secondary text-xs py-1.5 px-3"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry
                </button>
              </div>
            </div>

            {/* Instant Feedback Banner */}
            <div
              className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ring-1 ring-inset ${
                puzzleFeedback.tone === 'success'
                  ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                  : puzzleFeedback.tone === 'error'
                    ? 'bg-rose-50 text-rose-800 ring-rose-200'
                    : 'bg-slate-50 text-slate-700 ring-slate-200'
              }`}
            >
              {puzzleFeedback.tone === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
              {puzzleFeedback.tone === 'error' && <XCircle className="h-4 w-4 text-rose-600 shrink-0" />}
              <span>
                {puzzleFeedback.text}
                {showHint && activePuzzle?.solution_moves[stepIndex] && (
                  <strong className="ml-2 text-gold-800">
                    Hint: try {activePuzzle.solution_moves[stepIndex]}
                  </strong>
                )}
              </span>
            </div>

            <div className="mx-auto w-full max-w-[500px] rounded-xl overflow-hidden shadow-md ring-1 ring-slate-300">
              <Chessboard
                position={puzzleFen || activePuzzle?.fen || 'start'}
                onPieceDrop={handlePuzzleDrop}
                boardOrientation={
                  activePuzzle?.fen.includes(' b ') ? 'black' : 'white'
                }
                customDarkSquareStyle={{ backgroundColor: '#3d5378' }}
                customLightSquareStyle={{ backgroundColor: '#eef2f6' }}
                customSquareStyles={hintSquares}
                animationDuration={180}
              />
            </div>
          </div>

          {/* Puzzle Library & Bulk Upload */}
          <div className="space-y-4 lg:col-span-5">
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-navy-900">Completion Progress</h3>
                  <p className="text-xs text-slate-500">
                    {solvedCount} of {puzzles.length} positions solved ({solvedPct}%)
                  </p>
                </div>
                {canUpload && (
                  <button
                    type="button"
                    onClick={() => setShowUploadModal(true)}
                    className="btn-gold text-xs py-1.5 px-3"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Bulk Upload
                  </button>
                )}
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${solvedPct}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <select
                  value={themeFilter}
                  onChange={(e) => setThemeFilter(e.target.value)}
                  className="input-field py-1.5 text-xs"
                  aria-label="Filter by theme"
                >
                  <option value="all">All Themes</option>
                  {uniqueThemes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  value={diffFilter}
                  onChange={(e) => setDiffFilter(e.target.value)}
                  className="input-field py-1.5 text-xs"
                  aria-label="Filter by difficulty"
                >
                  <option value="all">All Difficulties</option>
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Advanced">Advanced</option>
                </select>
              </div>
            </div>

            <div className="card p-3 space-y-2 max-h-[430px] overflow-y-auto">
              {filteredPuzzles.map((p) => {
                const isSelected = activePuzzle?.id === p.id;
                const isSolved = completedPuzzleIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePuzzleId(p.id)}
                    className={`w-full rounded-xl border p-3 text-left transition-all ${
                      isSelected
                        ? 'border-gold-500 bg-gold-50/70 ring-1 ring-gold-400/50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-navy-900">{p.title}</span>
                      {isSolved && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <StatusBadge label={p.theme} tone="gold" className="text-[10px] py-0 px-2" />
                      <StatusBadge label={p.difficulty} tone="slate" className="text-[10px] py-0 px-2" />
                      <span className="ml-auto text-[10px] text-slate-400">
                        {p.solution_moves.length} ply
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Bulk PGN / CSV Upload Modal */}
      <Modal
        open={showUploadModal}
        onClose={() => {
          setShowUploadModal(false);
          setParsePreview(null);
        }}
        title="Bulk Upload Puzzles (CSV / PGN)"
        subtitle="Upload CSV (title, fen, solution_moves, theme, difficulty) or standard multi-game PGN files."
        size="lg"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => {
                  setUploadFormat('csv');
                  setParsePreview(null);
                }}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  uploadFormat === 'csv' ? 'bg-navy-900 text-gold-300' : 'text-slate-600'
                }`}
              >
                CSV Format
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadFormat('pgn');
                  setParsePreview(null);
                }}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${
                  uploadFormat === 'pgn' ? 'bg-navy-900 text-gold-300' : 'text-slate-600'
                }`}
              >
                PGN Format
              </button>
            </div>
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold-700 hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              Download Sample CSV
            </button>
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center hover:border-gold-400">
            <Upload className="h-5 w-5 text-gold-600" />
            <span className="mt-1.5 text-xs font-semibold text-navy-900">
              Choose a .csv or .pgn file
            </span>
            <input type="file" accept=".csv,.pgn,.txt" onChange={handleUploadFile} className="sr-only" />
          </label>

          <div>
            <label className="label-text">Or paste {uploadFormat.toUpperCase()} content directly</label>
            <textarea
              rows={5}
              value={uploadText}
              onChange={(e) => setUploadText(e.target.value)}
              placeholder={
                uploadFormat === 'csv'
                  ? SAMPLE_CSV_TEMPLATE
                  : `[Event "Mate in 1"]\n[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]\n[Theme "Checkmate"]\n[Difficulty "Beginner"]\n\n1. Rd8#`
              }
              className="input-field font-mono text-xs"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePreviewParse}
              disabled={!uploadText.trim()}
              className="btn-secondary text-xs"
            >
              Validate &amp; Preview
            </button>
            {parsePreview && (
              <span className="text-xs font-medium text-slate-600">
                <strong className="text-emerald-700">{parsePreview.valid.length} valid</strong>
                {parsePreview.errors.length > 0 && (
                  <span className="text-rose-600 ml-2">
                    {parsePreview.errors.length} error(s)
                  </span>
                )}
              </span>
            )}
          </div>

          {parsePreview && parsePreview.errors.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 space-y-1 max-h-24 overflow-y-auto">
              {parsePreview.errors.map((err) => (
                <p key={err}>{err}</p>
              ))}
            </div>
          )}

          {parsePreview && parsePreview.valid.length > 0 && (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-1.5">Title</th>
                    <th className="px-3 py-1.5">Theme</th>
                    <th className="px-3 py-1.5">Difficulty</th>
                    <th className="px-3 py-1.5">Moves</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsePreview.valid.map((item, i) => (
                    <tr key={`${item.title}-${i}`}>
                      <td className="px-3 py-1.5 font-medium text-navy-900">{item.title}</td>
                      <td className="px-3 py-1.5">{item.theme}</td>
                      <td className="px-3 py-1.5">{item.difficulty}</td>
                      <td className="px-3 py-1.5 font-mono text-[11px]">
                        {item.solution_moves.join(' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowUploadModal(false)} className="btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              disabled={!parsePreview || parsePreview.valid.length === 0}
              onClick={() => void handleImportConfirmed()}
              className="btn-gold"
            >
              Import {parsePreview?.valid.length ?? 0} Position(s)
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

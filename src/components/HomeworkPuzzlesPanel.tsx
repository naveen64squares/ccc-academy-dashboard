import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FlipVertical2,
  Lightbulb,
  Loader2,
  Plus,
  Puzzle as PuzzleIcon,
  RotateCcw,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { parsePuzzlesPgn, type ParsedPuzzleDraft } from '../lib/chessParsers';
import { formatDate, formatDateTime } from '../lib/format';
import type { HomeworkPuzzle, HomeworkPuzzleStatus } from '../types/database';

const STATUS_LABELS: Record<HomeworkPuzzleStatus, string> = {
  pending: 'Pending',
  solved: 'Solved',
  needs_review: 'Needs Review',
};

const SAMPLE_PGN_PLACEHOLDER = `[Event "Back-Rank Mate"]
[FEN "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1"]
1. Rd8#

[Event "Knight Fork"]
[FEN "2q1k3/8/8/5N2/8/8/8/4K3 w - - 0 1"]
1. Nd6+ Kd7 2. Nxc8`;

function buildSinglePuzzlePgn(draft: ParsedPuzzleDraft, title: string): string {
  const movesStr = draft.solution_moves.reduce((acc, san, idx) => {
    const moveNum = Math.floor(idx / 2) + 1;
    if (idx % 2 === 0) return `${acc}${acc ? ' ' : ''}${moveNum}. ${san}`;
    return `${acc} ${san}`;
  }, '');
  return `[Event "${title.replace(/"/g, "'")}"]\n[FEN "${draft.fen}"]\n[SetUp "1"]\n\n${movesStr}`;
}

export function HomeworkPuzzlesPanel() {
  const { user } = useAuth();
  const {
    students,
    coaches,
    homeworkPuzzles,
    homeworkPuzzlesError,
    refreshHomeworkPuzzles,
    assignHomeworkPuzzles,
    updateHomeworkPuzzleProgress,
    deleteHomeworkPuzzle,
  } = useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const isCoach = user?.role === 'coach';
  const isStudent = user?.role === 'student';
  const coachId = user?.linked_coach_id ?? null;
  const studentId = user?.linked_student_id ?? null;
  const canAssign = isAdmin || isCoach;

  const assignableStudents = useMemo(
    () =>
      (isAdmin
        ? students
        : coachId
          ? students.filter((s) => s.assigned_coach_id === coachId)
          : []
      ).sort((a, b) =>
        a.full_name.localeCompare(b.full_name, undefined, { sensitivity: 'base' }),
      ),
    [students, isAdmin, coachId],
  );

  const scopedPuzzles = useMemo(() => {
    if (isAdmin) return homeworkPuzzles;
    if (isCoach) {
      if (!coachId) return [];
      return homeworkPuzzles.filter((p) => {
        if (p.coach_id === coachId) return true;
        const stu = students.find((s) => s.id === p.student_id);
        return stu?.assigned_coach_id === coachId;
      });
    }
    return studentId ? homeworkPuzzles.filter((p) => p.student_id === studentId) : [];
  }, [homeworkPuzzles, isAdmin, isCoach, coachId, studentId, students]);

  const [studentFilter, setStudentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | HomeworkPuzzleStatus>('all');
  const [activePuzzleId, setActivePuzzleId] = useState<string>('');
  const [boardOrientation, setBoardOrientation] = useState<'white' | 'black'>('white');

  // Chessboard solver state
  const gameRef = useRef(new Chess());
  const replyTimerRef = useRef<number | null>(null);
  const [puzzleFen, setPuzzleFen] = useState('');
  const [stepIndex, setStepIndex] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [hintSquares, setHintSquares] = useState<Record<string, React.CSSProperties>>({});
  const [feedback, setFeedback] = useState<{
    tone: 'neutral' | 'success' | 'error';
    text: string;
  }>({ tone: 'neutral', text: 'Select a puzzle and make the best move.' });

  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  // Assign PGN Modal state
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignStudentId, setAssignStudentId] = useState('');
  const [assignTitle, setAssignTitle] = useState('');
  const [assignHint, setAssignHint] = useState('');
  const [assignDueDate, setAssignDueDate] = useState('');
  const [pgnText, setPgnText] = useState('');
  const [parsedDrafts, setParsedDrafts] = useState<ParsedPuzzleDraft[]>([]);
  const [selectedDraftIndices, setSelectedDraftIndices] = useState<number[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  const visiblePuzzles = useMemo(
    () =>
      scopedPuzzles.filter((p) => {
        const matchStudent =
          isStudent || studentFilter === 'all' || p.student_id === studentFilter;
        const matchStatus = statusFilter === 'all' || p.status === statusFilter;
        return matchStudent && matchStatus;
      }),
    [scopedPuzzles, isStudent, studentFilter, statusFilter],
  );

  const activePuzzle: HomeworkPuzzle | undefined =
    visiblePuzzles.find((p) => p.id === activePuzzleId) ?? visiblePuzzles[0];

  const clearPendingReply = () => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
  };

  const loadPuzzle = useCallback((puzzle: HomeworkPuzzle | undefined) => {
    clearPendingReply();
    if (!puzzle) {
      setPuzzleFen('');
      setStepIndex(0);
      setShowHint(false);
      setShowSolution(false);
      setHintSquares({});
      setFeedback({ tone: 'neutral', text: 'No puzzle selected.' });
      return;
    }
    try {
      const g = new Chess(puzzle.fen);
      gameRef.current = g;
      setPuzzleFen(g.fen());
      setBoardOrientation(g.turn() === 'b' ? 'black' : 'white');
      setStepIndex(0);
      setShowHint(false);
      setShowSolution(false);
      setHintSquares({});
      setFeedback({
        tone: 'neutral',
        text:
          puzzle.status === 'solved'
            ? `Already solved! Replay anytime (${g.turn() === 'w' ? 'White' : 'Black'} to move).`
            : `${g.turn() === 'w' ? 'White' : 'Black'} to move — play the winning line.`,
      });
    } catch {
      setFeedback({ tone: 'error', text: 'Could not load this puzzle FEN.' });
    }
  }, []);

  useEffect(() => {
    loadPuzzle(activePuzzle);
    return clearPendingReply;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePuzzle?.id, loadPuzzle]);

  const handleToggleHint = () => {
    if (!activePuzzle) return;
    if (showHint) {
      setShowHint(false);
      setHintSquares({});
      return;
    }
    const expectedSan = activePuzzle.solution_moves[stepIndex];
    if (expectedSan) {
      try {
        const probe = new Chess(gameRef.current.fen());
        const match = probe
          .moves({ verbose: true })
          .find((m) => m.san.replace(/[+#]/g, '') === expectedSan.replace(/[+#]/g, ''));
        if (match) {
          setHintSquares({
            [match.from]: {
              backgroundColor: 'rgba(212, 148, 26, 0.45)',
              boxShadow: 'inset 0 0 0 2px #d4941a',
            },
          });
        }
      } catch {
        // Ignore invalid probe state
      }
    }
    setShowHint(true);
  };

  const handlePieceDrop = (sourceSquare: Square, targetSquare: Square): boolean => {
    if (!activePuzzle) return false;
    const expectedSan = activePuzzle.solution_moves[stepIndex];
    if (!expectedSan) return false;

    const g = gameRef.current;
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
      setFeedback({
        tone: 'error',
        text: `${move.san} isn't right — try again!`,
      });
      // Record attempt asynchronously
      void updateHomeworkPuzzleProgress(activePuzzle.id, {
        attempts: (activePuzzle.attempts ?? 0) + 1,
      });
      return false;
    }

    // Correct move!
    setPuzzleFen(g.fen());
    setShowHint(false);
    setHintSquares({});

    const nextIdx = stepIndex + 1;
    if (nextIdx >= activePuzzle.solution_moves.length) {
      setStepIndex(nextIdx);
      setFeedback({
        tone: 'success',
        text: `Solved! ${move.san} completes "${activePuzzle.title}".`,
      });
      void updateHomeworkPuzzleProgress(activePuzzle.id, {
        status: 'solved',
        attempts: (activePuzzle.attempts ?? 0) + 1,
        solved_at: new Date().toISOString(),
      });
      return true;
    }

    // Auto-play opponent's reply move
    const replySan = activePuzzle.solution_moves[nextIdx];
    setFeedback({
      tone: 'success',
      text: `Correct (${move.san})! Playing reply…`,
    });

    replyTimerRef.current = window.setTimeout(() => {
      try {
        const reply = gameRef.current.move(replySan);
        setPuzzleFen(gameRef.current.fen());
        const afterReplyIdx = nextIdx + 1;
        setStepIndex(afterReplyIdx);

        if (afterReplyIdx >= activePuzzle.solution_moves.length) {
          setFeedback({
            tone: 'success',
            text: `Puzzle solved! Line finished with ${reply?.san ?? replySan}.`,
          });
          void updateHomeworkPuzzleProgress(activePuzzle.id, {
            status: 'solved',
            attempts: (activePuzzle.attempts ?? 0) + 1,
            solved_at: new Date().toISOString(),
          });
        } else {
          setFeedback({
            tone: 'neutral',
            text: `Opponent played ${reply?.san ?? replySan}. Find the next move!`,
          });
        }
      } catch {
        setFeedback({ tone: 'neutral', text: 'Continue the winning line.' });
      }
    }, 350);

    return true;
  };

  const handleMarkStatus = async (puzzle: HomeworkPuzzle, status: HomeworkPuzzleStatus) => {
    const patch =
      status === 'solved'
        ? { status, solved_at: puzzle.solved_at ?? new Date().toISOString() }
        : { status, solved_at: status === 'pending' ? null : puzzle.solved_at };
    const { error } = await updateHomeworkPuzzleProgress(puzzle.id, patch);
    if (error) {
      setErrorToast(`Could not update status: ${error}`);
      setTimeout(() => setErrorToast(null), 5000);
      return;
    }
    setToast(`Marked "${puzzle.title}" as ${STATUS_LABELS[status]}.`);
    setTimeout(() => setToast(null), 3000);
  };

  const handleDelete = async (puzzle: HomeworkPuzzle) => {
    const { error } = await deleteHomeworkPuzzle(puzzle.id);
    if (error) {
      setErrorToast(`Could not delete puzzle: ${error}`);
      setTimeout(() => setErrorToast(null), 5000);
      return;
    }
    setToast(`Removed "${puzzle.title}".`);
    setTimeout(() => setToast(null), 3000);
  };

  const openAssignModal = () => {
    setAssignStudentId(
      studentFilter !== 'all' ? studentFilter : assignableStudents[0]?.id ?? '',
    );
    setAssignTitle('');
    setAssignHint('');
    setAssignDueDate('');
    setPgnText('');
    setParsedDrafts([]);
    setSelectedDraftIndices([]);
    setParseErrors([]);
    setAssignError(null);
    setShowAssignModal(true);
  };

  const runParse = (raw: string) => {
    const result = parsePuzzlesPgn(raw);
    setParsedDrafts(result.valid);
    setSelectedDraftIndices(result.valid.map((_, i) => i));
    setParseErrors(result.errors);
  };

  const handlePgnFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setPgnText(content);
      runParse(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const toggleDraftSelection = (idx: number) => {
    setSelectedDraftIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx],
    );
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignError(null);

    if (!assignStudentId) {
      setAssignError('Please select a student.');
      return;
    }

    // Auto-parse if user pasted PGN without clicking Parse
    let drafts = parsedDrafts;
    let selected = selectedDraftIndices;
    if (drafts.length === 0 && pgnText.trim()) {
      const result = parsePuzzlesPgn(pgnText);
      setParsedDrafts(result.valid);
      setSelectedDraftIndices(result.valid.map((_, i) => i));
      setParseErrors(result.errors);
      drafts = result.valid;
      selected = result.valid.map((_, i) => i);
    }

    const chosen = drafts.filter((_, idx) => selected.includes(idx));
    if (chosen.length === 0) {
      setAssignError('Please paste or upload a valid PGN with at least one puzzle selected.');
      return;
    }

    const stu = students.find((s) => s.id === assignStudentId);
    const assignedCoachId = isCoach ? coachId : stu?.assigned_coach_id ?? null;

    setAssigning(true);
    const items = chosen.map((draft, i) => {
      const trimmedCustomTitle = assignTitle.trim();
      const title =
        trimmedCustomTitle && chosen.length === 1
          ? trimmedCustomTitle
          : trimmedCustomTitle
            ? `${trimmedCustomTitle} #${i + 1}`
            : draft.title;
      return {
        student_id: assignStudentId,
        coach_id: assignedCoachId,
        title,
        pgn: buildSinglePuzzlePgn(draft, title),
        fen: draft.fen,
        solution_moves: draft.solution_moves,
        hint: assignHint.trim() || null,
        due_date: assignDueDate.trim() || null,
      };
    });

    const { error, count } = await assignHomeworkPuzzles(items);
    setAssigning(false);

    if (error) {
      setAssignError(`Failed to assign puzzle(s): ${error}`);
      return;
    }

    setShowAssignModal(false);
    setToast(
      `Assigned ${count} PGN puzzle${count === 1 ? '' : 's'} to ${stu?.full_name ?? 'student'}.`,
    );
    setTimeout(() => setToast(null), 4000);
  };

  const solvedCount = visiblePuzzles.filter((p) => p.status === 'solved').length;
  const solvedPct =
    visiblePuzzles.length > 0 ? Math.round((solvedCount / visiblePuzzles.length) * 100) : 0;

  return (
    <div className="space-y-4">
      {homeworkPuzzlesError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Could not load <code>homework_puzzles</code>: {homeworkPuzzlesError}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void refreshHomeworkPuzzles()}
            className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-300 hover:bg-amber-100"
          >
            Retry
          </button>
        </div>
      )}

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {errorToast && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          {errorToast}
        </div>
      )}

      {/* Top Filter & Action Bar */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'pending', 'solved', 'needs_review'] as const).map((st) => {
            const base = isStudent
              ? scopedPuzzles
              : studentFilter === 'all'
                ? scopedPuzzles
                : scopedPuzzles.filter((p) => p.student_id === studentFilter);
            const count = st === 'all' ? base.length : base.filter((p) => p.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${
                  statusFilter === st
                    ? 'bg-navy-900 text-gold-300 ring-navy-900'
                    : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {st === 'all' ? 'All Puzzles' : STATUS_LABELS[st]} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canAssign && (
            <select
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="input-field w-auto max-w-[210px] py-1.5 text-xs"
              aria-label="Filter assigned puzzles by student"
            >
              <option value="all">All Students</option>
              {assignableStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>
          )}
          {canAssign && (
            <button type="button" onClick={openAssignModal} className="btn-gold text-xs py-1.5 px-3">
              <Plus className="h-4 w-4" />
              Assign PGN Puzzle
            </button>
          )}
        </div>
      </div>

      {visiblePuzzles.length === 0 ? (
        <EmptyState
          icon={PuzzleIcon}
          title="No assigned PGN puzzles yet"
          description={
            canAssign
              ? 'Click "Assign PGN Puzzle" to upload a .pgn file or paste tactical positions directly for a student.'
              : 'Your coach has not assigned any interactive PGN puzzles yet.'
          }
          action={
            canAssign ? (
              <button type="button" onClick={openAssignModal} className="btn-gold text-xs">
                <Plus className="h-4 w-4" />
                Assign PGN Puzzle
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Interactive Chessboard */}
          <div className="card p-4 sm:p-5 lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-navy-900">
                  {activePuzzle?.title ?? 'Select a puzzle'}
                </h3>
                {activePuzzle && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <StatusBadge
                      label={STATUS_LABELS[activePuzzle.status]}
                      tone={
                        activePuzzle.status === 'solved'
                          ? 'green'
                          : activePuzzle.status === 'needs_review'
                            ? 'blue'
                            : 'amber'
                      }
                      dot
                    />
                    {!isStudent && (
                      <span className="font-medium text-slate-600">
                        Student:{' '}
                        <strong className="text-navy-900">
                          {students.find((s) => s.id === activePuzzle.student_id)?.full_name ?? '—'}
                        </strong>
                      </span>
                    )}
                    {activePuzzle.due_date && (
                      <span className="text-slate-500">
                        Due {formatDate(activePuzzle.due_date)}
                      </span>
                    )}
                    <span className="text-slate-400">
                      · {activePuzzle.attempts} attempt{activePuzzle.attempts === 1 ? '' : 's'}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleHint}
                  className="btn-secondary text-xs py-1.5 px-2.5"
                >
                  <Lightbulb className="h-3.5 w-3.5 text-gold-600" />
                  {showHint ? 'Hide Hint' : 'Hint'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSolution((s) => !s)}
                  className="btn-secondary text-xs py-1.5 px-2.5"
                >
                  <Eye className="h-3.5 w-3.5 text-navy-700" />
                  {showSolution ? 'Hide Solution' : 'Solution'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))
                  }
                  className="btn-secondary text-xs py-1.5 px-2.5"
                  title="Flip Board"
                >
                  <FlipVertical2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => loadPuzzle(activePuzzle)}
                  className="btn-secondary text-xs py-1.5 px-2.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>

            {/* Instant Feedback Banner */}
            <div
              className={`flex items-start gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ring-1 ring-inset ${
                feedback.tone === 'success'
                  ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
                  : feedback.tone === 'error'
                    ? 'bg-rose-50 text-rose-800 ring-rose-200'
                    : 'bg-slate-50 text-slate-700 ring-slate-200'
              }`}
            >
              {feedback.tone === 'success' && (
                <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600 shrink-0" />
              )}
              {feedback.tone === 'error' && (
                <XCircle className="mt-0.5 h-4 w-4 text-rose-600 shrink-0" />
              )}
              <div className="space-y-1">
                <p>{feedback.text}</p>
                {showHint && activePuzzle && (
                  <p className="text-gold-800 font-semibold">
                    {activePuzzle.hint ? `Note: ${activePuzzle.hint} · ` : ''}
                    {activePuzzle.solution_moves[stepIndex]
                      ? `Try ${activePuzzle.solution_moves[stepIndex]}`
                      : ''}
                  </p>
                )}
                {showSolution && activePuzzle && (
                  <p className="font-mono text-[11px] text-navy-900">
                    Solution: {activePuzzle.solution_moves.join(' ')}
                  </p>
                )}
              </div>
            </div>

            <div className="mx-auto w-full max-w-[500px] rounded-xl overflow-hidden shadow-md ring-1 ring-slate-300">
              <Chessboard
                position={puzzleFen || activePuzzle?.fen || 'start'}
                onPieceDrop={handlePieceDrop}
                boardOrientation={boardOrientation}
                customDarkSquareStyle={{ backgroundColor: '#3d5378' }}
                customLightSquareStyle={{ backgroundColor: '#eef2f6' }}
                customSquareStyles={hintSquares}
                animationDuration={180}
              />
            </div>

            {activePuzzle && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <span className="text-slate-500">
                  {activePuzzle.solved_at
                    ? `Solved on ${formatDateTime(activePuzzle.solved_at)}`
                    : `Assigned ${formatDate(activePuzzle.created_at)}`}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {activePuzzle.status !== 'needs_review' && (
                    <button
                      type="button"
                      onClick={() => void handleMarkStatus(activePuzzle, 'needs_review')}
                      className="text-xs font-semibold text-sky-700 hover:underline"
                    >
                      Flag Needs Review
                    </button>
                  )}
                  {canAssign && activePuzzle.status !== 'solved' && (
                    <button
                      type="button"
                      onClick={() => void handleMarkStatus(activePuzzle, 'solved')}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      Mark Solved
                    </button>
                  )}
                  {canAssign && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(activePuzzle)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Progress & Puzzle List */}
          <div className="space-y-4 lg:col-span-5">
            <div className="card p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-navy-900">Completion Progress</h3>
                <span className="text-xs font-bold text-emerald-700">{solvedPct}%</span>
              </div>
              <p className="text-xs text-slate-500">
                {solvedCount} of {visiblePuzzles.length} assigned puzzle
                {visiblePuzzles.length === 1 ? '' : 's'} solved
              </p>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${solvedPct}%` }}
                />
              </div>
            </div>

            <div className="card divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {visiblePuzzles.map((p) => {
                const stu = students.find((s) => s.id === p.student_id);
                const coach = coaches.find((c) => c.id === p.coach_id);
                const isSelected = activePuzzle?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePuzzleId(p.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors hover:bg-slate-50 ${
                      isSelected ? 'bg-gold-50/60 border-l-4 border-l-gold-500' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900">{p.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                          {isStudent
                            ? `Coach: ${coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : '—'}`
                            : `Student: ${stu?.full_name ?? '—'}`}
                          {p.due_date ? ` · Due ${formatDate(p.due_date)}` : ''}
                        </p>
                      </div>
                      <StatusBadge
                        label={STATUS_LABELS[p.status]}
                        tone={
                          p.status === 'solved'
                            ? 'green'
                            : p.status === 'needs_review'
                              ? 'blue'
                              : 'amber'
                        }
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {p.solution_moves.length} move{p.solution_moves.length === 1 ? '' : 's'} ·{' '}
                      {p.attempts} attempt{p.attempts === 1 ? '' : 's'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Assign PGN Puzzle Modal */}
      <Modal
        open={showAssignModal}
        onClose={() => {
          if (!assigning) setShowAssignModal(false);
        }}
        title="Assign PGN Puzzle"
        subtitle="Upload a .pgn file or paste PGN text to assign interactive puzzles to a student."
        size="lg"
      >
        <form onSubmit={(e) => void handleAssignSubmit(e)} className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="hwp-student" className="label-text">
                Select Student *
              </label>
              <select
                id="hwp-student"
                required
                value={assignStudentId}
                onChange={(e) => setAssignStudentId(e.target.value)}
                className="input-field"
              >
                <option value="">Choose a student…</option>
                {assignableStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="hwp-due" className="label-text">
                Due Date (Optional)
              </label>
              <input
                id="hwp-due"
                type="date"
                value={assignDueDate}
                onChange={(e) => setAssignDueDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="hwp-title" className="label-text">
                Puzzle Title (Optional)
              </label>
              <input
                id="hwp-title"
                type="text"
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="Defaults to PGN [Event] / [Title] header"
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="hwp-hint" className="label-text">
                Hint / Coach Notes (Optional)
              </label>
              <input
                id="hwp-hint"
                type="text"
                value={assignHint}
                onChange={(e) => setAssignHint(e.target.value)}
                placeholder="e.g., Look for a forcing back-rank check"
                className="input-field"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="hwp-pgn" className="label-text mb-0">
                PGN Text or Upload .pgn File *
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5 text-gold-600" />
                Upload .pgn File
                <input
                  type="file"
                  accept=".pgn,.txt"
                  onChange={handlePgnFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              id="hwp-pgn"
              rows={6}
              value={pgnText}
              onChange={(e) => {
                setPgnText(e.target.value);
                if (assignError) setAssignError(null);
              }}
              placeholder={SAMPLE_PGN_PLACEHOLDER}
              className="input-field font-mono text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Supports single or multi-game PGNs with custom <code>[FEN]</code> headers.
              </span>
              <button
                type="button"
                onClick={() => runParse(pgnText)}
                className="btn-secondary py-1 px-3 text-xs"
              >
                Preview / Parse PGN
              </button>
            </div>
          </div>

          {parseErrors.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 space-y-1">
              {parseErrors.map((err, i) => (
                <p key={i}>• {err}</p>
              ))}
            </div>
          )}

          {parsedDrafts.length > 0 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between bg-slate-50 px-3.5 py-2 border-b border-slate-200">
                <span className="font-semibold text-navy-900">
                  Parsed Puzzles ({selectedDraftIndices.length} of {parsedDrafts.length} selected)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDraftIndices(
                      selectedDraftIndices.length === parsedDrafts.length
                        ? []
                        : parsedDrafts.map((_, i) => i),
                    )
                  }
                  className="text-[11px] font-semibold text-gold-700 hover:underline"
                >
                  {selectedDraftIndices.length === parsedDrafts.length
                    ? 'Deselect All'
                    : 'Select All'}
                </button>
              </div>
              <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                {parsedDrafts.map((draft, idx) => (
                  <label
                    key={`${draft.title}-${idx}`}
                    className="flex cursor-pointer items-start gap-3 px-3.5 py-2.5 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedDraftIndices.includes(idx)}
                      onChange={() => toggleDraftSelection(idx)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-gold-500"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-navy-900">{draft.title}</p>
                      <p className="truncate font-mono text-[10px] text-slate-500">
                        {draft.solution_moves.join(' ')}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}

          {assignError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{assignError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={assigning}
              onClick={() => setShowAssignModal(false)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={assigning} className="btn-gold">
              {assigning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Assigning…
                </>
              ) : (
                <>
                  <PuzzleIcon className="h-4 w-4" />
                  Assign{' '}
                  {selectedDraftIndices.length > 0 ? `${selectedDraftIndices.length} ` : ''}
                  Puzzle{selectedDraftIndices.length === 1 ? '' : 's'}
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

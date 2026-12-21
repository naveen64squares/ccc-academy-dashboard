import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderOpen,
  MessageSquare,
  Puzzle as PuzzleIcon,
  Swords,
  Upload,
} from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { HomeworkPuzzlesPanel } from '../components/HomeworkPuzzlesPanel';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, HOMEWORK_STATUS_LABELS } from '../lib/format';
import type { HomeworkStatus, HomeworkSubmission } from '../types/database';

const MAX_FILE_SIZE_MB = 100;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const DRIVE_SUBMISSION_FOLDER = 'https://drive.google.com/drive/folders/ccc-academy-homework';

export function HomeworkPage() {
  const { user } = useAuth();
  const { homework, homeworkPuzzles, students, coaches, submitHomework, reviewHomework } =
    useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const isCoach = user?.role === 'coach';
  const isStudent = user?.role === 'student';
  const coachId = user?.linked_coach_id ?? null;
  const studentId = user?.linked_student_id ?? null;

  const [activeTab, setActiveTab] = useState<'submissions' | 'puzzles'>('submissions');

  const scopedHomework = isAdmin
    ? homework
    : isCoach
      ? coachId
        ? homework.filter((h) => {
            if (h.coach_id === coachId) return true;
            const stu = students.find((s) => s.id === h.student_id);
            return stu?.assigned_coach_id === coachId;
          })
        : []
      : studentId
        ? homework.filter((h) => h.student_id === studentId)
        : [];

  const scopedPuzzlesCount = isAdmin
    ? homeworkPuzzles.length
    : isCoach
      ? coachId
        ? homeworkPuzzles.filter((p) => {
            if (p.coach_id === coachId) return true;
            const stu = students.find((s) => s.id === p.student_id);
            return stu?.assigned_coach_id === coachId;
          }).length
        : 0
      : studentId
        ? homeworkPuzzles.filter((p) => p.student_id === studentId).length
        : 0;

  const [statusFilter, setStatusFilter] = useState<'all' | HomeworkStatus>('all');
  const visibleHomework = scopedHomework.filter(
    (h) => statusFilter === 'all' || h.status === statusFilter,
  );

  const [showSubmit, setShowSubmit] = useState(false);
  const [reviewing, setReviewing] = useState<HomeworkSubmission | null>(null);
  const [feedback, setFeedback] = useState('');
  const [reviewStatus, setReviewStatus] = useState<HomeworkStatus>('reviewed');
  const [fileError, setFileError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [uploadForm, setUploadForm] = useState({
    title: '',
    drive_file_url: '',
    drive_file_name: '',
    file_size_mb: '',
    lichess_url: '',
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const sizeMb = Number((file.size / (1024 * 1024)).toFixed(2));
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setFileError(
        `"${file.name}" is ${sizeMb} MB, which exceeds the 100 MB Google Drive homework limit. Please compress the video/PDF or share a direct Drive link.`,
      );
      setUploadForm((prev) => ({
        ...prev,
        drive_file_name: '',
        file_size_mb: '',
      }));
      return;
    }

    setUploadForm((prev) => ({
      ...prev,
      drive_file_name: file.name,
      file_size_mb: String(Math.max(sizeMb, 0.01)),
      drive_file_url:
        prev.drive_file_url ||
        `${DRIVE_SUBMISSION_FOLDER}/${encodeURIComponent(file.name)}`,
    }));
  };

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    const numericSize = Number(uploadForm.file_size_mb) || 0;
    if (numericSize > MAX_FILE_SIZE_MB) {
      setFileError(`File size must be ${MAX_FILE_SIZE_MB} MB or smaller.`);
      return;
    }
    if (!studentId) return;
    const stu = students.find((s) => s.id === studentId);
    submitHomework({
      student_id: studentId,
      coach_id: stu?.assigned_coach_id ?? null,
      title: uploadForm.title.trim(),
      drive_file_url: uploadForm.drive_file_url.trim() || DRIVE_SUBMISSION_FOLDER,
      drive_file_name: uploadForm.drive_file_name.trim() || 'homework_attachment',
      file_size_mb: numericSize || 0.5,
      lichess_url: uploadForm.lichess_url.trim() || null,
    });
    setShowSubmit(false);
    setFileError(null);
    setUploadForm({
      title: '',
      drive_file_url: '',
      drive_file_name: '',
      file_size_mb: '',
      lichess_url: '',
    });
    setToast('Homework submitted to your coach review queue!');
    setTimeout(() => setToast(null), 4000);
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    reviewHomework(reviewing.id, reviewStatus, feedback.trim());
    setReviewing(null);
    setToast(`Updated review status to ${HOMEWORK_STATUS_LABELS[reviewStatus]}.`);
    setTimeout(() => setToast(null), 3500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">
            {activeTab === 'submissions' ? 'Homework Submissions' : 'Assigned PGN Puzzles'}
          </h2>
          <p className="text-sm text-slate-500">
            {activeTab === 'submissions'
              ? 'Attach PGN, PDF, image, or video files up to 100 MB via Google Drive, plus optional Lichess study links.'
              : 'Assign interactive PGN chess puzzles per student and track completion right on the board.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('submissions')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'submissions'
                  ? 'bg-navy-900 text-gold-300'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Submissions ({scopedHomework.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('puzzles')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'puzzles'
                  ? 'bg-navy-900 text-gold-300'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <PuzzleIcon className="h-3.5 w-3.5" />
              Assigned PGN Puzzles ({scopedPuzzlesCount})
            </button>
          </div>
          {activeTab === 'submissions' && (
            <>
              <a
                href={DRIVE_SUBMISSION_FOLDER}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary text-xs"
              >
                <FolderOpen className="h-4 w-4 text-gold-600" />
                Drive Folder
              </a>
              {isStudent && (
                <button type="button" onClick={() => setShowSubmit(true)} className="btn-gold">
                  <Upload className="h-4 w-4" />
                  Submit Homework
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {activeTab === 'puzzles' ? (
        <HomeworkPuzzlesPanel />
      ) : (
        <>
      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {/* Status Queue Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'pending_review', 'reviewed', 'needs_revision'] as const).map((st) => {
          const count =
            st === 'all'
              ? scopedHomework.length
              : scopedHomework.filter((h) => h.status === st).length;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ring-inset transition-colors ${
                statusFilter === st
                  ? 'bg-navy-900 text-gold-300 ring-navy-900'
                  : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {st === 'all' ? 'All Submissions' : HOMEWORK_STATUS_LABELS[st]} ({count})
            </button>
          );
        })}
      </div>

      {visibleHomework.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No homework submissions here"
          description="Submitted PGN games, PDFs, images, and videos (up to 100 MB) will appear in this queue."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleHomework.map((hw) => {
            const stu = students.find((s) => s.id === hw.student_id);
            const coach = coaches.find((c) => c.id === hw.coach_id);
            return (
              <div key={hw.id} className="card p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-navy-900">{hw.title}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {stu?.full_name ?? 'Student'} · Coach:{' '}
                        {coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : '—'}
                      </p>
                    </div>
                    <StatusBadge
                      label={HOMEWORK_STATUS_LABELS[hw.status]}
                      tone={
                        hw.status === 'reviewed'
                          ? 'green'
                          : hw.status === 'needs_revision'
                            ? 'red'
                            : 'amber'
                      }
                      dot
                    />
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2.5 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 shrink-0 text-gold-600" />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-navy-900">{hw.drive_file_name}</p>
                        <p className="text-[11px] text-slate-400">
                          {hw.file_size_mb} MB / 100 MB max · {formatDateTime(hw.submitted_at)}
                        </p>
                      </div>
                    </div>
                    <a
                      href={hw.drive_file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-gold-700 hover:underline"
                    >
                      Drive
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  {hw.lichess_url && (
                    <a
                      href={hw.lichess_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 transition-colors hover:bg-slate-50"
                    >
                      <Swords className="h-3.5 w-3.5 text-gold-600" />
                      Open Lichess Game / Study
                      <ExternalLink className="h-3 w-3 text-slate-400" />
                    </a>
                  )}

                  {hw.coach_feedback && (
                    <div className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50/60 p-3 text-xs text-emerald-900">
                      <p className="font-semibold flex items-center gap-1.5 mb-1">
                        <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                        Coach Feedback
                      </p>
                      <p className="leading-relaxed">{hw.coach_feedback}</p>
                    </div>
                  )}
                </div>

                {(isAdmin || isCoach) && (
                  <div className="border-t border-slate-100 pt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewing(hw);
                        setReviewStatus(hw.status === 'pending_review' ? 'reviewed' : hw.status);
                        setFeedback(hw.coach_feedback ?? '');
                      }}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {hw.status === 'pending_review' ? 'Review & Give Feedback' : 'Edit Feedback'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Student Upload Modal (100 MB Validation + Drive + Optional Lichess) */}
      <Modal
        open={showSubmit}
        onClose={() => {
          setShowSubmit(false);
          setFileError(null);
        }}
        title="Submit Homework (Max 100 MB)"
        subtitle="Attach a PGN, PDF, image, or video file to upload to Google Drive, plus optional Lichess link."
        size="lg"
      >
        <form onSubmit={handleUpload} className="space-y-4">
          <div>
            <label className="label-text">Assignment Title</label>
            <input
              required
              value={uploadForm.title}
              onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
              className="input-field"
              placeholder="e.g. Sicilian Najdorf Tactics Set 14"
            />
          </div>

          {/* File Attachment Drop Area with 100 MB Validation */}
          <div>
            <label className="label-text">Attach File (PGN, PDF, Image, or Video · Max 100 MB)</label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition-colors hover:border-gold-400 hover:bg-gold-50/40">
              <Upload className="h-6 w-6 text-gold-600" />
              <span className="mt-2 text-xs font-semibold text-navy-900">
                Click to select a file from your device
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500">
                Supported: .pgn, .pdf, .png, .jpg, .mp4, .mov — Maximum size 100 MB
              </span>
              <input
                type="file"
                accept=".pgn,.pdf,image/*,video/*"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {fileError && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{fileError}</span>
              </div>
            )}

            {uploadForm.drive_file_name && !fileError && (
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <span className="inline-flex items-center gap-1.5 font-medium truncate">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  {uploadForm.drive_file_name} ({uploadForm.file_size_mb} MB) — Ready for Google Drive
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="label-text">Google Drive File / Folder Link</label>
            <input
              required
              type="url"
              value={uploadForm.drive_file_url}
              onChange={(e) => setUploadForm({ ...uploadForm, drive_file_url: e.target.value })}
              className="input-field"
              placeholder="https://drive.google.com/file/d/..."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">File Name</label>
              <input
                required
                value={uploadForm.drive_file_name}
                onChange={(e) => setUploadForm({ ...uploadForm, drive_file_name: e.target.value })}
                className="input-field"
                placeholder="Najdorf_Set14.pgn"
              />
            </div>
            <div>
              <label className="label-text">File Size (MB, max 100)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={MAX_FILE_SIZE_MB}
                value={uploadForm.file_size_mb}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setFileError(
                    val > MAX_FILE_SIZE_MB
                      ? `File size (${val} MB) exceeds the 100 MB limit.`
                      : null,
                  );
                  setUploadForm({ ...uploadForm, file_size_mb: e.target.value });
                }}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="label-text">Lichess Game / Study URL (Optional)</label>
            <input
              type="url"
              value={uploadForm.lichess_url}
              onChange={(e) => setUploadForm({ ...uploadForm, lichess_url: e.target.value })}
              className="input-field"
              placeholder="https://lichess.org/study/..."
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setShowSubmit(false);
                setFileError(null);
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={Boolean(fileError)} className="btn-gold">
              Submit Homework
            </button>
          </div>
        </form>
      </Modal>

      {/* Coach Review Modal */}
      <Modal
        open={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        title="Review Submission"
        subtitle={reviewing?.title ?? ''}
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4">
          <div>
            <label className="label-text">Review Status</label>
            <select
              value={reviewStatus}
              onChange={(e) => setReviewStatus(e.target.value as HomeworkStatus)}
              className="input-field"
            >
              {Object.entries(HOMEWORK_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Coach Feedback</label>
            <textarea
              required
              rows={4}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              className="input-field"
              placeholder="Write tactical observations, improvements, or next drill instructions…"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setReviewing(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Publish Feedback
            </button>
          </div>
        </form>
      </Modal>
        </>
      )}
    </div>
  );
}

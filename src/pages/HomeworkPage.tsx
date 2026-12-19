import { useState } from 'react';
import { BookOpen, ExternalLink, FileText, MessageSquare, Upload } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { formatDateTime, HOMEWORK_STATUS_LABELS } from '../lib/format';
import type { HomeworkStatus, HomeworkSubmission } from '../types/database';

export function HomeworkPage() {
  const { user } = useAuth();
  const { homework, students, coaches, submitHomework, reviewHomework } = useAcademyData();

  const isAdmin = user?.role === 'master_admin';
  const isCoach = user?.role === 'coach';
  const isStudent = user?.role === 'student';
  const coachId = user?.linked_coach_id ?? 'coach-1';
  const studentId = user?.linked_student_id ?? 'stu-1';

  const visibleHomework = isAdmin
    ? homework
    : isCoach
      ? homework.filter((h) => h.coach_id === coachId)
      : homework.filter((h) => h.student_id === studentId);

  const [showSubmit, setShowSubmit] = useState(false);
  const [reviewing, setReviewing] = useState<HomeworkSubmission | null>(null);
  const [feedback, setFeedback] = useState('');
  const [reviewStatus, setReviewStatus] = useState<HomeworkStatus>('reviewed');

  const [uploadForm, setUploadForm] = useState({
    title: '',
    drive_file_url: '',
    drive_file_name: '',
    file_size_mb: '0.8',
  });

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === studentId);
    submitHomework({
      student_id: studentId,
      coach_id: stu?.assigned_coach_id ?? 'coach-1',
      title: uploadForm.title.trim(),
      drive_file_url: uploadForm.drive_file_url.trim(),
      drive_file_name: uploadForm.drive_file_name.trim(),
      file_size_mb: Number(uploadForm.file_size_mb) || 0.5,
    });
    setShowSubmit(false);
    setUploadForm({ title: '', drive_file_url: '', drive_file_name: '', file_size_mb: '0.8' });
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    reviewHomework(reviewing.id, reviewStatus, feedback.trim());
    setReviewing(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Homework Submissions</h2>
          <p className="text-sm text-slate-500">
            PGN games and PDF worksheets linked via Google Drive with structured coach feedback.
          </p>
        </div>
        {isStudent && (
          <button type="button" onClick={() => setShowSubmit(true)} className="btn-gold">
            <Upload className="h-4 w-4" />
            Submit Homework
          </button>
        )}
      </div>

      {visibleHomework.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No homework submissions yet"
          description="Submitted PGN games and annotated PDFs will appear here for review."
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
                          {hw.file_size_mb} MB · {formatDateTime(hw.submitted_at)}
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

      {/* Student upload modal */}
      <Modal
        open={showSubmit}
        onClose={() => setShowSubmit(false)}
        title="Submit Homework"
        subtitle="Paste the shareable Google Drive link to your PGN or PDF worksheet."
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
          <div>
            <label className="label-text">Google Drive URL</label>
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
              <label className="label-text">File Size (MB)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={uploadForm.file_size_mb}
                onChange={(e) => setUploadForm({ ...uploadForm, file_size_mb: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowSubmit(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Submit for Review
            </button>
          </div>
        </form>
      </Modal>

      {/* Coach review modal */}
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
    </div>
  );
}

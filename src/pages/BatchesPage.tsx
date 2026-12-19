import { useState } from 'react';
import { CalendarClock, Clock, ExternalLink, Plus, Users } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { useAuth } from '../context/AuthContext';
import { CLASS_TYPE_LABELS } from '../lib/format';
import type { ClassType } from '../types/database';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function BatchesPage() {
  const { user } = useAuth();
  const { batches, coaches, students, addBatch } = useAcademyData();
  const [showAdd, setShowAdd] = useState(false);

  const isAdmin = user?.role === 'master_admin';
  const coachId = user?.linked_coach_id ?? 'coach-1';
  const studentId = user?.linked_student_id ?? 'stu-1';
  const currentStudent = students.find((s) => s.id === studentId);

  const visibleBatches = isAdmin
    ? batches
    : user?.role === 'coach'
      ? batches.filter((b) => b.coach_id === coachId)
      : batches.filter((b) => b.id === currentStudent?.primary_batch_id);

  const [form, setForm] = useState({
    name: '',
    class_type: 'small_group' as ClassType,
    coach_id: coaches[0]?.id ?? '',
    schedule_days: ['Tue', 'Thu'] as string[],
    schedule_time_ist: '19:00 - 20:00 IST',
    max_students: '8',
    meeting_link: '',
  });

  const toggleDay = (day: string) => {
    setForm((prev) => ({
      ...prev,
      schedule_days: prev.schedule_days.includes(day)
        ? prev.schedule_days.filter((d) => d !== day)
        : [...prev.schedule_days, day],
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addBatch({
      name: form.name.trim(),
      class_type: form.class_type,
      coach_id: form.coach_id || null,
      schedule_days: form.schedule_days.length > 0 ? form.schedule_days : ['Sat'],
      schedule_time_ist: form.schedule_time_ist.trim(),
      max_students: Number(form.max_students) || 8,
      meeting_link: form.meeting_link.trim() || null,
      active: true,
    });
    setShowAdd(false);
    setForm((prev) => ({ ...prev, name: '', meeting_link: '' }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Batches &amp; Weekly Schedule</h2>
          <p className="text-sm text-slate-500">
            All batch times standardized in IST for global timezone coordination.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setShowAdd(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Create Batch
          </button>
        )}
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {visibleBatches.map((batch) => {
          const coach = coaches.find((c) => c.id === batch.coach_id);
          const pct = Math.min(100, Math.round((batch.enrolled_count / batch.max_students) * 100));
          return (
            <div key={batch.id} className="card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <StatusBadge label={CLASS_TYPE_LABELS[batch.class_type]} tone="gold" />
                  <StatusBadge label={batch.active ? 'Running' : 'Paused'} tone={batch.active ? 'green' : 'slate'} dot />
                </div>

                <h3 className="mt-3 text-base font-bold text-navy-900">{batch.name}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Coach: {coach ? `${coach.title ? coach.title + ' ' : ''}${coach.name}` : 'Unassigned'}
                </p>

                <div className="mt-4 space-y-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-gold-600 shrink-0" />
                    <div className="flex flex-wrap gap-1">
                      {batch.schedule_days.map((d) => (
                        <span
                          key={d}
                          className="rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-navy-900 ring-1 ring-slate-200"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-gold-600 shrink-0" />
                    <span className="font-medium">{batch.schedule_time_ist}</span>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {batch.enrolled_count} / {batch.max_students} enrolled
                    </span>
                    <span>{pct}% full</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pct >= 90 ? 'bg-amber-500' : 'bg-navy-900'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
                {batch.meeting_link ? (
                  <a
                    href={batch.meeting_link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold-700 hover:underline"
                  >
                    Open Meeting Link
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">No meeting link</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Create New Batch"
        subtitle="Configure schedule days, IST time slot, and capacity."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label-text">Batch Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
              placeholder="e.g. Weekend Rooks Intermediate"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Class Type</label>
              <select
                value={form.class_type}
                onChange={(e) => setForm({ ...form, class_type: e.target.value as ClassType })}
                className="input-field"
              >
                {Object.entries(CLASS_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Coach</label>
              <select
                value={form.coach_id}
                onChange={(e) => setForm({ ...form, coach_id: e.target.value })}
                className="input-field"
              >
                {coaches.filter((c) => c.active).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title ? `${c.title} ` : ''}
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label-text">Schedule Days</label>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ring-1 ${
                    form.schedule_days.includes(day)
                      ? 'bg-navy-900 text-gold-300 ring-navy-900'
                      : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {day}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label-text">Time (IST)</label>
              <input
                required
                value={form.schedule_time_ist}
                onChange={(e) => setForm({ ...form, schedule_time_ist: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="label-text">Max Students</label>
              <input
                required
                type="number"
                min="1"
                value={form.max_students}
                onChange={(e) => setForm({ ...form, max_students: e.target.value })}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Meeting Link (Optional)</label>
            <input
              type="url"
              value={form.meeting_link}
              onChange={(e) => setForm({ ...form, meeting_link: e.target.value })}
              className="input-field"
              placeholder="https://meet.google.com/..."
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Create Batch
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import { useState } from 'react';
import { Award, Globe2, Mail, Plus, ShieldCheck } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { formatCurrency, formatInitials } from '../lib/format';
import type { CurrencyCode, RateType } from '../types/database';

export function CoachesPage() {
  const { coaches, students, batches, addCoach, toggleCoachActive } = useAcademyData();
  const [showAdd, setShowAdd] = useState(false);

  const [form, setForm] = useState({
    name: '',
    title: 'FM',
    email: '',
    phone: '',
    fide_rating: '2150',
    specialization: 'Tactics & Endgame Foundations',
    timezone: 'Asia/Kolkata',
    rate_type: 'monthly' as RateType,
    hourly_or_monthly_rate: '50000',
    currency: 'INR' as CurrencyCode,
    max_students: '24',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addCoach({
      name: form.name.trim(),
      title: form.title.trim() || null,
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      fide_rating: Number(form.fide_rating) || null,
      specialization: form.specialization.trim(),
      timezone: form.timezone,
      rate_type: form.rate_type,
      hourly_or_monthly_rate: Number(form.hourly_or_monthly_rate) || 0,
      currency: form.currency,
      max_students: Number(form.max_students) || 20,
      active: true,
    });
    setShowAdd(false);
    setForm((prev) => ({ ...prev, name: '', email: '', phone: '' }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Coaches Directory</h2>
          <p className="text-sm text-slate-500">
            {coaches.filter((c) => c.active).length} active coaches shown · Scalable to 15+ titled instructors.
          </p>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="btn-gold">
          <Plus className="h-4 w-4" />
          Add Coach
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {coaches.map((coach) => {
          const assignedCount = students.filter((s) => s.assigned_coach_id === coach.id).length;
          const batchCount = batches.filter((b) => b.coach_id === coach.id).length;
          const utilization = Math.min(100, Math.round((assignedCount / coach.max_students) * 100));

          return (
            <div key={coach.id} className="card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-sm font-bold text-gold-400">
                      {formatInitials(coach.name)}
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-navy-900">
                        {coach.title ? `${coach.title} ` : ''}
                        {coach.name}
                      </h3>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Award className="h-3.5 w-3.5 text-gold-600" />
                        FIDE {coach.fide_rating ?? '—'}
                      </p>
                    </div>
                  </div>
                  <StatusBadge
                    label={coach.active ? 'Active' : 'Inactive'}
                    tone={coach.active ? 'green' : 'slate'}
                    dot
                  />
                </div>

                <p className="mt-3 text-xs text-slate-600 leading-relaxed">{coach.specialization}</p>

                <div className="mt-4 space-y-1.5 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-slate-400" />
                    <span className="truncate">{coach.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Globe2 className="h-3.5 w-3.5 text-slate-400" />
                    <span>{coach.timezone}</span>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
                    <span>
                      Roster Load: {assignedCount}/{coach.max_students} students ({batchCount} batches)
                    </span>
                    <span>{utilization}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gold-500"
                      style={{ width: `${Math.max(utilization, assignedCount > 0 ? 8 : 0)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
                <div>
                  <span className="text-slate-400">Rate: </span>
                  <span className="font-semibold text-navy-900">
                    {formatCurrency(coach.hourly_or_monthly_rate, coach.currency)}
                    {coach.rate_type === 'hourly' ? '/hr' : '/mo'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleCoachActive(coach.id)}
                  className="inline-flex items-center gap-1 font-semibold text-navy-700 hover:text-gold-700"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {coach.active ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add New Coach"
        subtitle="Onboard an instructor and configure compensation terms."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-text">Coach Full Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
              placeholder="e.g. Anandha Krishnan"
            />
          </div>
          <div>
            <label className="label-text">Title</label>
            <select
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="input-field"
            >
              <option value="GM">GM</option>
              <option value="IM">IM</option>
              <option value="WGM">WGM</option>
              <option value="WIM">WIM</option>
              <option value="FM">FM</option>
              <option value="WFM">WFM</option>
              <option value="CM">CM</option>
              <option value="FIDE Trainer">FIDE Trainer</option>
              <option value="National Instructor">National Instructor</option>
            </select>
          </div>
          <div>
            <label className="label-text">Email</label>
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">FIDE Rating</label>
            <input
              type="number"
              value={form.fide_rating}
              onChange={(e) => setForm({ ...form, fide_rating: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label-text">Specialization</label>
            <input
              required
              value={form.specialization}
              onChange={(e) => setForm({ ...form, specialization: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Rate Model</label>
            <select
              value={form.rate_type}
              onChange={(e) => setForm({ ...form, rate_type: e.target.value as RateType })}
              className="input-field"
            >
              <option value="monthly">Monthly Retainer</option>
              <option value="hourly">Hourly Rate</option>
            </select>
          </div>
          <div>
            <label className="label-text">Amount ({form.currency})</label>
            <input
              required
              type="number"
              min="0"
              value={form.hourly_or_monthly_rate}
              onChange={(e) => setForm({ ...form, hourly_or_monthly_rate: e.target.value })}
              className="input-field"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Save Coach
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

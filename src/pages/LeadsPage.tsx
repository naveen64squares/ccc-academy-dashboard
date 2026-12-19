import { useState } from 'react';
import { Calendar, Globe2, Kanban, List, Plus } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import {
  formatDateTime,
  LEAD_STAGE_LABELS,
  LEAD_STAGES,
  TIMEZONE_OFFSETS,
} from '../lib/format';
import type { LeadStage } from '../types/database';

const STAGE_TONES: Record<LeadStage, 'blue' | 'indigo' | 'gold' | 'teal' | 'green' | 'slate'> = {
  new: 'blue',
  contacted: 'indigo',
  trial_scheduled: 'gold',
  trial_completed: 'teal',
  enrolled: 'green',
  lost: 'slate',
};

export function LeadsPage() {
  const { leads, coaches, addLead, updateLeadStage } = useAcademyData();
  const [view, setView] = useState<'pipeline' | 'table'>('pipeline');
  const [showAdd, setShowAdd] = useState(false);

  const [form, setForm] = useState({
    parent_name: '',
    student_name: '',
    student_age: '9',
    phone: '',
    email: '',
    country: 'India',
    timezone: 'Asia/Kolkata',
    source: 'Website Form',
    stage: 'new' as LeadStage,
    assigned_coach_id: '',
    notes: '',
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addLead({
      parent_name: form.parent_name.trim(),
      student_name: form.student_name.trim(),
      student_age: Number(form.student_age) || null,
      phone: form.phone.trim(),
      email: form.email.trim(),
      country: form.country,
      timezone: form.timezone,
      source: form.source,
      stage: form.stage,
      assigned_coach_id: form.assigned_coach_id || null,
      notes: form.notes.trim() || null,
    });
    setShowAdd(false);
    setForm((prev) => ({
      ...prev,
      parent_name: '',
      student_name: '',
      phone: '',
      email: '',
      notes: '',
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">Leads &amp; Trial CRM</h2>
          <p className="text-sm text-slate-500">
            Track global parent inquiries from first contact through trial class and enrollment.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setView('pipeline')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                view === 'pipeline' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Pipeline
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                view === 'table' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
          </div>
          <button type="button" onClick={() => setShowAdd(true)} className="btn-gold">
            <Plus className="h-4 w-4" />
            Add Lead
          </button>
        </div>
      </div>

      {view === 'pipeline' ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {LEAD_STAGES.map((stage) => {
            const stageLeads = leads.filter((l) => l.stage === stage);
            return (
              <div key={stage} className="rounded-xl border border-slate-200 bg-slate-100/70 p-3.5">
                <div className="flex items-center justify-between mb-3 px-1">
                  <StatusBadge label={LEAD_STAGE_LABELS[stage]} tone={STAGE_TONES[stage]} dot />
                  <span className="text-xs font-bold text-slate-600">{stageLeads.length}</span>
                </div>

                <div className="space-y-3">
                  {stageLeads.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 py-6 text-center text-xs text-slate-400">
                      No leads in stage
                    </div>
                  ) : (
                    stageLeads.map((lead) => {
                      const coach = coaches.find((c) => c.id === lead.assigned_coach_id);
                      return (
                        <div key={lead.id} className="card p-3.5 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-navy-900">
                                {lead.student_name}
                                {lead.student_age ? `, ${lead.student_age}y` : ''}
                              </p>
                              <p className="text-[11px] text-slate-500">Parent: {lead.parent_name}</p>
                            </div>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {lead.source}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            <Globe2 className="h-3 w-3 shrink-0" />
                            <span>
                              {lead.country} · {TIMEZONE_OFFSETS[lead.timezone] ?? lead.timezone}
                            </span>
                          </div>

                          {lead.trial_date && (
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-gold-800 bg-gold-50 rounded px-2 py-1">
                              <Calendar className="h-3 w-3 shrink-0" />
                              Trial: {formatDateTime(lead.trial_date)}
                            </div>
                          )}

                          {lead.notes && (
                            <p className="text-[11px] text-slate-600 line-clamp-2">{lead.notes}</p>
                          )}

                          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                            <span className="text-[11px] text-slate-400 truncate">
                              {coach ? `${coach.title ?? ''} ${coach.name}` : 'Unassigned'}
                            </span>
                            <select
                              aria-label={`Move stage for ${lead.student_name}`}
                              value={lead.stage}
                              onChange={(e) => updateLeadStage(lead.id, e.target.value as LeadStage)}
                              className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-navy-900 focus:border-gold-500 focus:outline-none"
                            >
                              {LEAD_STAGES.map((st) => (
                                <option key={st} value={st}>
                                  {LEAD_STAGE_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Student / Parent</th>
                  <th className="px-4 py-3.5">Contact</th>
                  <th className="px-4 py-3.5">Region</th>
                  <th className="px-4 py-3.5">Source</th>
                  <th className="px-4 py-3.5">Trial Date</th>
                  <th className="px-5 py-3.5">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-navy-900">{lead.student_name}</div>
                      <div className="text-xs text-slate-500">{lead.parent_name}</div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      <div>{lead.phone}</div>
                      <div className="text-slate-400">{lead.email}</div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {lead.country}
                      <div className="text-[11px] text-slate-400">{lead.timezone}</div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">{lead.source}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {formatDateTime(lead.trial_date)}
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        value={lead.stage}
                        onChange={(e) => updateLeadStage(lead.id, e.target.value as LeadStage)}
                        className="input-field py-1 text-xs w-auto"
                      >
                        {LEAD_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {LEAD_STAGE_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add New Inquiry Lead"
        subtitle="Capture a prospective family for trial scheduling and follow-up."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-text">Parent Name</label>
            <input
              required
              value={form.parent_name}
              onChange={(e) => setForm({ ...form, parent_name: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Student Name</label>
            <input
              required
              value={form.student_name}
              onChange={(e) => setForm({ ...form, student_name: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Phone / WhatsApp</label>
            <input
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="input-field"
            />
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
            <label className="label-text">Country</label>
            <input
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="label-text">Timezone</label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="input-field"
            >
              {Object.keys(TIMEZONE_OFFSETS).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Lead Source</label>
            <select
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              className="input-field"
            >
              <option>Website Form</option>
              <option>Google Search</option>
              <option>Instagram</option>
              <option>Parent Referral</option>
              <option>YouTube</option>
              <option>Tournament Stall</option>
            </select>
          </div>
          <div>
            <label className="label-text">Assign Trial Coach</label>
            <select
              value={form.assigned_coach_id}
              onChange={(e) => setForm({ ...form, assigned_coach_id: e.target.value })}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {coaches.filter((c) => c.active).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title ? `${c.title} ` : ''}
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label-text">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="input-field"
              placeholder="Playing experience, preferred slot, or special requests…"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-gold">
              Create Lead
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Globe2,
  GripVertical,
  Kanban,
  List,
  MessageCircle,
  Phone,
  Plus,
  Search,
  UserPlus,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import {
  buildLeadWhatsAppUrl,
  buildTelUrl,
  CLASS_TYPE_PRICING,
  formatDateTime,
  LEAD_STAGE_LABELS,
  LEAD_STAGES,
  TIMEZONE_OFFSETS,
} from '../lib/format';
import type { CurrencyCode, Lead, LeadStage } from '../types/database';

const STAGE_TONES: Record<LeadStage, 'blue' | 'indigo' | 'gold' | 'teal' | 'green' | 'slate' | 'amber' | 'red'> = {
  new_lead: 'blue',
  contacted: 'indigo',
  evaluation_scheduled: 'gold',
  evaluation_completed: 'teal',
  trial_done: 'amber',
  quote_sent: 'gold',
  followup_pending: 'red',
  enrolled: 'green',
  lost: 'slate',
};

const SOURCES = ['Website', 'WhatsApp', 'Instagram', 'Referral'];
const COACH_REQUIRED_STAGES: LeadStage[] = ['quote_sent', 'followup_pending', 'enrolled'];

export function LeadsPage() {
  const {
    leads,
    leadsError,
    coaches,
    feePlans,
    addLead,
    updateLeadStage,
    assignLeadCoach,
    convertLeadToStudent,
  } = useAcademyData();

  const [view, setView] = useState<'pipeline' | 'table'>('pipeline');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dropTargetStage, setDropTargetStage] = useState<LeadStage | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [convertingLead, setConvertingLead] = useState<Lead | null>(null);
  const [pendingCoachGate, setPendingCoachGate] = useState<{
    lead: Lead;
    targetStage: LeadStage;
  } | null>(null);
  const [gateCoachId, setGateCoachId] = useState('');
  const [gateError, setGateError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [isSavingLead, setIsSavingLead] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const [form, setForm] = useState({
    parent_name: '',
    student_name: '',
    student_age: '9',
    phone: '',
    email: '',
    country: 'India',
    timezone: 'Asia/Kolkata',
    source: 'Website',
    stage: 'new_lead' as LeadStage,
    assigned_coach_id: '',
    next_followup_at: '',
    notes: '',
  });

  const [convertForm, setConvertForm] = useState({
    fee_plan_id: feePlans[0]?.id ?? '',
    assigned_coach_id: coaches[0]?.id ?? '',
    balance_classes: String(feePlans[0]?.classes_included ?? 8),
  });

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      const matchesQ =
        !q ||
        l.student_name.toLowerCase().includes(q) ||
        l.parent_name.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.country.toLowerCase().includes(q);
      const matchesSource = sourceFilter === 'all' || l.source === sourceFilter;
      return matchesQ && matchesSource;
    });
  }, [leads, search, sourceFilter]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parentName = form.parent_name.trim();
    const studentName = form.student_name.trim();
    const phone = form.phone.trim();

    if (!parentName || !studentName || !phone) {
      setAddError('Please fill in Parent Name, Student Name, and Phone / WhatsApp.');
      return;
    }

    let nextFollowupIso: string | null = null;
    if (form.next_followup_at) {
      const parsed = new Date(form.next_followup_at);
      if (Number.isNaN(parsed.getTime())) {
        setAddError('Please enter a valid Next Follow-Up date and time.');
        return;
      }
      nextFollowupIso = parsed.toISOString();
    }

    setAddError(null);
    setErrorToast(null);
    setIsSavingLead(true);

    const { error } = await addLead({
      parent_name: parentName,
      student_name: studentName,
      student_age: Number(form.student_age) || null,
      phone,
      email: form.email.trim() || null,
      country: form.country.trim() || 'India',
      timezone: form.timezone,
      source: form.source,
      stage: form.stage,
      assigned_coach_id: form.assigned_coach_id || null,
      next_followup_at: nextFollowupIso,
      notes: form.notes.trim() || null,
    });

    setIsSavingLead(false);

    if (error) {
      setAddError(`Failed to save lead: ${error}`);
      setErrorToast(`Failed to save lead: ${error}`);
      return;
    }

    setShowAdd(false);
    setForm((prev) => ({
      ...prev,
      parent_name: '',
      student_name: '',
      phone: '',
      email: '',
      assigned_coach_id: '',
      next_followup_at: '',
      notes: '',
    }));
    setToast(`Added new lead for ${studentName}.`);
    setTimeout(() => setToast(null), 4500);
  };

  const requestStageChange = async (leadId: string, targetStage: LeadStage) => {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) return;

    if (COACH_REQUIRED_STAGES.includes(targetStage) && !lead.assigned_coach_id) {
      setGateCoachId('');
      setGateError(null);
      setPendingCoachGate({ lead, targetStage });
      return;
    }

    setErrorToast(null);
    const { error } = await updateLeadStage(leadId, targetStage);
    if (error) {
      setErrorToast(`Failed to update stage for ${lead.student_name}: ${error}`);
      return;
    }
    if (targetStage === 'enrolled' && !lead.converted_student_id) {
      setToast(
        `${lead.student_name} moved to Stage 8 (Enrolled). Click "Convert to Student" to add them to the roster.`,
      );
      setTimeout(() => setToast(null), 4500);
    }
  };

  const handleConfirmCoachGate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCoachGate) return;
    if (!gateCoachId) {
      setGateError('Please assign a coach before sending the invoice.');
      return;
    }
    const chosen = coaches.find((c) => c.id === gateCoachId);
    setErrorToast(null);
    const { error } = await assignLeadCoach(
      pendingCoachGate.lead.id,
      gateCoachId,
      pendingCoachGate.targetStage,
    );
    if (error) {
      setGateError(`Failed to save coach assignment: ${error}`);
      setErrorToast(`Failed to save coach assignment: ${error}`);
      return;
    }
    setToast(
      `Assigned ${chosen ? `${chosen.title} ${chosen.name}` : 'coach'} and moved ${pendingCoachGate.lead.student_name} to ${LEAD_STAGE_LABELS[pendingCoachGate.targetStage]}.`,
    );
    setTimeout(() => setToast(null), 4500);
    setPendingCoachGate(null);
    setGateCoachId('');
    setGateError(null);
  };

  const openConvertModal = (lead: Lead) => {
    const defaultPlan =
      lead.country !== 'India'
        ? feePlans.find((f) => f.id === 'plan-1on1-usd') ?? feePlans[0]
        : feePlans[0];
    setConvertForm({
      fee_plan_id: defaultPlan?.id ?? '',
      assigned_coach_id: lead.assigned_coach_id ?? coaches[0]?.id ?? '',
      balance_classes: String(defaultPlan?.classes_included ?? 8),
    });
    setConvertingLead(lead);
  };

  const handleConfirmConvert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingLead) return;
    const plan = feePlans.find((p) => p.id === convertForm.fee_plan_id) ?? feePlans[0];
    const currency: CurrencyCode = plan?.currency ?? 'INR';
    const studentEmail =
      convertingLead.email?.trim() ||
      `${convertingLead.student_name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'student'}@coimbatorechesscentre.com`;
    const studentCode = convertLeadToStudent(convertingLead.id, {
      full_name: convertingLead.student_name,
      email: studentEmail,
      phone: convertingLead.phone,
      parent_name: convertingLead.parent_name,
      parent_email: convertingLead.email?.trim() || null,
      parent_phone: convertingLead.phone,
      country: convertingLead.country,
      timezone: convertingLead.timezone,
      currency,
      age: convertingLead.student_age ?? null,
      assigned_coach_id: convertForm.assigned_coach_id || null,
      primary_batch_id: null,
      class_type: plan?.class_type ?? 'one_on_one',
      fee_plan_id: plan?.id ?? null,
      fee_plan: plan?.name ?? 'Custom Plan',
      balance_classes: Number(convertForm.balance_classes) || 8,
      status: 'active',
      joined_at: new Date().toISOString().slice(0, 10),
      notes: `Converted from CRM Lead (${convertingLead.source}). ${convertingLead.notes ?? ''}`.trim(),
    });
    setConvertingLead(null);
    setToast(
      `Converted ${convertingLead.student_name} into an active student (${studentCode}) with +${convertForm.balance_classes} classes!`,
    );
    setTimeout(() => setToast(null), 5000);
  };

  const handleDropOnStage = (stage: LeadStage) => {
    if (draggedLeadId) {
      requestStageChange(draggedLeadId, stage);
    }
    setDraggedLeadId(null);
    setDropTargetStage(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-navy-900">9-Stage Lead Conversion CRM</h2>
          <p className="text-sm text-slate-500">
            Drag and drop leads across stages, contact parents in one click, and convert won leads to students.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setView('pipeline')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                view === 'pipeline' ? 'bg-navy-900 text-gold-300' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Kanban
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
          <button
            type="button"
            onClick={() => {
              setAddError(null);
              setShowAdd(true);
            }}
            className="btn-gold"
          >
            <Plus className="h-4 w-4" />
            Add Lead
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          {toast}
        </div>
      )}

      {(errorToast || leadsError) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
          <span>{errorToast ?? `Failed to load leads from Supabase: ${leadsError}`}</span>
        </div>
      )}

      {/* Search & Source Filter */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, parent, phone, country…"
              className="input-field pl-9"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {['all', ...SOURCES].map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition-colors ${
                  sourceFilter === src
                    ? 'bg-navy-900 text-gold-300 ring-navy-900'
                    : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {src === 'all' ? `All (${leads.length})` : src}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KANBAN VIEW (9-Stage Horizontal Scroll Drag-and-Drop Board) */}
      {view === 'pipeline' ? (
        <div className="overflow-x-auto pb-4 -mx-1 px-1">
          <div className="flex gap-3.5 min-w-max items-start">
            {LEAD_STAGES.map((stage) => {
              const stageLeads = filteredLeads.filter((l) => l.stage === stage);
              const isDropTarget = dropTargetStage === stage;
              return (
                <div
                  key={stage}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropTargetStage(stage);
                  }}
                  onDragLeave={() => {
                    if (dropTargetStage === stage) setDropTargetStage(null);
                  }}
                  onDrop={() => handleDropOnStage(stage)}
                  className={`w-[285px] shrink-0 rounded-xl border p-3 transition-colors ${
                    isDropTarget
                      ? 'border-gold-500 bg-gold-50/70 ring-2 ring-gold-400/40'
                      : 'border-slate-200 bg-slate-100/75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3 px-0.5">
                    <StatusBadge
                      label={LEAD_STAGE_LABELS[stage]}
                      tone={STAGE_TONES[stage]}
                      dot
                      className="text-[11px] truncate max-w-[215px]"
                    />
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                      {stageLeads.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 min-h-[140px]">
                    {stageLeads.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-white/40 py-8 text-center text-[11px] text-slate-400">
                        Drop lead here
                      </div>
                    ) : (
                      stageLeads.map((lead) => {
                        const coach = coaches.find((c) => c.id === lead.assigned_coach_id);
                        return (
                          <div
                            key={lead.id}
                            draggable
                            onDragStart={() => setDraggedLeadId(lead.id)}
                            onDragEnd={() => {
                              setDraggedLeadId(null);
                              setDropTargetStage(null);
                            }}
                            className={`card p-3.5 space-y-2.5 cursor-grab active:cursor-grabbing transition-shadow hover:shadow-card-hover ${
                              draggedLeadId === lead.id ? 'opacity-50 ring-2 ring-gold-400' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <GripVertical className="h-4 w-4 shrink-0 text-slate-300 mt-0.5" />
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-navy-900 truncate">
                                    {lead.student_name}
                                    {lead.student_age ? `, ${lead.student_age}y` : ''}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {lead.parent_name} · {lead.phone}
                                  </p>
                                </div>
                              </div>
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                {lead.source}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                              <Globe2 className="h-3 w-3 shrink-0" />
                              <span className="truncate">
                                {lead.country} · {TIMEZONE_OFFSETS[lead.timezone] ?? lead.timezone}
                              </span>
                            </div>

                            {lead.next_followup_at && (
                              <div className="flex items-center gap-1.5 rounded bg-gold-50 px-2 py-1 text-[11px] font-medium text-gold-800">
                                <Calendar className="h-3 w-3 shrink-0" />
                                Follow-up: {formatDateTime(lead.next_followup_at)}
                              </div>
                            )}

                            {/* One-click WhatsApp & Call */}
                            <div className="flex items-center gap-1.5">
                              <a
                                href={buildLeadWhatsAppUrl(lead.phone, lead.student_name, lead.stage, lead.parent_name)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-emerald-600 px-2 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                WhatsApp
                              </a>
                              <a
                                href={buildTelUrl(lead.phone)}
                                className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-navy-900 transition-colors hover:bg-slate-50"
                              >
                                <Phone className="h-3.5 w-3.5 text-gold-600" />
                                Call
                              </a>
                            </div>

                            {/* One-click Convert to Student on Stage 8 (Enrolled) */}
                            {stage === 'enrolled' &&
                              (lead.converted_student_id ? (
                                <div className="rounded-md bg-emerald-50 px-2.5 py-1.5 text-center text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                                  Converted ✓ {lead.converted_student_id}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openConvertModal(lead)}
                                  className="btn-gold w-full py-1.5 text-xs"
                                >
                                  <UserPlus className="h-3.5 w-3.5" />
                                  Convert to Student
                                </button>
                              ))}

                            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                              <span className="text-[10px] text-slate-400 truncate">
                                {coach ? `${coach.title ?? ''} ${coach.name}` : 'Unassigned'}
                              </span>
                              <select
                                aria-label={`Move stage for ${lead.student_name}`}
                                value={lead.stage}
                                onChange={(e) =>
                                  requestStageChange(lead.id, e.target.value as LeadStage)
                                }
                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-navy-900 max-w-[130px]"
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
        </div>
      ) : (
        /* TABLE VIEW */
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Student / Parent</th>
                  <th className="px-4 py-3.5">Contact</th>
                  <th className="px-4 py-3.5">Region &amp; TZ</th>
                  <th className="px-4 py-3.5">Source / Coach</th>
                  <th className="px-4 py-3.5">Follow-Up</th>
                  <th className="px-4 py-3.5">Stage</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeads.map((lead) => {
                  const coach = coaches.find((c) => c.id === lead.assigned_coach_id);
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-navy-900">{lead.student_name}</div>
                        <div className="text-xs text-slate-500">{lead.parent_name}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <div>{lead.phone}</div>
                        <div className="text-slate-400">{lead.email || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        {lead.country}
                        <div className="text-[11px] text-slate-400">{lead.timezone}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <div className="font-medium text-navy-900">{lead.source}</div>
                        <div className="text-[11px] text-slate-400">
                          {coach ? `${coach.title ?? ''} ${coach.name}` : 'Unassigned'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {formatDateTime(lead.next_followup_at)}
                      </td>
                      <td className="px-4 py-3.5">
                        <select
                          value={lead.stage}
                          onChange={(e) =>
                            requestStageChange(lead.id, e.target.value as LeadStage)
                          }
                          className="input-field py-1 text-xs w-auto max-w-[190px]"
                        >
                          {LEAD_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {LEAD_STAGE_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={buildLeadWhatsAppUrl(lead.phone, lead.student_name, lead.stage, lead.parent_name)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="h-3 w-3" /> WA
                          </a>
                          <a
                            href={buildTelUrl(lead.phone)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
                          >
                            <Phone className="h-3 w-3 text-gold-600" /> Call
                          </a>
                          {lead.stage === 'enrolled' && !lead.converted_student_id && (
                            <button
                              type="button"
                              onClick={() => openConvertModal(lead)}
                              className="inline-flex items-center gap-1 rounded bg-gold-500 px-2 py-1 text-[11px] font-semibold text-navy-950 hover:bg-gold-400"
                            >
                              <UserPlus className="h-3 w-3" /> Convert
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Convert to Student Modal */}
      <Modal
        open={Boolean(convertingLead)}
        onClose={() => setConvertingLead(null)}
        title={`Convert ${convertingLead?.student_name ?? ''} to Student`}
        subtitle="Creates an active student record in the roster and assigns their starting class balance."
      >
        {convertingLead && (
          <form onSubmit={handleConfirmConvert} className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
              <p>
                <strong className="text-navy-900">Parent:</strong> {convertingLead.parent_name} (
                {convertingLead.phone})
              </p>
              <p>
                <strong className="text-navy-900">Region:</strong> {convertingLead.country} ·{' '}
                {convertingLead.timezone}
              </p>
            </div>
            <div>
              <label className="label-text">Fee Plan</label>
              <select
                value={convertForm.fee_plan_id}
                onChange={(e) => {
                  const plan = feePlans.find((f) => f.id === e.target.value);
                  setConvertForm((prev) => ({
                    ...prev,
                    fee_plan_id: e.target.value,
                    balance_classes: String(plan?.classes_included ?? 8),
                  }));
                }}
                className="input-field"
              >
                {feePlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {CLASS_TYPE_PRICING[p.class_type].defaultFeeLabel}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text">Assigned Coach</label>
                <select
                  value={convertForm.assigned_coach_id}
                  onChange={(e) =>
                    setConvertForm({ ...convertForm, assigned_coach_id: e.target.value })
                  }
                  className="input-field"
                >
                  {coaches
                    .filter((c) => c.active)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title ? `${c.title} ` : ''}
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="label-text">Opening Balance (Classes)</label>
                <input
                  type="number"
                  min="0"
                  value={convertForm.balance_classes}
                  onChange={(e) =>
                    setConvertForm({ ...convertForm, balance_classes: e.target.value })
                  }
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConvertingLead(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-gold">
                <UserPlus className="h-4 w-4" />
                Confirm Enrollment
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Assign Coach Required Modal (Before Invoice / Payment Stage) */}
      <Modal
        open={Boolean(pendingCoachGate)}
        onClose={() => {
          setPendingCoachGate(null);
          setGateCoachId('');
          setGateError(null);
        }}
        title="Please assign a coach before sending the invoice"
        subtitle={
          pendingCoachGate
            ? `Moving "${pendingCoachGate.lead.student_name}" to ${LEAD_STAGE_LABELS[pendingCoachGate.targetStage]} requires an assigned coach.`
            : ''
        }
      >
        {pendingCoachGate && (
          <form onSubmit={handleConfirmCoachGate} className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
              Please assign a coach before sending the invoice. Once assigned, the lead will move
              automatically to <strong>{LEAD_STAGE_LABELS[pendingCoachGate.targetStage]}</strong>.
            </div>
            <div>
              <label htmlFor="gate-coach-select" className="label-text">
                Select Coach *
              </label>
              <select
                id="gate-coach-select"
                value={gateCoachId}
                onChange={(e) => {
                  setGateCoachId(e.target.value);
                  if (e.target.value) setGateError(null);
                }}
                className="input-field"
              >
                <option value="">Choose an active coach…</option>
                {coaches
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title ? `${c.title} ` : ''}
                      {c.name}
                    </option>
                  ))}
              </select>
              {gateError && (
                <p className="mt-1.5 text-xs font-medium text-rose-600">{gateError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => {
                  setPendingCoachGate(null);
                  setGateCoachId('');
                  setGateError(null);
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" className="btn-gold">
                Assign Coach &amp; Move
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Add Lead Modal */}
      <Modal
        open={showAdd}
        onClose={() => {
          if (isSavingLead) return;
          setAddError(null);
          setShowAdd(false);
        }}
        title="Add New Inquiry Lead"
        subtitle="Capture a prospective family into the 9-stage conversion pipeline."
        size="lg"
      >
        <form onSubmit={handleAddSubmit} className="grid gap-4 sm:grid-cols-2">
          {addError && (
            <div
              role="alert"
              className="sm:col-span-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
              <span>{addError}</span>
            </div>
          )}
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
              placeholder="+91 98422 XXXXX"
            />
          </div>
          <div>
            <label className="label-text">Email (Optional)</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="input-field"
              placeholder="Leave blank if not shared yet"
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
            <label className="label-text">Source</label>
            <select
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              className="input-field"
            >
              {SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Assign Coach (Optional)</label>
            <select
              value={form.assigned_coach_id}
              onChange={(e) => setForm({ ...form, assigned_coach_id: e.target.value })}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {coaches
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title ? `${c.title} ` : ''}
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="label-text">Starting Stage</label>
            <select
              value={form.stage}
              onChange={(e) => setForm({ ...form, stage: e.target.value as LeadStage })}
              className="input-field"
            >
              {LEAD_STAGES.map((st) => (
                <option key={st} value={st}>
                  {LEAD_STAGE_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Next Follow-Up</label>
            <input
              type="datetime-local"
              value={form.next_followup_at}
              onChange={(e) => setForm({ ...form, next_followup_at: e.target.value })}
              className="input-field"
            />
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
            <button
              type="button"
              disabled={isSavingLead}
              onClick={() => {
                setAddError(null);
                setShowAdd(false);
              }}
              className="btn-secondary disabled:opacity-50"
            >
              Cancel
            </button>
            <button type="submit" disabled={isSavingLead} className="btn-gold disabled:opacity-60">
              {isSavingLead ? 'Saving…' : 'Create Lead'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

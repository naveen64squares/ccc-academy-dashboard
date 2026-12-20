import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Mail, Send } from 'lucide-react';
import { Modal } from './Modal';
import { StatusBadge } from './StatusBadge';
import { useAcademyData } from '../context/AcademyDataContext';
import { supabase } from '../lib/supabase';

export interface InviteTarget {
  recordId: string;
  fullName: string;
  email: string;
  role: 'coach' | 'student';
}

interface InviteUserModalProps {
  target: InviteTarget | null;
  onClose: () => void;
  onSuccess: (message: string, email: string) => void;
}

async function extractFunctionError(err: unknown): Promise<string> {
  if (err && typeof err === 'object') {
    const maybeContext = (err as { context?: unknown }).context;
    if (maybeContext instanceof Response) {
      try {
        const body = (await maybeContext.clone().json()) as { error?: string; message?: string };
        if (body?.error) return body.error;
        if (body?.message) return body.message;
      } catch {
        // Fallback to message below
      }
      try {
        const text = await maybeContext.text();
        if (text.trim()) return text.trim();
      } catch {
        // Fallback to message below
      }
    }
    if ('message' in err && typeof (err as { message?: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
  }
  return 'Failed to send invite. Please try again.';
}

export function InviteUserModal({ target, onClose, onSuccess }: InviteUserModalProps) {
  const { isLiveMode, refreshCoaches, refreshStudents } = useAcademyData();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setEmail(target.email ?? '');
      setError(null);
      setSending(false);
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (!isLiveMode || !supabase) {
      setError(
        'Email invites require Supabase Live mode with the invite-user Edge Function deployed.',
      );
      return;
    }

    setSending(true);
    setError(null);

    try {
      const { data, error: fnError } = await supabase.functions.invoke('invite-user', {
        body: {
          email: cleanEmail,
          role: target.role,
          full_name: target.fullName,
          record_id: target.recordId,
        },
      });

      if (fnError) {
        const message = await extractFunctionError(fnError);
        setError(message);
        setSending(false);
        return;
      }

      const payload = data as { error?: string; message?: string; success?: boolean } | null;
      if (payload?.error) {
        setError(payload.error);
        setSending(false);
        return;
      }

      if (target.role === 'coach') {
        await refreshCoaches();
      } else {
        await refreshStudents();
      }

      const successMessage = payload?.message ?? `Invite sent to ${cleanEmail}`;
      setSending(false);
      onSuccess(successMessage, cleanEmail);
      onClose();
    } catch (err) {
      const message = await extractFunctionError(err);
      setError(message);
      setSending(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={sending ? () => {} : onClose}
      title={target ? `Invite ${target.role === 'coach' ? 'Coach' : 'Student'}` : 'Invite User'}
      subtitle="Send a Supabase Auth login invitation and sync their email address."
    >
      {target && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Inviting
              </p>
              <p className="truncate text-sm font-semibold text-navy-900">{target.fullName}</p>
            </div>
            <StatusBadge
              label={target.role === 'coach' ? 'Coach' : 'Student'}
              tone={target.role === 'coach' ? 'indigo' : 'blue'}
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="invite-user-email" className="label-text">
              Email Address *
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="invite-user-email"
                type="email"
                required
                autoFocus
                disabled={sending}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="name@example.com"
                className="input-field pl-9"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              They will receive a magic-link invite redirecting to{' '}
              <span className="font-medium text-slate-700">portal.coimbatorechesscentre.com</span>.
              Saving will also update this {target.role}&apos;s email in the academy roster.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={sending} className="btn-gold">
              {sending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send Invite
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export const PAWN_DATA_UPDATED_EVENT = 'ccc:pawn-data-updated';
export const STUDENTS_DATA_UPDATED_EVENT = 'ccc:students-data-updated';

interface PendingAction {
  action: 'update_pawn_payment' | 'update_pawn_student_status' | 'create_student';
  summary: string;
  params: Record<string, unknown>;
  status: 'pending' | 'confirming' | 'confirmed' | 'cancelled' | 'failed';
  error?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  pendingAction?: PendingAction;
  isError?: boolean;
}

const STARTER_PROMPTS = [
  'How many classes happened yesterday across all coaches?',
  "Who hasn't paid in Pawn 2 for December 2026?",
  'Mark Aadhav paid 1500 today for December 2026',
];

function renderFormattedText(text: string) {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    // Parse simple **bold** segments safely without dangerouslySetInnerHTML
    const segments = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <p key={lineIdx} className={lineIdx > 0 ? 'mt-1' : ''}>
        {segments.map((seg, segIdx) => {
          if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
            return (
              <strong key={segIdx} className="font-semibold">
                {seg.slice(2, -2)}
              </strong>
            );
          }
          return <span key={segIdx}>{seg}</span>;
        })}
      </p>
    );
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function GeminiAgentWidget() {
  const { user, isDemoMode } = useAuth();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isMasterAdmin = user?.role === 'master_admin';
  const isLive = !isDemoMode && isSupabaseConfigured && Boolean(supabase);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, messages.length, sending]);

  // Strictly Master Admin only — never render for Coaches or Students
  if (!isMasterAdmin) return null;

  const invokeAgent = async (payload: Record<string, unknown>) => {
    if (!supabase) {
      throw new Error('Supabase client is not configured.');
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const { data, error } = await supabase.functions.invoke('gemini-agent', {
      body: payload,
      headers: session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : undefined,
    });

    if (error) {
      let detail = error.message || 'Edge Function request failed.';
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        try {
          const parsed = (await ctx.json()) as { error?: string };
          if (parsed?.error) detail = parsed.error;
        } catch {
          // keep default message
        }
      }
      throw new Error(detail);
    }

    if (data && typeof data === 'object' && 'error' in data && data.error) {
      throw new Error(String((data as { error: unknown }).error));
    }

    return data as {
      reply?: string;
      requires_confirmation?: boolean;
      action?: PendingAction['action'];
      summary?: string;
      params?: Record<string, unknown>;
      executed?: boolean;
      refresh_target?: string;
    };
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    setInput('');
    const userMsg: ChatMessage = { id: makeId('u'), role: 'user', text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    if (!isLive) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('a'),
          role: 'assistant',
          isError: true,
          text: 'The Gemini AI Command Agent runs via the Supabase Edge Function `gemini-agent`. Connect Supabase Live mode and set GEMINI_API_KEY in Edge Function Secrets to enable live commands.',
        },
      ]);
      return;
    }

    setSending(true);
    try {
      const historyPayload = messages
        .filter((m) => !m.isError)
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await invokeAgent({
        message: text,
        history: historyPayload,
      });

      if (res.requires_confirmation && res.action && res.summary && res.params) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('a'),
            role: 'assistant',
            text: res.reply || 'Please confirm the proposed database update:',
            pendingAction: {
              action: res.action!,
              summary: res.summary!,
              params: res.params!,
              status: 'pending',
            },
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('a'),
            role: 'assistant',
            text: res.reply || 'Done.',
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('a'),
          role: 'assistant',
          isError: true,
          text: err instanceof Error ? err.message : 'Something went wrong talking to Gemini Agent.',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async (msgId: string, pending: PendingAction) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId && m.pendingAction
          ? { ...m, pendingAction: { ...m.pendingAction, status: 'confirming', error: undefined } }
          : m,
      ),
    );

    try {
      const res = await invokeAgent({
        confirm: true,
        action: pending.action,
        params: pending.params,
      });

      setMessages((prev) => [
        ...prev.map((m) =>
          m.id === msgId && m.pendingAction
            ? { ...m, pendingAction: { ...m.pendingAction, status: 'confirmed' as const } }
            : m,
        ),
        {
          id: makeId('a'),
          role: 'assistant',
          text: res.reply || 'Database updated successfully.',
        },
      ]);

      // Notify the relevant active page to reload live Supabase data immediately
      if (res.refresh_target === 'students' || pending.action === 'create_student') {
        window.dispatchEvent(new CustomEvent(STUDENTS_DATA_UPDATED_EVENT));
      } else {
        window.dispatchEvent(new CustomEvent(PAWN_DATA_UPDATED_EVENT));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to execute confirmed update.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.pendingAction
            ? { ...m, pendingAction: { ...m.pendingAction, status: 'failed', error: msg } }
            : m,
        ),
      );
    }
  };

  const handleCancelAction = (msgId: string) => {
    setMessages((prev) => [
      ...prev.map((m) =>
        m.id === msgId && m.pendingAction
          ? { ...m, pendingAction: { ...m.pendingAction, status: 'cancelled' as const } }
          : m,
      ),
      {
        id: makeId('a'),
        role: 'assistant',
        text: 'Cancelled. No changes were made to Supabase.',
      },
    ]);
  };

  return (
    <>
      {/* Floating Drawer */}
      {open && (
        <div
          role="dialog"
          aria-label="Gemini AI Command Agent"
          className="fixed bottom-[calc(8.25rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-50 flex h-[520px] max-h-[calc(100dvh-10rem)] w-auto flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl lg:bottom-20 lg:left-auto lg:right-5 lg:h-[540px] lg:max-h-[calc(100vh-6.5rem)] lg:w-[390px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-navy-900 px-4 py-3 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-500/20 text-gold-400">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight">Ask AI</p>
                <p className="truncate text-[10px] text-gold-300">
                  Master Admin Command Agent · Confirm-before-write
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  title="Clear chat"
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Ask AI drawer"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto bg-slate-50/70 p-3.5 space-y-3 text-xs">
            {messages.length === 0 ? (
              <div className="space-y-3 pt-4">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-slate-600 leading-relaxed">
                  <p className="font-semibold text-navy-900">Try plain-English commands</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Read queries run instantly. Every payment or status update shows a{' '}
                    <strong>Confirm / Cancel</strong> preview before touching Supabase.
                  </p>
                </div>
                <div className="space-y-1.5">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setInput(prompt)}
                      className="block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-[11px] font-medium text-navy-800 transition-colors hover:border-gold-400 hover:bg-gold-50/50"
                    >
                      &ldquo;{prompt}&rdquo;
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap break-words ${
                      msg.role === 'user'
                        ? 'rounded-br-sm bg-navy-900 text-white'
                        : msg.isError
                          ? 'rounded-bl-sm border border-rose-200 bg-rose-50 text-rose-900'
                          : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800 shadow-sm'
                    }`}
                  >
                    {msg.isError && (
                      <div className="mb-1 flex items-center gap-1 font-semibold text-rose-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Error</span>
                      </div>
                    )}
                    {renderFormattedText(msg.text)}
                  </div>

                  {/* Confirmation Card for Proposed Write Actions */}
                  {msg.pendingAction && (
                    <div className="mt-2 w-[94%] rounded-xl border border-amber-300 bg-amber-50 p-3 shadow-sm">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                        <span>
                          {msg.pendingAction.action === 'create_student'
                            ? 'Confirm New Student'
                            : msg.pendingAction.action === 'update_pawn_payment'
                              ? 'Confirm Payment Update'
                              : 'Confirm Status Change'}
                        </span>
                      </div>
                      <div className="mt-1.5 text-[11px] font-medium text-navy-900 whitespace-pre-line leading-relaxed">
                        {msg.pendingAction.summary}
                      </div>

                      {msg.pendingAction.status === 'pending' && (
                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleConfirmAction(msg.id, msg.pendingAction!)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 transition-colors"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCancelAction(msg.id)}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        </div>
                      )}

                      {msg.pendingAction.status === 'confirming' && (
                        <div className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-900">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Applying change to Supabase…
                        </div>
                      )}

                      {msg.pendingAction.status === 'confirmed' && (
                        <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Confirmed &amp; Saved
                        </div>
                      )}

                      {msg.pendingAction.status === 'cancelled' && (
                        <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                          <XCircle className="h-3.5 w-3.5" />
                          Cancelled
                        </div>
                      )}

                      {msg.pendingAction.status === 'failed' && (
                        <p className="mt-2 text-[11px] font-medium text-rose-700">
                          Failed: {msg.pendingAction.error}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2 text-[11px] text-slate-500 shadow-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-600" />
                  Thinking &amp; querying Supabase…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder="Ask AI or give a command…"
              className="input-field flex-1 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send command"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-900 text-gold-400 transition-colors hover:bg-navy-800 disabled:opacity-40"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </form>
        </div>
      )}

      {/* Floating Launcher Pill */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-4 z-40 inline-flex items-center gap-2 rounded-full bg-navy-900 px-4 py-3 text-xs font-bold text-gold-300 shadow-lg ring-1 ring-gold-500/40 transition-all hover:scale-[1.03] hover:bg-navy-800 hover:shadow-xl lg:bottom-5 lg:right-5"
      >
        {open ? (
          <>
            <X className="h-4 w-4 text-white" />
            <span className="text-white">Close</span>
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4 text-gold-400" />
            <span>Ask AI</span>
          </>
        )}
      </button>
    </>
  );
}

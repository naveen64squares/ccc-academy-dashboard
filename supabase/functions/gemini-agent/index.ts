import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MASTER_ADMIN_EMAILS = new Set([
  'coimbatorechesscentre@gmail.com',
  'naveen64squares@gmail.com',
]);

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const MAX_TOOL_ITERATIONS = 4;

type AllowedWriteAction =
  | 'update_pawn_payment'
  | 'update_pawn_student_status'
  | 'create_student';

const VALID_CLASS_TYPES = new Set([
  'offline_group',
  'online_group_8',
  'online_group_4',
  'one_on_one',
  'small_group',
  'batch_beginner',
  'batch_intermediate',
  'tournament_prep',
]);

const DEFAULT_FEE_PLAN_BY_TYPE: Record<string, string> = {
  offline_group: 'Offline Group',
  online_group_8: 'Online Group of 8',
  online_group_4: 'Online Group of 4',
  one_on_one: 'Private 1-on-1',
  small_group: 'Online Group of 8',
  batch_beginner: 'Offline Group',
  batch_intermediate: 'Offline Group',
  tournament_prep: 'Online Group of 4',
};

const VALID_CURRENCIES = new Set(['INR', 'USD', 'GBP', 'EUR', 'SGD', 'AED']);
const VALID_STUDENT_STATUSES = new Set(['active', 'paused', 'trial', 'inactive', 'graduated']);

function normalizeClassType(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (VALID_CLASS_TYPES.has(s)) return s;
  if (s.includes('private') || s.includes('1_on_1') || s.includes('1on1') || s.includes('individual')) {
    return 'one_on_one';
  }
  if (s.includes('offline')) return 'offline_group';
  if (s.includes('4')) return 'online_group_4';
  return 'online_group_8';
}

function cleanCoachSearchTerm(raw: string): string {
  return String(raw ?? '')
    .replace(/^(?:coach|gm|im|wgm|wim|fm|wfm|cm|nm|fide\s+trainer)\s+/i, '')
    .trim()
    .toLowerCase();
}

interface GeminiPart {
  text?: string;
  functionCall?: {
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface AgentRequestBody {
  message?: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  confirm?: boolean;
  action?: AllowedWriteAction;
  params?: Record<string, unknown>;
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function getTodayIstInfo(): {
  ddmmyyyy: string;
  monthYear: string;
  isoDate: string;
  yesterdayIso: string;
} {
  const now = new Date();
  const formatIstIso = (dateObj: Date) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(dateObj);
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    return { day: d, month: m, year: y, iso: `${y}-${m}-${d}` };
  };

  const today = formatIstIso(now);
  const yesterday = formatIstIso(new Date(now.getTime() - 24 * 60 * 60 * 1000));

  const monthName = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    month: 'long',
  }).format(now);

  return {
    ddmmyyyy: `${today.day}.${today.month}.${today.year}`,
    monthYear: `${monthName} ${today.year}`,
    isoDate: today.iso,
    yesterdayIso: yesterday.iso,
  };
}

function parsePawnPaymentText(raw: string | null | undefined): {
  payment_text: string | null;
  amount: number | null;
  paid_date: string | null;
} {
  const text = String(raw ?? '').trim();
  if (!text) return { payment_text: null, amount: null, paid_date: null };

  let paidDate: string | null = null;
  const parenDate = text.match(/\(([^)]*\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?[^)]*)\)/);
  if (parenDate) {
    paidDate = parenDate[1].trim();
  } else {
    const inlineDate = text.match(/\b(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b/);
    if (inlineDate) paidDate = inlineDate[1].trim();
  }

  let amount: number | null = null;
  const cleaned = text
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\b/gi, ' ')
    .replace(/(?:₹|rs\.?|inr)\s*/gi, ' ')
    .replace(/,/g, '');

  const amtMatch = cleaned.match(/(?:^|\s)(\d+(?:\.\d{1,2})?)(?:\s*\/-|\s|$)/);
  if (amtMatch) {
    const parsed = Number(amtMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 1000000) {
      amount = parsed;
    }
  }

  return { payment_text: text, amount, paid_date: paidDate };
}

function isUnpaidEntry(text: string | null | undefined): boolean {
  const raw = String(text ?? '').trim();
  if (!raw) return true;
  const low = raw.toLowerCase();

  if (
    /\b(?:break|taking\s+break|not\s+picking|no\s+response|not\s+answering|did\s*n'?t\s+pick|paused|left|discontinued|stopped|inactive|drop(?:ped)?)\b/.test(
      low,
    )
  ) {
    return false;
  }

  if (/(?:2nd|second|3rd|third|final)\s*reminder/.test(low)) return true;
  if (/reminder(?:\s+sent)?|\breminded\b/.test(low)) return true;
  if (
    raw.includes('?') ||
    /\b(?:not\s+paid|unpaid|pending|overdue|due|yet\s+to\s+pay|follow\s*up|asked)\b/.test(low)
  ) {
    return true;
  }

  const parsed = parsePawnPaymentText(raw);
  if (parsed.amount !== null || /\bpaid\b/.test(low)) return false;

  return true;
}

const TOOL_DECLARATIONS = [
  {
    name: 'search_pawn_student',
    description:
      'Search students in public.pawn_batch_students by student name, parent name, phone number, or batch label. Read-only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Partial student name, parent name, phone digits, or batch label to search for.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_unpaid_pawn_students',
    description:
      'List active Pawn Batch students who have NOT paid yet for a given month (blank, paid?, Reminder sent, or 2nd Reminder sent). Optionally filter by batch_label (e.g. "Pawn 2"). Read-only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        month_label: {
          type: 'STRING',
          description: 'Full month and year, e.g. "December 2026" or "January 2027".',
        },
        batch_label: {
          type: 'STRING',
          description: 'Optional batch label filter, e.g. "Pawn 2", "Pawn 12", "Knight 1", "Queen".',
        },
      },
      required: ['month_label'],
    },
  },
  {
    name: 'get_attendance_summary',
    description:
      'Query public.attendance_logs for a date range (inclusive YYYY-MM-DD) across all coaches or a specific coach. Returns total classes (present), status breakdown, total classes_deducted (supports 0.5 decimals), total coach_fee, per-coach counts, per-date counts, and sample log details. Read-only.',
    parameters: {
      type: 'OBJECT',
      properties: {
        start_date: {
          type: 'STRING',
          description: 'Start date inclusive in YYYY-MM-DD format (e.g. "2026-12-27").',
        },
        end_date: {
          type: 'STRING',
          description: 'End date inclusive in YYYY-MM-DD format (defaults to start_date if omitted).',
        },
        coach_name: {
          type: 'STRING',
          description: 'Optional partial coach name to filter by (e.g. "John", "Santhosh").',
        },
      },
      required: ['start_date'],
    },
  },
  {
    name: 'list_coaches',
    description:
      'List all coaches in public.coaches (id, name, title, active). Read-only. Useful before creating a student under a coach.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'create_student',
    description:
      'Propose creating a new student in public.students (regular academy roster, NOT pawn_batch_students). Always confirm with the Master Admin first — this returns a confirmation preview instead of writing immediately.',
    parameters: {
      type: 'OBJECT',
      properties: {
        full_name: {
          type: 'STRING',
          description: 'Full name of the student, e.g. "Archit Balaji".',
        },
        coach_name: {
          type: 'STRING',
          description: 'Name of the assigned coach to look up in public.coaches, e.g. "Naveen" or "John".',
        },
        assigned_coach_id: {
          type: 'STRING',
          description: 'Optional exact coach UUID if already known from list_coaches.',
        },
        class_type: {
          type: 'STRING',
          enum: ['offline_group', 'online_group_8', 'online_group_4', 'one_on_one'],
          description:
            'Class format: "online_group_8" (default for generic "Group session"), "online_group_4", "offline_group", or "one_on_one" (for private/1-on-1).',
        },
        fee_plan: {
          type: 'STRING',
          description: 'Optional fee plan label, e.g. "Group Session (16 classes)" or "Online Group of 8".',
        },
        batch_start_date: {
          type: 'STRING',
          description: 'Optional batch start date in YYYY-MM-DD format (e.g. "2026-11-15").',
        },
        package_size: {
          type: 'NUMBER',
          description: 'Number of classes in the batch/package (e.g. 8, 12, 16, 20). Defaults to 8.',
        },
        balance_classes: {
          type: 'NUMBER',
          description:
            'Opening class balance. Defaults to package_size when payment is due after the batch, or 0 if not prepaid yet.',
        },
        country: {
          type: 'STRING',
          description: 'Optional country (default "India").',
        },
        timezone: {
          type: 'STRING',
          description: 'Optional IANA timezone (default "Asia/Kolkata", "America/New_York" for USA).',
        },
        currency: {
          type: 'STRING',
          enum: ['INR', 'USD', 'GBP', 'EUR', 'SGD', 'AED'],
          description: 'Optional billing currency (default "INR").',
        },
        parent_name: { type: 'STRING', description: 'Optional parent name.' },
        parent_phone: { type: 'STRING', description: 'Optional parent phone/WhatsApp number.' },
        email: { type: 'STRING', description: 'Optional student/parent email.' },
        status: {
          type: 'STRING',
          enum: ['active', 'paused', 'trial', 'inactive', 'graduated'],
          description: 'Optional student status (default "active").',
        },
        notes: {
          type: 'STRING',
          description: 'Optional notes (e.g. "Payment due after 16 classes").',
        },
      },
      required: ['full_name'],
    },
  },
  {
    name: 'update_pawn_payment',
    description:
      'Propose updating a monthly payment cell in public.pawn_batch_payments for a specific Pawn Batch student. Always look up pawn_student_id via search_pawn_student first if you do not have the exact UUID. Format paid entries like "1500(28.12.2026)".',
    parameters: {
      type: 'OBJECT',
      properties: {
        pawn_student_id: {
          type: 'STRING',
          description: 'Exact UUID from public.pawn_batch_students.',
        },
        month_label: {
          type: 'STRING',
          description: 'Full month and year, e.g. "December 2026" or "January 2027".',
        },
        payment_text: {
          type: 'STRING',
          description:
            'Exact cell text to save, e.g. "1500(28.12.2026)", "Reminder sent", "2nd Reminder sent", "They will pay on 10th", or "" to clear.',
        },
      },
      required: ['pawn_student_id', 'month_label', 'payment_text'],
    },
  },
  {
    name: 'update_pawn_student_status',
    description:
      'Propose moving a Pawn Batch student between "active" and "inactive" (Taking Break). Always look up pawn_student_id via search_pawn_student first.',
    parameters: {
      type: 'OBJECT',
      properties: {
        pawn_student_id: {
          type: 'STRING',
          description: 'Exact UUID from public.pawn_batch_students.',
        },
        status: {
          type: 'STRING',
          enum: ['active', 'inactive'],
          description: 'New status: "active" or "inactive".',
        },
      },
      required: ['pawn_student_id', 'status'],
    },
  },
];

async function callGemini(
  apiKey: string,
  model: string,
  systemInstruction: string,
  contents: GeminiContent[],
) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      generationConfig: {
        temperature: 0.1,
      },
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errBody.slice(0, 400)}`);
  }

  return (await res.json()) as {
    candidates?: Array<{
      content?: GeminiContent;
    }>;
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
    const geminiModel = Deno.env.get('GEMINI_MODEL')?.trim() || DEFAULT_GEMINI_MODEL;

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { error: 'Server configuration error: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.' },
        500,
      );
    }

    // 1. Verify caller is an authenticated Master Admin
    const authHeader = req.headers.get('Authorization') ?? req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Unauthorized: missing bearer token.' }, 401);
    }
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Unauthorized: empty bearer token.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: userData, error: userError } = await adminClient.auth.getUser(token);
    if (userError || !userData?.user) {
      return jsonResponse(
        { error: `Unauthorized: ${userError?.message ?? 'invalid session token'}.` },
        401,
      );
    }

    const caller = userData.user;
    const callerEmail = (caller.email ?? '').trim().toLowerCase();
    const { data: callerProfile, error: profileError } = await adminClient
      .from('profiles')
      .select('role, is_active')
      .eq('id', caller.id)
      .maybeSingle();

    if (profileError) {
      return jsonResponse({ error: `Failed to verify caller role: ${profileError.message}` }, 500);
    }

    const isMasterAdmin =
      (callerProfile?.role === 'master_admin' && callerProfile?.is_active !== false) ||
      (!callerProfile && MASTER_ADMIN_EMAILS.has(callerEmail));

    if (!isMasterAdmin) {
      return jsonResponse(
        { error: 'Forbidden: Gemini AI Command Agent is strictly for Master Admins.' },
        403,
      );
    }

    // 2. Parse request body
    let body: AgentRequestBody;
    try {
      body = (await req.json()) as AgentRequestBody;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    // 3. Direct confirmed execution path (ONLY runs when UI explicitly sends confirm: true)
    if (body.confirm === true) {
      const action = body.action;
      const params = body.params ?? {};

      if (action === 'update_pawn_payment') {
        const pawnStudentId = String(params.pawn_student_id ?? '').trim();
        const monthLabel = String(params.month_label ?? '').trim();
        const rawPaymentText = String(params.payment_text ?? '').trim();

        if (!pawnStudentId || !monthLabel) {
          return jsonResponse(
            { error: 'Missing required params: pawn_student_id and month_label.' },
            400,
          );
        }

        const { data: student, error: stuErr } = await adminClient
          .from('pawn_batch_students')
          .select('id, student_name, batch_label')
          .eq('id', pawnStudentId)
          .maybeSingle();

        if (stuErr || !student) {
          return jsonResponse({ error: `Student not found: ${stuErr?.message ?? pawnStudentId}` }, 404);
        }

        if (!rawPaymentText) {
          const { error: delErr } = await adminClient
            .from('pawn_batch_payments')
            .delete()
            .eq('pawn_student_id', pawnStudentId)
            .eq('month_label', monthLabel);

          if (delErr) {
            return jsonResponse({ error: `Failed to clear payment cell: ${delErr.message}` }, 500);
          }

          return jsonResponse({
            success: true,
            executed: true,
            refresh_target: 'pawn_batches',
            reply: `Cleared ${student.student_name}'s payment entry for ${monthLabel}.`,
          });
        }

        const parsed = parsePawnPaymentText(rawPaymentText);
        const { data: saved, error: upsertErr } = await adminClient
          .from('pawn_batch_payments')
          .upsert(
            {
              pawn_student_id: pawnStudentId,
              month_label: monthLabel,
              payment_text: parsed.payment_text,
              amount: parsed.amount,
              paid_date: parsed.paid_date,
            },
            { onConflict: 'pawn_student_id,month_label' },
          )
          .select('*')
          .single();

        if (upsertErr) {
          return jsonResponse({ error: `Failed to update payment: ${upsertErr.message}` }, 500);
        }

        return jsonResponse({
          success: true,
          executed: true,
          refresh_target: 'pawn_batches',
          data: saved,
          reply: `Updated ${student.student_name}'s payment for ${monthLabel} to "${parsed.payment_text}".`,
        });
      }

      if (action === 'update_pawn_student_status') {
        const pawnStudentId = String(params.pawn_student_id ?? '').trim();
        const status = String(params.status ?? '').trim().toLowerCase();

        if (!pawnStudentId || (status !== 'active' && status !== 'inactive')) {
          return jsonResponse(
            { error: 'Invalid params: requires pawn_student_id and status ("active" | "inactive").' },
            400,
          );
        }

        const { data: updated, error: updErr } = await adminClient
          .from('pawn_batch_students')
          .update({ status })
          .eq('id', pawnStudentId)
          .select('id, student_name, batch_label, status')
          .maybeSingle();

        if (updErr || !updated) {
          return jsonResponse(
            { error: `Failed to update status: ${updErr?.message ?? 'student not found'}` },
            updErr ? 500 : 404,
          );
        }

        return jsonResponse({
          success: true,
          executed: true,
          refresh_target: 'pawn_batches',
          data: updated,
          reply:
            status === 'inactive'
              ? `Moved ${updated.student_name} to Inactive (Taking Break).`
              : `Reactivated ${updated.student_name} to Active.`,
        });
      }

      if (action === 'create_student') {
        const fullName = String(params.full_name ?? '').trim();
        if (!fullName) {
          return jsonResponse({ error: 'Missing required param: full_name.' }, 400);
        }

        // Generate next unique student_code (CCC-YYYY-NNN)
        const currentYear = Number(getTodayIstInfo().isoDate.slice(0, 4)) || new Date().getFullYear();
        const { data: existingCodes } = await adminClient
          .from('students')
          .select('student_code')
          .limit(5000);
        let maxSeq = 0;
        for (const row of existingCodes ?? []) {
          const m = String(row.student_code ?? '').match(/CCC-\d{4}-(\d+)/);
          if (m) {
            const n = Number(m[1]);
            if (n > maxSeq) maxSeq = n;
          }
        }
        const studentCode = `CCC-${currentYear}-${String(maxSeq + 1).padStart(3, '0')}`;

        const classType = normalizeClassType(params.class_type);
        const feePlan =
          String(params.fee_plan ?? '').trim() ||
          DEFAULT_FEE_PLAN_BY_TYPE[classType] ||
          'Online Group of 8';
        const rawPkg = Number(params.package_size);
        const packageSize = Number.isFinite(rawPkg) && rawPkg > 0 ? Math.round(rawPkg) : 8;
        const rawBal = params.balance_classes;
        const balanceClasses =
          rawBal !== undefined && rawBal !== null && rawBal !== '' && Number.isFinite(Number(rawBal))
            ? Math.round(Number(rawBal) * 100) / 100
            : 0;
        const batchStartDate = String(params.batch_start_date ?? '').trim() || null;
        const country = String(params.country ?? '').trim() || 'India';
        const timezone =
          String(params.timezone ?? '').trim() ||
          (country.toLowerCase().includes('usa') || country.toLowerCase().includes('united states')
            ? 'America/New_York'
            : 'Asia/Kolkata');
        const rawCurrency = String(params.currency ?? 'INR').trim().toUpperCase();
        const currency = VALID_CURRENCIES.has(rawCurrency) ? rawCurrency : 'INR';
        const rawStatus = String(params.status ?? 'active').trim().toLowerCase();
        const status = VALID_STUDENT_STATUSES.has(rawStatus) ? rawStatus : 'active';
        const parentPhone = String(params.parent_phone ?? '').trim() || null;
        const assignedCoachId = String(params.assigned_coach_id ?? '').trim() || null;

        const insertPayload = {
          student_code: studentCode,
          full_name: fullName,
          email: String(params.email ?? '').trim() || null,
          phone: parentPhone,
          parent_name: String(params.parent_name ?? '').trim() || null,
          parent_phone: parentPhone,
          batch_start_date: batchStartDate,
          package_size: packageSize,
          country,
          timezone,
          currency,
          assigned_coach_id: assignedCoachId,
          class_type: classType,
          fee_plan: feePlan,
          balance_classes: balanceClasses,
          status,
          joined_at: batchStartDate || getTodayIstInfo().isoDate,
          notes: String(params.notes ?? '').trim() || null,
        };

        const { data: created, error: insErr } = await adminClient
          .from('students')
          .insert([insertPayload])
          .select('*')
          .single();

        if (insErr) {
          return jsonResponse({ error: `Failed to create student: ${insErr.message}` }, 500);
        }

        return jsonResponse({
          success: true,
          executed: true,
          refresh_target: 'students',
          data: created,
          reply: `Created student **${created.full_name}** (${created.student_code}) under ${String(params.coach_display ?? 'Unassigned')} · ${feePlan} · ${packageSize} classes.`,
        });
      }

      return jsonResponse({ error: `Unsupported action: "${String(action)}".` }, 400);
    }

    // 4. Natural-language Gemini Agent flow
    const userMessage = String(body.message ?? '').trim();
    if (!userMessage) {
      return jsonResponse({ error: 'Please enter a command or question.' }, 400);
    }

    if (!geminiApiKey) {
      return jsonResponse(
        {
          error:
            'Server secret GEMINI_API_KEY is not configured yet. Add it in Supabase → Project Settings → Edge Functions → Secrets.',
        },
        500,
      );
    }

    const today = getTodayIstInfo();
    const systemInstruction = `You are the internal AI Command Assistant for Coimbatore Chess Centre (Master Admin only).
Current date (IST): ${today.ddmmyyyy} (${today.isoDate}), yesterday (IST): ${today.yesterdayIso}, default current month: ${today.monthYear}.

Rules:
- Use the provided tools to query public.pawn_batch_students, public.pawn_batch_payments, public.attendance_logs, and public.coaches (read-only), or propose confirmed updates on public.pawn_batch_students, public.pawn_batch_payments, and public.students (via create_student).
- For creating a regular academy student (e.g. "create a new student Archit Balaji (Group session) under coach Naveen, start date 15 November, batch size 16 classes, payment due after 16 classes"), call create_student directly with the parsed fields (full_name, coach_name, class_type, batch_start_date as YYYY-MM-DD, package_size, balance_classes, notes).
  - If the user mentions "payment due after X classes", set package_size to X, balance_classes to X (so balance counts down from X to 0 when renewal is due), and include "Payment due after X classes" in notes.
  - For a generic "Group session", use class_type: "online_group_8" and fee_plan: "Group Session (X classes)" (or "Private 1-on-1" for private/1-on-1).
  - If the user omits the year on a date (e.g. "15 November"), use the current year (${today.isoDate.slice(0, 4)}).
- For attendance questions (e.g. "How many classes happened yesterday across all coaches?", "How many classes did Coach John take this month?"), call get_attendance_summary with exact YYYY-MM-DD dates in IST.
- Before calling update_pawn_payment or update_pawn_student_status, ALWAYS call search_pawn_student first to get the exact pawn_student_id UUID.
- If search_pawn_student returns multiple matching students, DO NOT guess — ask the Master Admin to clarify which student (mentioning batch_label and phone).
- When the admin says "paid 1500 today", format payment_text as "1500(${today.ddmmyyyy})" (always DD.MM.YYYY in parentheses).
- Keep replies concise, clear, and polite. Never invent student names, amounts, or IDs.
- For unpaid student lists, present a clean bulleted list with Student Name, Batch, Cutoff, Phone, and current cell status.
- If asked to draft any WhatsApp payment reminder message, ALWAYS use this exact wording (replacing {student_name} and {plan_name} dynamically, always addressing "Sir/Mam", never using parent names, and never mentioning sending a payment link):
  "Hi Sir/Mam, Namaste from Coimbatore Chess Centre! Just checking in regarding the renewal fee for {student_name} ({plan_name}). Could you please confirm if the payment has already been made? If already paid, kindly share the transaction screenshot here so we can update your account right away. If not, we kindly request you to make the payment directly to our account by today or tomorrow so upcoming classes continue smoothly. Thank you!"`;

    const contents: GeminiContent[] = [];
    if (Array.isArray(body.history)) {
      for (const turn of body.history.slice(-8)) {
        if (!turn?.text) continue;
        contents.push({
          role: turn.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(turn.text).slice(0, 2000) }],
        });
      }
    }
    contents.push({ role: 'user', parts: [{ text: userMessage }] });

    for (let step = 0; step < MAX_TOOL_ITERATIONS; step++) {
      const geminiRes = await callGemini(geminiApiKey, geminiModel, systemInstruction, contents);
      const modelContent = geminiRes.candidates?.[0]?.content;
      if (!modelContent || !Array.isArray(modelContent.parts)) {
        return jsonResponse({ reply: 'I could not generate a response. Please try rephrasing.' });
      }

      const fnCallPart = modelContent.parts.find((p) => p.functionCall);
      if (!fnCallPart?.functionCall) {
        const textReply = modelContent.parts
          .map((p) => p.text ?? '')
          .join('')
          .trim();
        return jsonResponse({ reply: textReply || 'Done.' });
      }

      const { name, args = {} } = fnCallPart.functionCall;

      // READ-ONLY TOOL 1: search_pawn_student
      if (name === 'search_pawn_student') {
        const q = String(args.query ?? '').trim();
        const escaped = q.replace(/[%_,]/g, ' ').trim();
        const { data: matches, error: searchErr } = await adminClient
          .from('pawn_batch_students')
          .select('id, student_name, parent_name, location, batch_label, cutoff_date, phone, status')
          .or(
            `student_name.ilike.%${escaped}%,parent_name.ilike.%${escaped}%,phone.ilike.%${escaped}%,alt_phone_1.ilike.%${escaped}%,alt_phone_2.ilike.%${escaped}%,batch_label.ilike.%${escaped}%`,
          )
          .limit(15);

        if (searchErr) {
          contents.push({ role: 'model', parts: modelContent.parts });
          contents.push({
            role: 'user',
            parts: [{ functionResponse: { name, response: { error: searchErr.message } } }],
          });
          continue;
        }

        const studentsList = matches ?? [];
        const ids = studentsList.map((s) => s.id);
        let recentPayments: Array<{ pawn_student_id: string; month_label: string; payment_text: string | null }> = [];
        if (ids.length > 0) {
          const { data: pays } = await adminClient
            .from('pawn_batch_payments')
            .select('pawn_student_id, month_label, payment_text')
            .in('pawn_student_id', ids)
            .eq('month_label', today.monthYear);
          recentPayments = pays ?? [];
        }

        const enriched = studentsList.map((s) => {
          const latest = recentPayments.find((p) => p.pawn_student_id === s.id);
          return {
            ...s,
            current_month_label: today.monthYear,
            current_month_payment: latest?.payment_text ?? null,
          };
        });

        contents.push({ role: 'model', parts: modelContent.parts });
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name,
                response: { count: enriched.length, students: enriched },
              },
            },
          ],
        });
        continue;
      }

      // READ-ONLY TOOL 2: get_unpaid_pawn_students
      if (name === 'get_unpaid_pawn_students') {
        const monthLabel = String(args.month_label ?? today.monthYear).trim();
        const batchLabel = String(args.batch_label ?? '').trim();

        let stuQuery = adminClient
          .from('pawn_batch_students')
          .select('id, student_name, batch_label, cutoff_date, phone, status')
          .eq('status', 'active')
          .order('sort_order', { ascending: true, nullsFirst: false });

        if (batchLabel) {
          stuQuery = stuQuery.ilike('batch_label', batchLabel);
        }

        const { data: activeRows, error: stuErr } = await stuQuery.limit(500);
        if (stuErr) {
          contents.push({ role: 'model', parts: modelContent.parts });
          contents.push({
            role: 'user',
            parts: [{ functionResponse: { name, response: { error: stuErr.message } } }],
          });
          continue;
        }

        const stuList = activeRows ?? [];
        const ids = stuList.map((s) => s.id);
        const payMap = new Map<string, string | null>();
        if (ids.length > 0) {
          const { data: payRows } = await adminClient
            .from('pawn_batch_payments')
            .select('pawn_student_id, payment_text')
            .in('pawn_student_id', ids)
            .eq('month_label', monthLabel);

          for (const p of payRows ?? []) {
            payMap.set(p.pawn_student_id, p.payment_text ?? null);
          }
        }

        const unpaid = stuList
          .filter((s) => isUnpaidEntry(payMap.get(s.id)))
          .map((s) => ({
            id: s.id,
            student_name: s.student_name,
            batch_label: s.batch_label,
            cutoff_date: s.cutoff_date,
            phone: s.phone,
            payment_text: payMap.get(s.id) ?? '(blank)',
          }));

        contents.push({ role: 'model', parts: modelContent.parts });
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name,
                response: {
                  month_label: monthLabel,
                  batch_label: batchLabel || 'All batches',
                  total_active_checked: stuList.length,
                  unpaid_count: unpaid.length,
                  unpaid_students: unpaid,
                },
              },
            },
          ],
        });
        continue;
      }

      // READ-ONLY TOOL 3: list_coaches
      if (name === 'list_coaches') {
        const { data: coachRows, error: cErr } = await adminClient
          .from('coaches')
          .select('id, name, title, active')
          .order('name', { ascending: true })
          .limit(200);

        contents.push({ role: 'model', parts: modelContent.parts });
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name,
                response: cErr
                  ? { error: cErr.message }
                  : {
                      coaches: (coachRows ?? []).map((c) => ({
                        id: c.id,
                        display_name: `${c.title ? `${c.title} ` : ''}${c.name}`.trim(),
                        name: c.name,
                        active: c.active,
                      })),
                    },
              },
            },
          ],
        });
        continue;
      }

      // READ-ONLY TOOL 4: get_attendance_summary
      if (name === 'get_attendance_summary') {
        const startDate = String(args.start_date ?? today.yesterdayIso).trim();
        const endDate = String(args.end_date ?? startDate).trim();
        const coachFilter = String(args.coach_name ?? '').trim().toLowerCase();

        const [coachesRes, studentsRes] = await Promise.all([
          adminClient.from('coaches').select('id, name, title').limit(500),
          adminClient.from('students').select('id, full_name').limit(3000),
        ]);

        const coachMap = new Map<string, string>();
        const matchingCoachIds: string[] = [];
        for (const c of coachesRes.data ?? []) {
          const display = `${c.title ? `${c.title} ` : ''}${c.name}`.trim();
          coachMap.set(c.id, display);
          if (coachFilter && display.toLowerCase().includes(coachFilter)) {
            matchingCoachIds.push(c.id);
          }
        }

        if (coachFilter && matchingCoachIds.length === 0) {
          contents.push({ role: 'model', parts: modelContent.parts });
          contents.push({
            role: 'user',
            parts: [
              {
                functionResponse: {
                  name,
                  response: {
                    start_date: startDate,
                    end_date: endDate,
                    error: `No coach found matching "${args.coach_name}".`,
                    available_coaches: Array.from(coachMap.values()),
                  },
                },
              },
            ],
          });
          continue;
        }

        const studentMap = new Map<string, string>();
        for (const s of studentsRes.data ?? []) {
          studentMap.set(s.id, s.full_name);
        }

        const allLogs: Array<{
          id: string;
          student_id: string;
          coach_id: string | null;
          session_date: string;
          session_time: string | null;
          status: string;
          classes_deducted: number | string;
          coach_fee: number | string | null;
          notes: string | null;
        }> = [];
        let from = 0;
        const pageSize = 1000;
        let queryError: string | null = null;

        while (true) {
          let q = adminClient
            .from('attendance_logs')
            .select('id, student_id, coach_id, session_date, session_time, status, classes_deducted, coach_fee, notes')
            .gte('session_date', startDate)
            .lte('session_date', endDate)
            .order('session_date', { ascending: false })
            .range(from, from + pageSize - 1);

          if (coachFilter && matchingCoachIds.length > 0) {
            q = q.in('coach_id', matchingCoachIds);
          }

          const { data: page, error: logErr } = await q;
          if (logErr) {
            queryError = logErr.message;
            break;
          }
          const rows = page ?? [];
          allLogs.push(...rows);
          if (rows.length < pageSize || allLogs.length >= 5000) break;
          from += pageSize;
        }

        if (queryError) {
          contents.push({ role: 'model', parts: modelContent.parts });
          contents.push({
            role: 'user',
            parts: [{ functionResponse: { name, response: { error: queryError } } }],
          });
          continue;
        }

        const statusCounts: Record<string, number> = {};
        let presentCount = 0;
        let totalDeducted = 0;
        let totalCoachFees = 0;
        const byCoach = new Map<string, { coach: string; present: number; total_logs: number; deducted: number; coach_fees: number }>();
        const byDate = new Map<string, { session_date: string; present: number; total_logs: number }>();

        for (const row of allLogs) {
          statusCounts[row.status] = (statusCounts[row.status] ?? 0) + 1;
          const isPresent = row.status === 'present';
          const deducted = Number(row.classes_deducted ?? 0) || 0;
          const fee = Number(row.coach_fee ?? 0) || 0;

          if (isPresent) presentCount++;
          totalDeducted += deducted;
          totalCoachFees += fee;

          const coachLabel = row.coach_id ? coachMap.get(row.coach_id) ?? 'Unknown Coach' : 'Unassigned';
          const coachEntry = byCoach.get(coachLabel) ?? {
            coach: coachLabel,
            present: 0,
            total_logs: 0,
            deducted: 0,
            coach_fees: 0,
          };
          coachEntry.total_logs++;
          if (isPresent) coachEntry.present++;
          coachEntry.deducted = Math.round((coachEntry.deducted + deducted) * 100) / 100;
          coachEntry.coach_fees = Math.round((coachEntry.coach_fees + fee) * 100) / 100;
          byCoach.set(coachLabel, coachEntry);

          const dateEntry = byDate.get(row.session_date) ?? {
            session_date: row.session_date,
            present: 0,
            total_logs: 0,
          };
          dateEntry.total_logs++;
          if (isPresent) dateEntry.present++;
          byDate.set(row.session_date, dateEntry);
        }

        const sampleLogs = allLogs.slice(0, 30).map((row) => ({
          session_date: row.session_date,
          session_time: row.session_time,
          student_name: studentMap.get(row.student_id) ?? 'Unknown Student',
          coach_name: row.coach_id ? coachMap.get(row.coach_id) ?? 'Unknown Coach' : 'Unassigned',
          status: row.status,
          classes_deducted: Number(row.classes_deducted ?? 0),
          coach_fee: Number(row.coach_fee ?? 0),
          notes: row.notes,
        }));

        contents.push({ role: 'model', parts: modelContent.parts });
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name,
                response: {
                  start_date: startDate,
                  end_date: endDate,
                  coach_filter: coachFilter || 'All coaches',
                  total_logs: allLogs.length,
                  present_classes: presentCount,
                  status_counts: statusCounts,
                  total_classes_deducted: Math.round(totalDeducted * 100) / 100,
                  total_coach_fees_inr: Math.round(totalCoachFees * 100) / 100,
                  by_coach: Array.from(byCoach.values()).sort((a, b) => b.present - a.present),
                  by_date: Array.from(byDate.values()).sort((a, b) => b.session_date.localeCompare(a.session_date)),
                  sample_logs: sampleLogs,
                },
              },
            },
          ],
        });
        continue;
      }

      // WRITE TOOL 1 (CONFIRMATION REQUIRED — DO NOT EXECUTE YET): create_student
      if (name === 'create_student') {
        const fullName = String(args.full_name ?? '').trim();
        if (!fullName) {
          contents.push({ role: 'model', parts: modelContent.parts });
          contents.push({
            role: 'user',
            parts: [
              {
                functionResponse: {
                  name,
                  response: { error: 'full_name is required to create a student.' },
                },
              },
            ],
          });
          continue;
        }

        const requestedCoachId = String(args.assigned_coach_id ?? '').trim();
        const requestedCoachName = String(args.coach_name ?? '').trim();
        let resolvedCoachId: string | null = null;
        let resolvedCoachDisplay = 'Unassigned';

        if (requestedCoachId || requestedCoachName) {
          const { data: coachesList } = await adminClient
            .from('coaches')
            .select('id, name, title, active')
            .limit(500);
          const pool = coachesList ?? [];

          if (requestedCoachId) {
            const byId = pool.find((c) => c.id === requestedCoachId);
            if (byId) {
              resolvedCoachId = byId.id;
              resolvedCoachDisplay = `${byId.title ? `${byId.title} ` : ''}${byId.name}`.trim();
            }
          }

          if (!resolvedCoachId && requestedCoachName) {
            const needle = cleanCoachSearchTerm(requestedCoachName);
            const exact = pool.find((c) => {
              const n = c.name.trim().toLowerCase();
              const full = `${c.title ? `${c.title} ` : ''}${c.name}`.trim().toLowerCase();
              return n === needle || full === needle;
            });
            if (exact) {
              resolvedCoachId = exact.id;
              resolvedCoachDisplay = `${exact.title ? `${exact.title} ` : ''}${exact.name}`.trim();
            } else {
              const partial = pool.filter((c) =>
                `${c.title ? `${c.title} ` : ''}${c.name}`.toLowerCase().includes(needle),
              );
              if (partial.length === 1) {
                resolvedCoachId = partial[0].id;
                resolvedCoachDisplay = `${partial[0].title ? `${partial[0].title} ` : ''}${partial[0].name}`.trim();
              } else if (partial.length > 1) {
                contents.push({ role: 'model', parts: modelContent.parts });
                contents.push({
                  role: 'user',
                  parts: [
                    {
                      functionResponse: {
                        name,
                        response: {
                          error: `Multiple coaches matched "${requestedCoachName}". Ask the Master Admin to clarify which coach.`,
                          matches: partial.map((c) => ({
                            id: c.id,
                            name: `${c.title ? `${c.title} ` : ''}${c.name}`.trim(),
                          })),
                        },
                      },
                    },
                  ],
                });
                continue;
              } else {
                // Coach not found in DB — ask user or confirm unassigned
                resolvedCoachDisplay = `Unassigned (no coach matched "${requestedCoachName}")`;
              }
            }
          }
        }

        const classType = normalizeClassType(args.class_type);
        const rawPkg = Number(args.package_size);
        const packageSize = Number.isFinite(rawPkg) && rawPkg > 0 ? Math.round(rawPkg) : 8;
        const notesText = String(args.notes ?? '').trim();
        const feePlan =
          String(args.fee_plan ?? '').trim() ||
          DEFAULT_FEE_PLAN_BY_TYPE[classType] ||
          'Online Group of 8';
        const rawBal = args.balance_classes;
        const balanceClasses =
          rawBal !== undefined && rawBal !== null && rawBal !== '' && Number.isFinite(Number(rawBal))
            ? Math.round(Number(rawBal) * 100) / 100
            : /due\s+after/i.test(notesText)
              ? packageSize
              : 0;
        const batchStartDate = String(args.batch_start_date ?? '').trim() || null;
        const country = String(args.country ?? '').trim() || 'India';
        const timezone =
          String(args.timezone ?? '').trim() ||
          (country.toLowerCase().includes('usa') || country.toLowerCase().includes('united states')
            ? 'America/New_York'
            : 'Asia/Kolkata');
        const rawCurrency = String(args.currency ?? 'INR').trim().toUpperCase();
        const currency = VALID_CURRENCIES.has(rawCurrency) ? rawCurrency : 'INR';
        const rawStatus = String(args.status ?? 'active').trim().toLowerCase();
        const status = VALID_STUDENT_STATUSES.has(rawStatus) ? rawStatus : 'active';

        const summaryLines = [
          `Student: ${fullName}`,
          `Coach: ${resolvedCoachDisplay}`,
          `Program: ${feePlan} (${classType})`,
          `Start Date: ${batchStartDate ?? today.isoDate}`,
          `Batch Size: ${packageSize} classes · Opening Balance: ${balanceClasses}`,
          `Location/Currency: ${country} · ${timezone} · ${currency}`,
          ...(notesText ? [`Notes: ${notesText}`] : []),
        ];

        return jsonResponse({
          requires_confirmation: true,
          action: 'create_student',
          summary: summaryLines.join('\n'),
          params: {
            full_name: fullName,
            assigned_coach_id: resolvedCoachId,
            coach_display: resolvedCoachDisplay,
            class_type: classType,
            fee_plan: feePlan,
            batch_start_date: batchStartDate,
            package_size: packageSize,
            balance_classes: balanceClasses,
            country,
            timezone,
            currency,
            parent_name: String(args.parent_name ?? '').trim() || null,
            parent_phone: String(args.parent_phone ?? '').trim() || null,
            email: String(args.email ?? '').trim() || null,
            status,
            notes: notesText || null,
          },
          reply: `Please confirm creating **${fullName}** in the main **Students** roster:`,
        });
      }

      // WRITE TOOL 2 (CONFIRMATION REQUIRED — DO NOT EXECUTE YET)
      if (name === 'update_pawn_payment') {
        const pawnStudentId = String(args.pawn_student_id ?? '').trim();
        const monthLabel = String(args.month_label ?? today.monthYear).trim();
        const paymentText = String(args.payment_text ?? '').trim();

        const { data: stu } = await adminClient
          .from('pawn_batch_students')
          .select('id, student_name, batch_label, status')
          .eq('id', pawnStudentId)
          .maybeSingle();

        if (!stu) {
          contents.push({ role: 'model', parts: modelContent.parts });
          contents.push({
            role: 'user',
            parts: [
              {
                functionResponse: {
                  name,
                  response: { error: `No student found for UUID "${pawnStudentId}". Call search_pawn_student first.` },
                },
              },
            ],
          });
          continue;
        }

        const { data: existingPay } = await adminClient
          .from('pawn_batch_payments')
          .select('payment_text')
          .eq('pawn_student_id', pawnStudentId)
          .eq('month_label', monthLabel)
          .maybeSingle();

        const prevText = existingPay?.payment_text ?? '(blank)';
        const nextTextDisplay = paymentText || '(clear cell)';

        return jsonResponse({
          requires_confirmation: true,
          action: 'update_pawn_payment',
          summary: `Update ${stu.student_name}${stu.batch_label ? ` (${stu.batch_label})` : ''} · ${monthLabel}: "${prevText}" → "${nextTextDisplay}"`,
          params: {
            pawn_student_id: stu.id,
            student_name: stu.student_name,
            batch_label: stu.batch_label,
            month_label: monthLabel,
            previous_text: prevText,
            payment_text: paymentText,
          },
          reply: `I found **${stu.student_name}**${stu.batch_label ? ` (${stu.batch_label})` : ''}. Please confirm this payment update before I save it to Supabase:`,
        });
      }

      // WRITE TOOL 3 (CONFIRMATION REQUIRED — DO NOT EXECUTE YET)
      if (name === 'update_pawn_student_status') {
        const pawnStudentId = String(args.pawn_student_id ?? '').trim();
        const status = String(args.status ?? '').trim().toLowerCase();

        if (status !== 'active' && status !== 'inactive') {
          return jsonResponse({ reply: 'Status must be either "active" or "inactive".' });
        }

        const { data: stu } = await adminClient
          .from('pawn_batch_students')
          .select('id, student_name, batch_label, status')
          .eq('id', pawnStudentId)
          .maybeSingle();

        if (!stu) {
          contents.push({ role: 'model', parts: modelContent.parts });
          contents.push({
            role: 'user',
            parts: [
              {
                functionResponse: {
                  name,
                  response: { error: `No student found for UUID "${pawnStudentId}". Call search_pawn_student first.` },
                },
              },
            ],
          });
          continue;
        }

        return jsonResponse({
          requires_confirmation: true,
          action: 'update_pawn_student_status',
          summary: `Change ${stu.student_name}${stu.batch_label ? ` (${stu.batch_label})` : ''} status: ${stu.status} → ${status}`,
          params: {
            pawn_student_id: stu.id,
            student_name: stu.student_name,
            batch_label: stu.batch_label,
            previous_status: stu.status,
            status,
          },
          reply: `Please confirm moving **${stu.student_name}** from **${stu.status}** to **${status}**:`,
        });
      }

      return jsonResponse({ reply: `Unsupported tool call requested: ${name}` });
    }

    return jsonResponse({
      reply: 'The command took too many steps. Please try a more specific request.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return jsonResponse({ error: message }, 500);
  }
});

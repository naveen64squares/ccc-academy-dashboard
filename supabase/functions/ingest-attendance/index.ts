import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type AttendanceStatus =
  | 'present'
  | 'absent_excused'
  | 'absent_unexcused'
  | 'rescheduled'
  | 'holiday';

interface IngestPayload {
  coach_email?: string;
  coach_name?: string;
  coach?: string;
  student_name?: string;
  student?: string;
  session_date?: string;
  class_date?: string;
  date?: string;
  session_time?: string;
  class_time?: string;
  time?: string;
  duration_minutes?: number | string;
  duration?: number | string;
  duration_of_class?: number | string;
  class_duration?: number | string;
  'Duration of class'?: number | string;
  topic?: string;
  topic_covered?: string;
  notes?: string;
  status?: string;
  deduct_class?: boolean;
  date_order?: 'MDY' | 'DMY';
  coach_override?: boolean;
}

interface CoachRow {
  id: string;
  profile_id: string | null;
  name: string;
  title: string | null;
  email: string;
  rate_type: 'hourly' | 'monthly';
  hourly_or_monthly_rate: number | null;
  currency: string;
  active: boolean;
}

interface StudentRow {
  id: string;
  full_name: string;
  assigned_coach_id: string | null;
  primary_batch_id: string | null;
}

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeText(value: string | null | undefined): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanStudentName(raw: string): string {
  return String(raw ?? '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\s*[-–—]\s*(?:group(?:\s+session)?|batch|private|1[- ]?on[- ]?1|online|offline|trial|demo)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCoachName(raw: string): string {
  return String(raw ?? '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^(?:coach|gm|im|wgm|wim|fm|wfm|cm|nm|fide\s+trainer)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseSessionDate(raw: string, order: 'MDY' | 'DMY' = 'MDY'): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;

  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${pad2(Number(iso[2]))}-${pad2(Number(iso[3]))}`;
  }

  const parts = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (parts) {
    const a = Number(parts[1]);
    const b = Number(parts[2]);
    let y = Number(parts[3]);
    if (y < 100) y += 2000;
    let m = order === 'DMY' ? b : a;
    let d = order === 'DMY' ? a : b;
    if (m > 12 && d <= 12) {
      const tmp = m;
      m = d;
      d = tmp;
    }
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`;
  }
  return null;
}

function parseSessionTime(raw: string | undefined): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;

  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (ampm) {
    let h = Number(ampm[1]);
    const min = Number(ampm[2]);
    const suffix = ampm[4].toUpperCase();
    if (suffix === 'PM' && h !== 12) h += 12;
    if (suffix === 'AM' && h === 12) h = 0;
    return `${pad2(h)}:${pad2(min)}`;
  }

  const h24 = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (h24) return `${pad2(Number(h24[1]))}:${pad2(Number(h24[2]))}`;
  return null;
}

function parseDurationMinutes(raw: number | string | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  const s = String(raw).trim();
  const hrMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:hr|hrs|hour|hours)\b/i);
  if (hrMatch) return Math.round(Number(hrMatch[1]) * 60);
  const numMatch = s.match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const val = Math.round(Number(numMatch[1]));
    return val > 0 ? val : null;
  }
  return null;
}

function calculateClassesDeducted(
  shouldDeduct: boolean,
  durationMinutes: number | null,
  fallbackText: string,
): number {
  if (!shouldDeduct) return 0;
  if (durationMinutes !== null && durationMinutes > 0) {
    return Math.round((durationMinutes / 60) * 100) / 100;
  }
  // Fallback when duration_minutes is omitted: inspect topic/notes for "<N> mins"
  const noteMinMatch = fallbackText.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes)\b/i);
  if (noteMinMatch) {
    const mins = Number(noteMinMatch[1]);
    if (Number.isFinite(mins) && mins > 0) {
      return Math.round((mins / 60) * 100) / 100;
    }
  }
  return 1;
}

function normalizeStatus(raw: string | undefined): AttendanceStatus {
  const val = normalizeText(raw);
  if (!val || val === 'present' || val === 'completed') return 'present';
  if (val.includes('excused')) return 'absent_excused';
  if (val.includes('absent')) return 'absent_unexcused';
  if (val.includes('resched')) return 'rescheduled';
  if (val.includes('holiday')) return 'holiday';
  return 'present';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detects an unambiguous coach name embedded directly inside a student/batch name
 * (e.g., "Pawn 1 batch - Subashree" -> Coach Subashree).
 */
function resolveCoachFromStudentName(
  rawStudentName: string,
  fullStudentName: string,
  coaches: CoachRow[],
): CoachRow | undefined {
  const haystack = normalizeText(`${rawStudentName} ${fullStudentName}`);
  if (!haystack) return undefined;

  const matches = coaches.filter((c) => {
    const cleaned = normalizeText(cleanCoachName(c.name));
    if (cleaned.length < 3) return false;
    const regex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(cleaned)}([^a-z0-9]|$)`, 'i');
    return regex.test(haystack);
  });

  if (matches.length === 1) return matches[0];
  if (matches.length > 1) return undefined;

  // Fallback: match unique coach first name (length >= 4) when DB stores full name like "Subashree S"
  const firstNameMatches = coaches.filter((c) => {
    const first = normalizeText(cleanCoachName(c.name)).split(' ')[0] ?? '';
    if (first.length < 4) return false;
    const regex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(first)}([^a-z0-9]|$)`, 'i');
    return regex.test(haystack);
  });

  return firstNameMatches.length === 1 ? firstNameMatches[0] : undefined;
}

function suggestCloseNames(target: string, pool: string[]): string[] {
  const needle = normalizeText(target);
  if (!needle) return [];
  const firstToken = needle.split(' ')[0] ?? '';
  return pool
    .filter((name) => {
      const n = normalizeText(name);
      return (
        n.includes(needle) ||
        needle.includes(n) ||
        (firstToken.length >= 3 && n.includes(firstToken))
      );
    })
    .slice(0, 5);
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
    const webhookSecret = Deno.env.get('ATTENDANCE_WEBHOOK_SECRET');

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { error: 'Server configuration error: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.' },
        500,
      );
    }

    // Security check: accept either matching x-webhook-secret OR Bearer service role key
    const providedSecret = req.headers.get('x-webhook-secret')?.trim();
    const authHeader = (req.headers.get('Authorization') ?? '').trim();
    const providedBearer = authHeader.replace(/^Bearer\s+/i, '').trim();

    const secretMatches = Boolean(webhookSecret && providedSecret === webhookSecret);
    const serviceKeyMatches = Boolean(providedBearer && providedBearer === serviceRoleKey);

    if (webhookSecret) {
      if (!secretMatches && !serviceKeyMatches) {
        return jsonResponse(
          { error: 'Unauthorized: invalid or missing x-webhook-secret header.' },
          401,
        );
      }
    } else if (!serviceKeyMatches) {
      return jsonResponse(
        {
          error:
            'Unauthorized: configure ATTENDANCE_WEBHOOK_SECRET or pass Authorization: Bearer <service_role_key>.',
        },
        401,
      );
    }

    let body: IngestPayload;
    try {
      body = (await req.json()) as IngestPayload;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const rawStudentName = String(body.student_name ?? body.student ?? '').trim();
    const cleanedStudent = cleanStudentName(rawStudentName);
    const rawDate = String(body.session_date ?? body.class_date ?? body.date ?? '').trim();
    const sessionDate = parseSessionDate(rawDate, body.date_order ?? 'MDY');
    const rawTime = body.session_time ?? body.class_time ?? body.time;
    const sessionTime = parseSessionTime(rawTime);
    const rawDuration =
      body.duration_minutes ??
      body.duration ??
      body.duration_of_class ??
      body.class_duration ??
      body['Duration of class'];
    const durationMinutes = parseDurationMinutes(rawDuration);
    const topic = String(body.topic_covered ?? body.topic ?? body.notes ?? '').trim();
    const status = normalizeStatus(body.status);
    const shouldDeduct = body.deduct_class !== false && status === 'present';

    if (!cleanedStudent) {
      return jsonResponse({ error: 'Missing required field: student_name.' }, 400);
    }
    if (!sessionDate) {
      return jsonResponse(
        { error: `Invalid or missing session_date: "${rawDate}". Expected YYYY-MM-DD or MM/DD/YYYY.` },
        400,
      );
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Fetch students & coaches once for fast dynamic matching
    const [studentsRes, coachesRes, profilesRes] = await Promise.all([
      adminClient.from('students').select('id, full_name, assigned_coach_id, primary_batch_id').limit(2000),
      adminClient
        .from('coaches')
        .select('id, profile_id, name, title, email, rate_type, hourly_or_monthly_rate, currency, active')
        .limit(500),
      adminClient.from('profiles').select('id, email, full_name, role').eq('role', 'coach').limit(500),
    ]);

    if (studentsRes.error) {
      return jsonResponse({ error: `Database error fetching students: ${studentsRes.error.message}` }, 500);
    }
    if (coachesRes.error) {
      return jsonResponse({ error: `Database error fetching coaches: ${coachesRes.error.message}` }, 500);
    }

    const students = (studentsRes.data ?? []) as StudentRow[];
    const coaches = (coachesRes.data ?? []) as CoachRow[];
    const coachProfiles = (profilesRes.data ?? []) as Array<{
      id: string;
      email: string;
      full_name: string;
      role: string;
    }>;

    // 2. Match student (case-insensitive after stripping "- Group(Mali)", "(USA)", etc.)
    const normStudent = normalizeText(cleanedStudent);
    const matchedStudent = students.find((s) => normalizeText(s.full_name) === normStudent);

    if (!matchedStudent) {
      const suggestions = suggestCloseNames(
        cleanedStudent,
        students.map((s) => s.full_name),
      );
      return jsonResponse(
        {
          error: `Student not found: "${cleanedStudent}" (raw: "${rawStudentName}")`,
          suggestions,
        },
        404,
      );
    }

    // 3. Dynamically resolve coach (never hardcoded!)
    //    Priority:
    //      1) Unambiguous coach name embedded in student/batch name (e.g. "Pawn 1 batch - Subashree"),
    //         unless payload explicitly passes coach_override: true.
    //      2) Incoming coach_email / coach_name from webhook payload.
    //      3) Student's assigned_coach_id in public.students.
    const rawCoachEmail = normalizeText(body.coach_email);
    const rawCoachName = String(body.coach_name ?? body.coach ?? '').trim();
    const cleanedCoach = cleanCoachName(rawCoachName);
    const normCoach = normalizeText(cleanedCoach);

    const coachFromStudentName = resolveCoachFromStudentName(
      rawStudentName,
      matchedStudent.full_name,
      coaches,
    );

    let matchedCoach: CoachRow | undefined;

    if (!body.coach_override && coachFromStudentName) {
      matchedCoach = coachFromStudentName;
    } else if (rawCoachEmail) {
      matchedCoach = coaches.find((c) => normalizeText(c.email) === rawCoachEmail);
      if (!matchedCoach) {
        // Fallback: match via public.profiles email -> coaches.profile_id
        const prof = coachProfiles.find((p) => normalizeText(p.email) === rawCoachEmail);
        if (prof) {
          matchedCoach = coaches.find((c) => c.profile_id === prof.id);
        }
      }
      if (!matchedCoach) {
        return jsonResponse(
          {
            error: `Coach not found for coach_email: "${body.coach_email}"`,
            available_coaches: coaches.map((c) => `${c.name} <${c.email}>`),
          },
          404,
        );
      }
    } else if (normCoach) {
      // Exact case-insensitive match first (with or without title/Coach prefix)
      matchedCoach = coaches.find((c) => {
        const cName = normalizeText(c.name);
        const cFull = normalizeText(`${c.title ?? ''} ${c.name}`);
        const cCleaned = normalizeText(cleanCoachName(c.name));
        return cName === normCoach || cFull === normCoach || cCleaned === normCoach;
      });

      // Safe substring match if single unambiguous coach matches (e.g. "Santhosh" -> "Santhosh Kumar")
      if (!matchedCoach) {
        const partialMatches = coaches.filter((c) => {
          const cName = normalizeText(c.name);
          return cName.includes(normCoach) || normCoach.includes(cName);
        });
        if (partialMatches.length === 1) {
          matchedCoach = partialMatches[0];
        } else if (partialMatches.length > 1) {
          return jsonResponse(
            {
              error: `Ambiguous coach_name "${rawCoachName}" matched multiple coaches. Pass coach_email or full name.`,
              matches: partialMatches.map((c) => `${c.name} <${c.email}>`),
            },
            409,
          );
        }
      }

      if (!matchedCoach) {
        const suggestions = suggestCloseNames(
          cleanedCoach,
          coaches.map((c) => c.name),
        );
        return jsonResponse(
          {
            error: `Coach not found: "${rawCoachName}" (cleaned: "${cleanedCoach}")`,
            suggestions,
          },
          404,
        );
      }
    } else if (matchedStudent.assigned_coach_id) {
      // Fallback: student's assigned coach
      matchedCoach = coaches.find((c) => c.id === matchedStudent.assigned_coach_id);
    }

    if (!matchedCoach) {
      return jsonResponse(
        {
          error:
            `No coach specified (coach_email/coach_name missing) and student "${matchedStudent.full_name}" has no assigned_coach_id.`,
        },
        400,
      );
    }

    // 4. Duplicate guard (student_id + session_date + session_time HH:MM)
    const { data: existingLogs } = await adminClient
      .from('attendance_logs')
      .select('id, session_time')
      .eq('student_id', matchedStudent.id)
      .eq('session_date', sessionDate);

    const targetTimeKey = sessionTime ? sessionTime.slice(0, 5) : '';
    const duplicate = (existingLogs ?? []).find((row) => {
      const rowKey = row.session_time ? String(row.session_time).slice(0, 5) : '';
      return rowKey === targetTimeKey;
    });

    if (duplicate) {
      return jsonResponse({
        success: true,
        duplicate: true,
        message: 'Synced (already exists)',
        attendance_id: duplicate.id,
        student: { id: matchedStudent.id, full_name: matchedStudent.full_name },
        coach: { id: matchedCoach.id, name: matchedCoach.name },
        session_date: sessionDate,
        session_time: sessionTime,
      });
    }

    const fallbackDurationText = `${topic} ${String(body.notes ?? '')}`;
    const classesDeducted = calculateClassesDeducted(
      shouldDeduct,
      durationMinutes,
      fallbackDurationText,
    );
    // Scale coach_fee proportionally by class duration (e.g., 30 mins = 0.5x, 60 mins = 1x, 90 mins = 1.5x)
    const feeMultiplier =
      status === 'present'
        ? calculateClassesDeducted(true, durationMinutes, fallbackDurationText)
        : 0;

    // 5. Calculate read-only per-class coach_fee from Master Admin's coach configuration
    let computedCoachFee = 0;
    if (
      status === 'present' &&
      matchedCoach.rate_type === 'hourly' &&
      matchedCoach.hourly_or_monthly_rate !== null &&
      Number.isFinite(Number(matchedCoach.hourly_or_monthly_rate)) &&
      Number(matchedCoach.hourly_or_monthly_rate) > 0
    ) {
      computedCoachFee =
        Math.round(Number(matchedCoach.hourly_or_monthly_rate) * feeMultiplier * 100) / 100;
    }

    const notesParts: string[] = [];
    if (durationMinutes) notesParts.push(`${durationMinutes} mins`);
    if (topic) notesParts.push(topic);
    const notesText = notesParts.length > 0 ? notesParts.join(' · ') : null;

    const insertPayload = {
      student_id: matchedStudent.id,
      coach_id: matchedCoach.id,
      batch_id: matchedStudent.primary_batch_id ?? null,
      session_date: sessionDate,
      session_time: sessionTime,
      status,
      classes_deducted: classesDeducted,
      coach_fee: computedCoachFee,
      notes: notesText,
    };

    const { data: created, error: insertError } = await adminClient
      .from('attendance_logs')
      .insert([insertPayload])
      .select('id, session_date, session_time, status, classes_deducted, coach_fee')
      .single();

    if (insertError) {
      return jsonResponse(
        { error: `Failed to insert attendance log: ${insertError.message}` },
        500,
      );
    }

    return jsonResponse({
      success: true,
      message: `Synced (${matchedCoach.name} · ${matchedStudent.full_name})`,
      attendance_id: created.id,
      student: { id: matchedStudent.id, full_name: matchedStudent.full_name },
      coach: { id: matchedCoach.id, name: matchedCoach.name },
      session_date: created.session_date,
      session_time: created.session_time,
      status: created.status,
      classes_deducted: created.classes_deducted,
      coach_fee: created.coach_fee,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return jsonResponse({ error: message }, 500);
  }
});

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

const REDIRECT_URL = 'https://portal.coimbatorechesscentre.com';

interface InviteRequestBody {
  email?: string;
  role?: string;
  full_name?: string;
  record_id?: string;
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

Deno.serve(async (req: Request) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed. Use POST.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(
        { error: 'Server configuration error: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.' },
        500,
      );
    }

    // 1. Verify Authorization header and caller identity
    const authHeader = req.headers.get('Authorization') ?? req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Unauthorized: missing bearer token.' }, 401);
    }

    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Unauthorized: empty bearer token.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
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

    // 2. Verify caller is an authenticated Master Admin
    const { data: callerProfile, error: profileError } = await adminClient
      .from('profiles')
      .select('role')
      .eq('id', caller.id)
      .maybeSingle();

    if (profileError) {
      return jsonResponse(
        { error: `Failed to verify caller role: ${profileError.message}` },
        500,
      );
    }

    const isMasterAdmin =
      callerProfile?.role === 'master_admin' ||
      (!callerProfile && MASTER_ADMIN_EMAILS.has(callerEmail));

    if (!isMasterAdmin) {
      return jsonResponse(
        { error: 'Forbidden: only Master Admins can invite users.' },
        403,
      );
    }

    // 3. Parse and validate request payload
    let body: InviteRequestBody;
    try {
      body = (await req.json()) as InviteRequestBody;
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }

    const email = (body.email ?? '').trim().toLowerCase();
    const role = (body.role ?? '').trim().toLowerCase();
    const fullName = (body.full_name ?? '').trim();
    const recordId = (body.record_id ?? '').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Please provide a valid email address.' }, 400);
    }

    if (role !== 'coach' && role !== 'student') {
      return jsonResponse({ error: "Invalid role. Must be 'coach' or 'student'." }, 400);
    }

    if (!fullName) {
      return jsonResponse({ error: 'full_name is required.' }, 400);
    }

    if (!recordId) {
      return jsonResponse({ error: 'record_id is required.' }, 400);
    }

    // 4. Send Supabase Auth invitation email using service role key
    const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(
      email,
      {
        data: {
          role,
          name: fullName,
          full_name: fullName,
        },
        redirectTo: REDIRECT_URL,
      },
    );

    if (inviteError) {
      return jsonResponse(
        { error: `Failed to send invite email: ${inviteError.message}` },
        400,
      );
    }

    // 5. Update matching row's email (and link profile_id) in public.coaches or public.students
    const targetTable = role === 'coach' ? 'coaches' : 'students';
    const updatePayload: Record<string, unknown> = { email };
    if (inviteData?.user?.id) {
      updatePayload.profile_id = inviteData.user.id;
    }
    const { data: updatedRow, error: updateError } = await adminClient
      .from(targetTable)
      .update(updatePayload)
      .eq('id', recordId)
      .select('id, email, profile_id')
      .maybeSingle();

    if (updateError) {
      return jsonResponse(
        {
          error: `Invite email was sent to ${email}, but updating ${targetTable}.email failed: ${updateError.message}`,
          invite_sent: true,
          user_id: inviteData?.user?.id ?? null,
        },
        400,
      );
    }

    if (!updatedRow) {
      return jsonResponse(
        {
          error: `Invite email was sent to ${email}, but no matching row was found in ${targetTable} for id ${recordId}.`,
          invite_sent: true,
          user_id: inviteData?.user?.id ?? null,
        },
        404,
      );
    }

    return jsonResponse({
      success: true,
      message: `Invite sent to ${email}`,
      email,
      role,
      table: targetTable,
      record_id: recordId,
      user_id: inviteData?.user?.id ?? null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    return jsonResponse({ error: message }, 500);
  }
});

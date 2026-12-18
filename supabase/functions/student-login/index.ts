// Supabase Edge Function: student-login
// Securely authenticates students via Team ID + Register Number on the server side
// without exposing service_role keys or student credentials to the frontend.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { teamId, registerNumber } = await req.json();

    if (!teamId || !registerNumber) {
      return new Response(
        JSON.stringify({ error: 'Team ID and Register Number are required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const normalizedTeam = String(teamId).trim().toUpperCase();
    const normalizedReg = String(registerNumber).trim().toUpperCase();

    // Verify team + student membership + active student role
    const { data: student, error: studentErr } = await adminClient
      .from('students')
      .select('id, user_id, register_number, profiles!inner(email, full_name)')
      .ilike('register_number', normalizedReg)
      .single();

    if (studentErr || !student) {
      return new Response(
        JSON.stringify({ error: 'Invalid Team ID or Register Number. Check your allotment letter or contact your coordinator.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: membership, error: memberErr } = await adminClient
      .from('team_members')
      .select('team_id, teams!inner(team_code, status)')
      .eq('student_id', student.id)
      .ilike('teams.team_code', normalizedTeam)
      .single();

    if (memberErr || !membership) {
      return new Response(
        JSON.stringify({ error: 'Register Number does not match the specified Team ID.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: roleRow } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', student.user_id)
      .eq('role', 'student')
      .eq('is_active', true)
      .single();

    if (!roleRow) {
      return new Response(
        JSON.stringify({ error: 'Your student account is not authorized for portal access.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Generate a one-time magic link token_hash for the frontend to exchange via verifyOtp
    const email = (student.profiles as unknown as { email: string }).email;
    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });

    if (linkErr || !linkData?.properties?.hashed_token) {
      return new Response(
        JSON.stringify({ error: 'Unable to establish authenticated session.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        email,
        token_hash: linkData.properties.hashed_token,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected server error.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

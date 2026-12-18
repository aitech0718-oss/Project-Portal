// Supabase Edge Function: reviewer-login
// Authenticates external or internal reviewers by reviewer_code + password
// without exposing reviewer directory or service_role keys to the frontend.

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
    const { reviewerCode, password } = await req.json();
    if (!reviewerCode || !password) {
      return new Response(JSON.stringify({ error: 'Reviewer ID and password are required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: rev, error: revErr } = await adminClient
      .from('reviewer_accounts')
      .select('user_id, profiles!inner(email)')
      .ilike('reviewer_code', String(reviewerCode).trim())
      .single();

    if (revErr || !rev) {
      return new Response(JSON.stringify({ error: 'Invalid reviewer credential ID.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const email = (rev.profiles as unknown as { email: string }).email;
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: signData, error: signErr } = await authClient.auth.signInWithPassword({ email, password });
    if (signErr || !signData.session) {
      return new Response(JSON.stringify({ error: 'Invalid reviewer password.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ session: signData.session }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unexpected server error.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

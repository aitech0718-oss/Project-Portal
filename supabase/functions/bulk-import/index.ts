// Supabase Edge Function: bulk-import
// Coordinator-only batch import for Students and Faculty CSV records.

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
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    const authHeader = req.headers.get('Authorization') || '';
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Verify caller is an active coordinator
    const { data: roleRow } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'coordinator')
      .eq('is_active', true)
      .maybeSingle();

    if (!roleRow) {
      return new Response(JSON.stringify({ error: 'Only Coordinators can perform bulk imports.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { type, rows } = await req.json();
    if (!['students', 'faculty'].includes(type) || !Array.isArray(rows)) {
      return new Response(JSON.stringify({ error: 'Invalid import payload.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let imported = 0;
    const failures: Array<{ row: number; error: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      try {
        const email = String(r.email || '').trim().toLowerCase();
        const fullName = String(r.full_name || '').trim();
        if (!email || !fullName) throw new Error('Missing email or full_name');

        const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
          email,
          email_confirm: true,
          password: crypto.randomUUID(),
          user_metadata: { full_name: fullName },
        });
        if (createErr || !created.user) throw new Error(createErr?.message || 'Auth creation failed');

        const uid = created.user.id;
        await adminClient.from('profiles').insert({
          id: uid,
          full_name: fullName,
          email,
          department: r.department || 'CSE',
        });

        if (type === 'students') {
          await adminClient.from('user_roles').insert({ user_id: uid, role: 'student' });
          await adminClient.from('students').insert({
            user_id: uid,
            register_number: String(r.register_number).trim().toUpperCase(),
            department: r.department || 'CSE',
            year: Number(r.year) || 4,
            semester: Number(r.semester) || 8,
            section: r.section || 'A',
            batch: r.batch || '2023-2027',
          });
        } else {
          await adminClient.from('user_roles').insert({ user_id: uid, role: 'supervisor' });
          await adminClient.from('faculty').insert({
            user_id: uid,
            employee_id: String(r.employee_id).trim().toUpperCase(),
            department: r.department || 'CSE',
            designation: r.designation || 'Assistant Professor',
            max_teams: Number(r.max_teams) || 5,
          });
        }
        imported++;
      } catch (e) {
        failures.push({ row: i + 1, error: e instanceof Error ? e.message : 'Unknown error' });
      }
    }

    await adminClient.from('activity_logs').insert({
      actor_id: user.id,
      actor_role: 'coordinator',
      action: `bulk_import_${type}`,
      entity_type: type,
      details: { imported, failed: failures.length },
    });

    return new Response(JSON.stringify({ imported, failures }), {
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

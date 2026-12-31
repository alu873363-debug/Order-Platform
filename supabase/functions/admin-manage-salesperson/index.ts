// Supabase Edge Function: admin-manage-salesperson
// Safely creates, updates, resets PIN/password, or disables salesperson Auth accounts
// while keeping SUPABASE_SERVICE_ROLE_KEY strictly inside Supabase's managed server runtime.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://order-platform.alu873363.workers.dev',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CODE_RE = /^SP-\d{2,6}$/;

function getAllowedOrigins(): string[] {
  const extra = String(Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]));
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = (req.headers.get('Origin') || '').trim().replace(/\/+$/, '');
  const allowed = getAllowedOrigins();
  const matchedOrigin = origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    'Access-Control-Allow-Origin': matchedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function json(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...buildCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  const origin = (req.headers.get('Origin') || '').trim().replace(/\/+$/, '');
  const allowed = getAllowedOrigins();
  if (origin && !allowed.includes(origin)) {
    return json(req, { success: false, message: 'Origin not allowed.' }, 403);
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return json(req, { success: false, message: 'Method not allowed.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json(req, { success: false, message: 'Service is temporarily unavailable.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return json(req, { success: false, message: 'Sign in required.' }, 401);
    }

    // Verify caller identity using their own JWT (never trust client-sent role claims)
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
      error: authErr,
    } = await userClient.auth.getUser();

    if (authErr || !caller) {
      return json(req, { success: false, message: 'Invalid or expired session.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, status')
      .eq('id', caller.id)
      .maybeSingle();

    if (!callerProfile || callerProfile.role !== 'admin' || callerProfile.status !== 'Active') {
      return json(req, { success: false, message: 'Active Administrator access is required.' }, 403);
    }

    let payload: Record<string, unknown>;
    try {
      payload = (await req.json()) as Record<string, unknown>;
    } catch {
      return json(req, { success: false, message: 'Invalid request body.' }, 400);
    }

    const action = String(payload?.action || '').trim();

    if (action === 'create') {
      const name = String(payload?.name || '').trim();
      const email = String(payload?.email || '').trim().toLowerCase();
      const pin = String(payload?.pin || '').trim();
      const status = payload?.status === 'Inactive' ? 'Inactive' : 'Active';

      if (!name || name.length > 80) {
        return json(req, { success: false, message: 'Enter a valid name (1-80 characters).' }, 400);
      }
      if (!email || email.length > 160 || !EMAIL_RE.test(email)) {
        return json(req, { success: false, message: 'Enter a valid email address.' }, 400);
      }
      if (pin.length < 6 || pin.length > 128) {
        return json(req, { success: false, message: 'PIN / password must be 6-128 characters.' }, 400);
      }

      const { data: existingProfiles } = await adminClient
        .from('profiles')
        .select('code')
        .eq('role', 'salesperson');

      const maxNum = (existingProfiles || []).reduce((max, row) => {
        const n = Number(String(row.code || '').replace(/\D/g, '')) || 0;
        return Math.max(max, n);
      }, 0);
      const nextCode = `SP-${String(maxNum + 1).padStart(2, '0')}`;

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password: pin,
        email_confirm: true,
        user_metadata: { name, code: nextCode },
      });

      if (createErr || !created.user) {
        const alreadyExists = /already|registered|exists/i.test(createErr?.message || '');
        return json(
          req,
          {
            success: false,
            message: alreadyExists
              ? 'An account with this email already exists.'
              : 'Could not create salesperson account.',
          },
          400
        );
      }

      const { error: profErr } = await adminClient.from('profiles').insert({
        id: created.user.id,
        code: nextCode,
        name,
        role: 'salesperson',
        status,
        email,
      });

      if (profErr) {
        await adminClient.auth.admin.deleteUser(created.user.id);
        return json(req, { success: false, message: 'Could not save salesperson profile.' }, 400);
      }

      return json(req, { success: true, code: nextCode });
    }

    if (action === 'update') {
      const code = String(payload?.id || '').trim().toUpperCase();
      const name = String(payload?.name || '').trim();
      const newPin = String(payload?.pin || '').trim();
      const status = payload?.status === 'Inactive' ? 'Inactive' : 'Active';

      if (!CODE_RE.test(code)) {
        return json(req, { success: false, message: 'Invalid salesperson ID.' }, 400);
      }
      if (!name || name.length > 80) {
        return json(req, { success: false, message: 'Enter a valid name (1-80 characters).' }, 400);
      }
      if (newPin && (newPin.length < 6 || newPin.length > 128)) {
        return json(req, { success: false, message: 'New PIN / password must be 6-128 characters.' }, 400);
      }

      const { data: target, error: findErr } = await adminClient
        .from('profiles')
        .select('id, role')
        .eq('code', code)
        .maybeSingle();

      if (findErr || !target || target.role !== 'salesperson') {
        return json(req, { success: false, message: 'Salesperson not found.' }, 404);
      }

      const { error: updErr } = await adminClient
        .from('profiles')
        .update({ name, status })
        .eq('id', target.id);

      if (updErr) {
        return json(req, { success: false, message: 'Could not update salesperson.' }, 400);
      }

      if (newPin) {
        const { error: pwErr } = await adminClient.auth.admin.updateUserById(target.id, {
          password: newPin,
        });
        if (pwErr) {
          return json(req, { success: false, message: 'Could not reset PIN / password.' }, 400);
        }
      }

      return json(req, { success: true });
    }

    if (action === 'disable') {
      const code = String(payload?.id || '').trim().toUpperCase();
      if (!CODE_RE.test(code)) {
        return json(req, { success: false, message: 'Invalid salesperson ID.' }, 400);
      }
      const { error } = await adminClient
        .from('profiles')
        .update({ status: 'Inactive' })
        .eq('code', code)
        .eq('role', 'salesperson');

      if (error) {
        return json(req, { success: false, message: 'Could not disable salesperson.' }, 400);
      }
      return json(req, { success: true });
    }

    return json(req, { success: false, message: 'Unknown action.' }, 400);
  } catch {
    return json(req, { success: false, message: 'Unexpected server error.' }, 500);
  }
});

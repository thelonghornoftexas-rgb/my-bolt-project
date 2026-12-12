import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const serviceClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );
    const url = new URL(req.url);

    // ── DELETE ACCOUNT ─────────────────────────────────────────────
    // Caller must present their own valid access token. Deletes the
    // user's messages and profile rows, then removes the auth user
    // (which cascades to the profile and connections).
    if (url.pathname.endsWith('/delete-account')) {
      const authHeader = req.headers.get('Authorization') ?? '';
      const token = authHeader.replace('Bearer ', '');
      if (!token) return json({ error: 'Sign in first to delete your account.' }, 401);

      const userClient = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        { global: { headers: { Authorization: authHeader } } },
      );
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) return json({ error: 'Session is invalid or expired. Sign in again.' }, 401);
      const userId = userData.user.id;

      // Remove chat messages (no FK cascade on these columns).
      const delMsg = await serviceClient
        .from('messages')
        .delete()
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);
      if (delMsg.error) return json({ error: 'Could not remove your messages. Nothing was deleted — try again.' }, 500);

      // Remove passkey credentials if the table exists.
      await serviceClient.from('passkey_credentials').delete().eq('user_id', userId);

      const { error: authDelErr } = await serviceClient.auth.admin.deleteUser(userId);
      if (authDelErr) return json({ error: 'Could not fully remove the account. Contact your election admin.' }, 500);

      return json({ success: true });
    }

    // ── RESET PASSWORD (admin-issued code) ─────────────────────────
    // Body: { username, code, newPassword }. The code must match an
    // unexpired, unused admin-issued code (consumed atomically server
    // side), otherwise no password is changed.
    if (url.pathname.endsWith('/reset-password')) {
      const body = await req.json().catch(() => null);
      const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
      const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
      const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

      if (!username || !code || !newPassword) {
        return json({ error: 'Username, reset code, and new password are all required.' }, 400);
      }
      if (newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        return json({ error: 'New password must be at least 8 characters with letters and numbers.' }, 400);
      }

      // Atomically consume the code (marks it used on success).
      const { data: consumed, error: consumeErr } = await serviceClient
        .rpc('consume_password_reset_code', { p_username: username, p_code: code });
      if (consumeErr || consumed !== true) {
        return json({ error: 'That code is not valid for this username, or it has expired. Ask an election admin for a new one.' }, 403);
      }

      // Resolve the auth user from the profile username.
      const { data: profile, error: profileErr } = await serviceClient
        .from('profiles')
        .select('id')
        .eq('username', username)
        .maybeSingle();
      if (profileErr || !profile) {
        return json({ error: 'No account found with that username.' }, 404);
      }

      const { error: updateErr } = await serviceClient.auth.admin.updateUserById(profile.id, {
        password: newPassword,
      });
      if (updateErr) return json({ error: 'Could not update the password. Try again shortly.' }, 500);

      return json({ success: true });
    }

    return json({ error: 'Unknown action' }, 404);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});

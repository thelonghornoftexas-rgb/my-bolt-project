// ============================================================================
//  Candidate Admin Edge Function
//  Provides CRUD operations for ballot_candidates
//  Uses service_role key to bypass RLS, but EVERY request is first verified:
//  the caller's JWT must resolve to an authenticated user whose profile has
//  is_admin = true. Requests from regular voters (or anonymous callers) are
//  rejected with 401/403 before any data operation runs.
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

interface CandidateInput {
  candidate_name: string;
  party: string;
  contest_name: string;
  precinct_scope?: string;
  description?: string;
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  try {
    // ── Caller verification: must be a signed-in user with is_admin = true ──
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Not authorized' }, 401);
    }

    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Not authorized' }, 401);
    }

    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('is_admin')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (profErr || !profile?.is_admin) {
      return jsonResponse({ error: 'Forbidden — administrator access required' }, 403);
    }

    const url = new URL(req.url);
    const action = url.pathname.split('/').pop() || '';
    const method = req.method;

    // ── LIST: Get all candidates ─────────────────────────────────────────
    if (action === 'list' && method === 'GET') {
      const { data, error } = await supabase
        .from('ballot_candidates')
        .select('*')
        .order('candidate_name');

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ candidates: data }, 200);
    }

    // ── CREATE: Insert a new candidate ───────────────────────────────────
    if (action === 'create' && method === 'POST') {
      const body: CandidateInput = await req.json();

      if (!body.candidate_name?.trim()) {
        return jsonResponse({ error: 'Candidate name is required' }, 400);
      }
      if (!body.party?.trim()) {
        return jsonResponse({ error: 'Party is required' }, 400);
      }
      if (!body.contest_name?.trim()) {
        return jsonResponse({ error: 'Contest name is required' }, 400);
      }

      const { data, error } = await supabase
        .from('ballot_candidates')
        .insert({
          candidate_name: body.candidate_name.trim(),
          party: body.party.trim(),
          contest_name: body.contest_name.trim(),
          precinct_scope: body.precinct_scope?.trim() || 'all',
          description: body.description?.trim() || null,
        })
        .select()
        .single();

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ candidate: data }, 201);
    }

    // ── UPDATE: Update a candidate by ID ─────────────────────────────────
    if (action === 'update' && method === 'POST') {
      const { id, ...updates } = await req.json();

      if (!id) {
        return jsonResponse({ error: 'Candidate ID is required' }, 400);
      }

      const cleanUpdates: Record<string, string | null> = {};
      if (updates.candidate_name !== undefined) cleanUpdates.candidate_name = String(updates.candidate_name).trim();
      if (updates.party !== undefined) cleanUpdates.party = String(updates.party).trim();
      if (updates.contest_name !== undefined) cleanUpdates.contest_name = String(updates.contest_name).trim();
      if (updates.precinct_scope !== undefined) cleanUpdates.precinct_scope = String(updates.precinct_scope).trim();
      if (updates.description !== undefined) cleanUpdates.description = String(updates.description).trim() || null;

      const { data, error } = await supabase
        .from('ballot_candidates')
        .update(cleanUpdates)
        .eq('candidate_id', id)
        .select()
        .single();

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ candidate: data }, 200);
    }

    // ── DELETE: Delete a candidate by ID ─────────────────────────────────
    if (action === 'delete' && method === 'POST') {
      const { id } = await req.json();

      if (!id) {
        return jsonResponse({ error: 'Candidate ID is required' }, 400);
      }

      // First delete any ballots referencing this candidate
      await supabase
        .from('anonymous_ballot_box')
        .delete()
        .eq('candidate_id', id);

      const { error } = await supabase
        .from('ballot_candidates')
        .delete()
        .eq('candidate_id', id);

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ success: true }, 200);
    }

    return jsonResponse({ error: 'Unknown action' }, 404);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal error' },
      500,
    );
  }
});

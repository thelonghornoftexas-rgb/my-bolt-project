// ============================================================================
//  Candidate Admin Edge Function
//  Provides CRUD operations for ballot_candidates + election management.
//
//  Permission model:
//  - super_admin: can manage ANY election's candidates
//  - host: can manage candidates for elections they created
//  - collaborator: can manage candidates for elections they're added to
//
//  Every request verifies the caller's JWT and checks their role/ownership
//  before performing any data operation.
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
  election_id?: string;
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
    // ── Caller verification ──────────────────────────────────────────
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Not authorized' }, 401);
    }

    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Not authorized' }, 401);
    }

    const userId = userData.user.id;

    // Fetch the caller's profile to check role
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('role, is_admin')
      .eq('id', userId)
      .maybeSingle();

    if (profErr || !profile) {
      return jsonResponse({ error: 'Forbidden — profile not found' }, 403);
    }

    const isSuperAdmin = profile.role === 'super_admin' || profile.is_admin;

    const url = new URL(req.url);
    const action = url.pathname.split('/').pop() || '';
    const method = req.method;

    // ── Helper: check if user can manage a specific election ────────
    async function canManageElection(electionId: string): Promise<boolean> {
      if (isSuperAdmin) return true;
      // Check if they created the election
      const { data: election } = await supabase
        .from('elections')
        .select('created_by')
        .eq('election_id', electionId)
        .maybeSingle();
      if (election?.created_by === userId) return true;
      // Check if they're a collaborator
      const { data: adminRow } = await supabase
        .from('election_admins')
        .select('id')
        .eq('election_id', electionId)
        .eq('user_id', userId)
        .maybeSingle();
      return !!adminRow;
    }

    // ── LIST: Get all candidates for an election ────────────────────
    if (action === 'list' && method === 'GET') {
      const electionId = url.searchParams.get('election_id') || 'student-council-2026';
      const canAccess = await canManageElection(electionId);
      if (!canAccess) {
        return jsonResponse({ error: 'Forbidden — no access to this election' }, 403);
      }
      const { data, error } = await supabase
        .from('ballot_candidates')
        .select('*')
        .order('candidate_name');

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ candidates: data }, 200);
    }

    // ── CREATE: Insert a new candidate ──────────────────────────────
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

      const electionId = body.election_id || 'student-council-2026';
      const canAccess = await canManageElection(electionId);
      if (!canAccess) {
        return jsonResponse({ error: 'Forbidden — no access to this election' }, 403);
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

    // ── UPDATE: Update a candidate by ID ────────────────────────────
    if (action === 'update' && method === 'POST') {
      const { id, ...updates } = await req.json();

      if (!id) {
        return jsonResponse({ error: 'Candidate ID is required' }, 400);
      }

      const electionId = updates.election_id || 'student-council-2026';
      const canAccess = await canManageElection(electionId);
      if (!canAccess) {
        return jsonResponse({ error: 'Forbidden — no access to this election' }, 403);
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

    // ── DELETE: Delete a candidate by ID ────────────────────────────
    if (action === 'delete' && method === 'POST') {
      const { id, election_id } = await req.json();

      if (!id) {
        return jsonResponse({ error: 'Candidate ID is required' }, 400);
      }

      const electionId = election_id || 'student-council-2026';
      const canAccess = await canManageElection(electionId);
      if (!canAccess) {
        return jsonResponse({ error: 'Forbidden — no access to this election' }, 403);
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

    // ── ELECTION LIST: Get elections the caller can manage ──────────
    if (action === 'elections' && method === 'GET') {
      const { data: accessRows, error: accErr } = await supabase
        .from('my_election_access')
        .select('election_id, title, status, created_by, access_role')
        .order('title');

      if (accErr) return jsonResponse({ error: accErr.message }, 500);
      return jsonResponse({ elections: accessRows ?? [] }, 200);
    }

    // ── ADMIN LIST: Get collaborators for an election ───────────────
    if (action === 'admins' && method === 'GET') {
      const electionId = url.searchParams.get('election_id') || '';
      if (!electionId) {
        return jsonResponse({ error: 'election_id is required' }, 400);
      }
      const canAccess = await canManageElection(electionId);
      if (!canAccess) {
        return jsonResponse({ error: 'Forbidden — no access to this election' }, 403);
      }
      const { data, error } = await supabase
        .from('election_admins')
        .select('id, election_id, user_id, role, added_by, created_at')
        .eq('election_id', electionId)
        .order('created_at');

      if (error) return jsonResponse({ error: error.message }, 500);

      // Fetch usernames
      const userIds = (data ?? []).map((a: { user_id: string }) => a.user_id);
      let profileMap = new Map();
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, username, nickname')
          .in('id', userIds);
        profileMap = new Map((profiles ?? []).map((p: { id: string; username: string; nickname: string }) => [p.id, p]));
      }
      const result = (data ?? []).map((a: Record<string, unknown>) => ({
        ...a,
        username: profileMap.get(a.user_id as string)?.username,
        nickname: profileMap.get(a.user_id as string)?.nickname,
      }));
      return jsonResponse({ admins: result }, 200);
    }

    // ── ADD ADMIN: Add a collaborator to an election ────────────────
    if (action === 'add-admin' && method === 'POST') {
      const { election_id, username } = await req.json();
      if (!election_id || !username?.trim()) {
        return jsonResponse({ error: 'election_id and username are required' }, 400);
      }
      const canAccess = await canManageElection(election_id);
      if (!canAccess) {
        return jsonResponse({ error: 'Forbidden — no access to this election' }, 403);
      }

      // Look up the user
      const { data: targetProfile } = await supabase
        .from('profiles')
        .select('id')
        .ilike('username', username.trim())
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ error: `User "${username}" not found` }, 404);
      }

      const { data, error } = await supabase
        .from('election_admins')
        .insert({
          election_id,
          user_id: targetProfile.id,
          role: 'collaborator',
          added_by: userId,
        })
        .select()
        .single();

      if (error) {
        if (error.code === '23505') {
          return jsonResponse({ error: 'User is already a collaborator on this election' }, 409);
        }
        return jsonResponse({ error: error.message }, 500);
      }
      return jsonResponse({ admin: data }, 201);
    }

    // ── REMOVE ADMIN: Remove a collaborator ─────────────────────────
    if (action === 'remove-admin' && method === 'POST') {
      const { admin_id, election_id } = await req.json();
      if (!admin_id || !election_id) {
        return jsonResponse({ error: 'admin_id and election_id are required' }, 400);
      }
      const canAccess = await canManageElection(election_id);
      if (!canAccess) {
        return jsonResponse({ error: 'Forbidden — no access to this election' }, 403);
      }
      const { error } = await supabase
        .from('election_admins')
        .delete()
        .eq('id', admin_id);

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

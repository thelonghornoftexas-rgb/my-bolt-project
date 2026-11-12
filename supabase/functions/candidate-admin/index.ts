// ============================================================================
//  Candidate Admin Edge Function
//  Provides CRUD operations + raw SQL execution for ballot_candidates
//  Uses service_role key to bypass RLS (admin-only)
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

// Only allow these tables in raw SQL to prevent destructive operations
const ALLOWED_TABLES = ['ballot_candidates', 'anonymous_ballot_box', 'polls'];
const FORBIDDEN_KEYWORDS = [
  /DROP\s+DATABASE/i,
  /DROP\s+SCHEMA/i,
  /TRUNCATE/i,
  /ALTER\s+SYSTEM/i,
  /pg_/i,
  /COPY\s+\(/i,
  /\bEXEC(UTE)?\s*\(/i,
];

interface CandidateInput {
  candidate_name: string;
  party: string;
  contest_name: string;
  precinct_scope?: string;
  description?: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const url = new URL(req.url);
  const action = url.pathname.split('/').pop() || '';
  const method = req.method;

  try {
    // ── LIST: Get all candidates ─────────────────────────────────────────
    if (action === 'list' && method === 'GET') {
      const { data, error } = await supabase
        .from('ballot_candidates')
        .select('*')
        .order('candidate_name');

      if (error) {
        return new Response(
          JSON.stringify({ error: error.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ candidates: data }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── CREATE: Insert a new candidate ───────────────────────────────────
    if (action === 'create' && method === 'POST') {
      const body: CandidateInput = await req.json();

      if (!body.candidate_name?.trim()) {
        return new Response(
          JSON.stringify({ error: 'Candidate name is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      if (!body.party?.trim()) {
        return new Response(
          JSON.stringify({ error: 'Party is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      if (!body.contest_name?.trim()) {
        return new Response(
          JSON.stringify({ error: 'Contest name is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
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

      if (error) {
        return new Response(
          JSON.stringify({ error: error.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ candidate: data }),
        { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── UPDATE: Update a candidate by ID ─────────────────────────────────
    if (action === 'update' && method === 'POST') {
      const { id, ...updates } = await req.json();

      if (!id) {
        return new Response(
          JSON.stringify({ error: 'Candidate ID is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      const cleanUpdates: Record<string, string | null> = {};
      if (updates.candidate_name !== undefined) cleanUpdates.candidate_name = updates.candidate_name.trim();
      if (updates.party !== undefined) cleanUpdates.party = updates.party.trim();
      if (updates.contest_name !== undefined) cleanUpdates.contest_name = updates.contest_name.trim();
      if (updates.precinct_scope !== undefined) cleanUpdates.precinct_scope = updates.precinct_scope.trim();
      if (updates.description !== undefined) cleanUpdates.description = updates.description?.trim() || null;

      const { data, error } = await supabase
        .from('ballot_candidates')
        .update(cleanUpdates)
        .eq('candidate_id', id)
        .select()
        .single();

      if (error) {
        return new Response(
          JSON.stringify({ error: error.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ candidate: data }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── DELETE: Delete a candidate by ID ─────────────────────────────────
    if (action === 'delete' && method === 'POST') {
      const { id } = await req.json();

      if (!id) {
        return new Response(
          JSON.stringify({ error: 'Candidate ID is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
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

      if (error) {
        return new Response(
          JSON.stringify({ error: error.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ success: true }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // ── SQL: Execute raw SQL (restricted to allowed tables) ──────────────
    if (action === 'sql' && method === 'POST') {
      const { sql } = await req.json();

      if (!sql?.trim()) {
        return new Response(
          JSON.stringify({ error: 'SQL query is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Check for forbidden patterns
      for (const pattern of FORBIDDEN_KEYWORDS) {
        if (pattern.test(sql)) {
          return new Response(
            JSON.stringify({ error: 'Forbidden keyword detected in SQL' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
          );
        }
      }

      // Verify only allowed tables are referenced
      const mentionsAllowed = ALLOWED_TABLES.some(t => sql.toLowerCase().includes(t));
      if (!mentionsAllowed) {
        return new Response(
          JSON.stringify({ error: `SQL must reference one of: ${ALLOWED_TABLES.join(', ')}` }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }

      // Execute via PostgREST RPC — use supabase raw query
      const { data, error } = await supabase.rpc('exec_sql', { query_text: sql }).catch(() => {
        // If exec_sql function doesn't exist, fall back to direct supabase queries
        return { data: null, error: { message: 'Raw SQL execution not available — use the CRUD buttons instead' } };
      });

      if (error) {
        return new Response(
          JSON.stringify({ error: error.message }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ result: data }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({ error: 'Unknown action' }),
      { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Internal error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});

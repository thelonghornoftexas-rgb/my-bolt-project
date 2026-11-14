// ============================================================================
//  SQL Editor Edge Function
// ============================================================================
//
//  POST /  — Execute a raw SQL query against the database using a direct
//  Postgres connection (SUPABASE_DB_URL). Returns rows for SELECT queries
//  or affected-row counts for DML/DDL.
//
//  This is an admin tool — verify_jwt is false so the frontend can call it
//  with the anon key, matching the rest of this project's edge functions.
// ============================================================================

import postgres from 'npm:postgres@3.4.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }

  let client: ReturnType<typeof postgres> | null = null;
  try {
    const { sql } = await req.json();
    if (typeof sql !== 'string' || !sql.trim()) {
      return new Response(
        JSON.stringify({ error: 'Missing or empty "sql" field' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const dbUrl = Deno.env.get('SUPABASE_DB_URL')!;
    client = postgres(dbUrl, { max: 1, prepare: false });

    const rows = await client.unsafe(sql);

    // postgres.js returns an array with a .count property for INSERT/UPDATE/DELETE
    const result = rows as unknown as Array<Record<string, unknown>> & { count?: number | bigint };
    const count = typeof result.count === 'bigint' ? Number(result.count) : (result.count ?? 0);

    // For SELECT, rows is an array of objects. For DML, rows is an array but may be empty.
    const serialized = (rows as unknown[]).map((row) => {
      if (row && typeof row === 'object') {
        const obj = row as Record<string, unknown>;
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj)) {
          // Serialize BigInt values to strings for JSON
          if (typeof v === 'bigint') {
            out[k] = v.toString();
          } else if (v instanceof Date) {
            out[k] = v.toISOString();
          } else if (Array.isArray(v) || (v && typeof v === 'object' && typeof v.toJSON === 'function')) {
            out[k] = v;
          } else {
            out[k] = v;
          }
        }
        return out;
      }
      return row;
    });

    return new Response(
      JSON.stringify({ rows: serialized, rowCount: serialized.length, affectedRows: count }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } finally {
    if (client) {
      try { await client.end(); } catch { /* ignore */ }
    }
  }
});

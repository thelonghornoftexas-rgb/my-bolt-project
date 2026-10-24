/*
# Fix audit_log grants and add INSERT policy

## Problem
The audit_log table inherited broad grants from Supabase defaults:
anon and authenticated roles have full CRUD (SELECT, INSERT, UPDATE,
DELETE, TRUNCATE) — but the audit log should be read-only for
authenticated users and append-only (no UPDATE/DELETE) for everyone.

The client-side AuditChain also needs to INSERT entries, but there was
no INSERT RLS policy, so those inserts silently failed.

## Fix
1. Revoke ALL privileges from anon and authenticated.
2. Grant only SELECT to authenticated (read audit log).
3. Grant INSERT to authenticated (client appends entries).
4. No UPDATE or DELETE grants to anyone — append-only by design.
5. Add INSERT RLS policy allowing authenticated users to insert.
*/

-- Revoke everything first
REVOKE ALL ON public.audit_log FROM anon, authenticated;

-- Grant only what's needed
GRANT SELECT ON public.audit_log TO authenticated;
GRANT INSERT ON public.audit_log TO authenticated;

-- Add INSERT policy so authenticated users can append audit entries
DROP POLICY IF EXISTS "insert_audit_log" ON public.audit_log;
CREATE POLICY "insert_audit_log"
ON public.audit_log FOR INSERT
TO authenticated WITH CHECK (true);

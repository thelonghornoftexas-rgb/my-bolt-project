/*
# Add Profile Picture (Avatar) Support

## Overview
Adds the ability for citizens to upload a profile picture that is displayed
on the Connect page and the home account menu — like WhatsApp/Instagram.

## 1. profiles table change
- ADD COLUMN `avatar_url` text, nullable. Stores the public URL of the
  user's uploaded avatar image in Supabase Storage. When null, the UI
  falls back to the initials-based avatar.

## 2. Storage bucket
- CREATE BUCKET `avatars` (if not exists) — public bucket so avatar
  images can be displayed via direct URL in <img> tags.

## 3. Storage policies (RLS on storage.objects)
- SELECT (read): public — anyone can view avatars (bucket is public).
- INSERT (upload): authenticated users can upload to a path starting
  with their own user id (e.g. `<uid>/profile.jpg`).
- UPDATE: authenticated users can update their own avatar path.
- DELETE: authenticated users can delete their own avatar path.

## 4. profiles RLS
- No new policies needed — existing update_own_profile policy already
  allows a user to update any column on their own row, which now
  includes avatar_url.

## Notes
- The bucket is public so avatar URLs work in <img> tags without
  signed-URL overhead.
- File paths are namespaced by user id to prevent collisions and
  enforce ownership in storage policies.
*/

-- ── Add avatar_url column ───────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'profiles' AND column_name = 'avatar_url'
  ) THEN
    ALTER TABLE profiles ADD COLUMN avatar_url text;
  END IF;
END $$;

-- ── Create avatars storage bucket ───────────────────────────────────
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- ── Storage policies ────────────────────────────────────────────────
DROP POLICY IF EXISTS "avatar_public_read" ON storage.objects;
CREATE POLICY "avatar_public_read"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatar_upload_own" ON storage.objects;
CREATE POLICY "avatar_upload_own"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatar_update_own" ON storage.objects;
CREATE POLICY "avatar_update_own"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatar_delete_own" ON storage.objects;
CREATE POLICY "avatar_delete_own"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

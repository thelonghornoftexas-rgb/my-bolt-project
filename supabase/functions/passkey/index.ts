import { createClient } from "npm:@supabase/supabase-js@2";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "npm:@simplewebauthn/server@13";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const RP_NAME = "CivicPulse";
const EMAIL_DOMAIN = "votenandi.us";
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function bytesToB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(value: string): Uint8Array {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function relyingParty(origin: string | null): { rpID: string; origin: string } | null {
  if (!origin) return null;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !isLocal) return null;
  return { rpID: url.hostname, origin: url.origin };
}

async function signedInUserId(req: Request): Promise<string | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

async function saveChallenge(challenge: string, purpose: "register" | "login", userId: string): Promise<string> {
  await admin.from("passkey_challenges").delete().lt("expires_at", new Date().toISOString());
  const { data, error } = await admin
    .from("passkey_challenges")
    .insert({
      challenge,
      purpose,
      user_id: userId,
      expires_at: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function takeChallenge(
  id: string,
  purpose: "register" | "login",
): Promise<{ challenge: string; user_id: string } | null> {
  const { data, error } = await admin
    .from("passkey_challenges")
    .delete()
    .eq("id", id)
    .eq("purpose", purpose)
    .gt("expires_at", new Date().toISOString())
    .select("challenge, user_id")
    .maybeSingle();
  if (error) throw error;
  return data as { challenge: string; user_id: string } | null;
}

async function registerOptions(req: Request, rp: { rpID: string }) {
  const userId = await signedInUserId(req);
  if (!userId) return json({ error: "Please sign in before setting up fingerprint sign-in." }, 401);

  const { data: profile } = await admin.from("profiles").select("username").eq("id", userId).maybeSingle();
  const { data: existing, error: credErr } = await admin
    .from("passkey_credentials")
    .select("credential_id, transports")
    .eq("user_id", userId);
  if (credErr) throw credErr;

  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: rp.rpID,
    userName: profile?.username ?? userId,
    userID: new TextEncoder().encode(userId),
    attestationType: "none",
    excludeCredentials: (existing ?? []).map((c) => ({
      id: c.credential_id,
      transports: c.transports ?? undefined,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "required",
      authenticatorAttachment: "platform",
    },
  });

  const challengeId = await saveChallenge(options.challenge, "register", userId);
  return json({ options, challengeId });
}

async function registerVerify(req: Request, body: { challengeId: string; response: unknown }, rp: { rpID: string; origin: string }) {
  const userId = await signedInUserId(req);
  if (!userId) return json({ error: "Please sign in before setting up fingerprint sign-in." }, 401);

  const taken = await takeChallenge(body.challengeId, "register");
  if (!taken || taken.user_id !== userId) {
    return json({ error: "This fingerprint setup expired. Please try again." }, 400);
  }

  const verification = await verifyRegistrationResponse({
    response: body.response as Parameters<typeof verifyRegistrationResponse>[0]["response"],
    expectedChallenge: taken.challenge,
    expectedOrigin: rp.origin,
    expectedRPID: rp.rpID,
    requireUserVerification: true,
  });
  if (!verification.verified) {
    return json({ error: "The fingerprint could not be verified." }, 400);
  }

  const { credential } = verification.registrationInfo!;
  const { error } = await admin.from("passkey_credentials").insert({
    user_id: userId,
    credential_id: credential.id,
    public_key: bytesToB64url(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports ?? null,
  });
  if (error) throw error;

  return json({ verified: true });
}

async function loginOptions(body: { username: string }, rp: { rpID: string }) {
  const { data: profile, error: profileErr } = await admin
    .from("profiles")
    .select("id")
    .eq("username", String(body.username ?? "").trim().toLowerCase())
    .maybeSingle();
  if (profileErr) throw profileErr;
  if (!profile) return json({ error: "No fingerprint sign-in is set up for this account." }, 404);

  const { data: creds, error: credErr } = await admin
    .from("passkey_credentials")
    .select("credential_id, transports")
    .eq("user_id", profile.id);
  if (credErr) throw credErr;
  if (!creds || creds.length === 0) {
    return json({ error: "No fingerprint sign-in is set up for this account." }, 404);
  }

  const options = await generateAuthenticationOptions({
    rpID: rp.rpID,
    allowCredentials: creds.map((c) => ({
      id: c.credential_id,
      transports: c.transports ?? undefined,
    })),
    userVerification: "required",
  });

  const challengeId = await saveChallenge(options.challenge, "login", profile.id);
  return json({ options, challengeId });
}

async function loginVerify(body: { challengeId: string; response: { id: string } }, rp: { rpID: string; origin: string }) {
  const taken = await takeChallenge(body.challengeId, "login");
  if (!taken) return json({ error: "This sign-in attempt expired. Please try again." }, 400);

  const { data: row, error: rowErr } = await admin
    .from("passkey_credentials")
    .select("id, user_id, credential_id, public_key, counter, transports")
    .eq("credential_id", body.response?.id ?? "")
    .maybeSingle();
  if (rowErr) throw rowErr;
  if (!row || row.user_id !== taken.user_id) {
    return json({ error: "The fingerprint could not be verified." }, 401);
  }

  const verification = await verifyAuthenticationResponse({
    response: body.response as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
    expectedChallenge: taken.challenge,
    expectedOrigin: rp.origin,
    expectedRPID: rp.rpID,
    credential: {
      id: row.credential_id,
      publicKey: b64urlToBytes(row.public_key),
      counter: Number(row.counter),
      transports: (row.transports ?? undefined) as Parameters<typeof verifyAuthenticationResponse>[0]["credential"]["transports"],
    },
    requireUserVerification: true,
  });
  if (!verification.verified) {
    return json({ error: "The fingerprint could not be verified." }, 401);
  }

  const { error: counterErr } = await admin
    .from("passkey_credentials")
    .update({ counter: verification.authenticationInfo.newCounter })
    .eq("id", row.id);
  if (counterErr) throw counterErr;

  const { data: userData, error: userErr } = await admin.auth.admin.getUserById(row.user_id);
  if (userErr || !userData.user) throw userErr ?? new Error("Account not found");

  const email = userData.user.email ?? `${userData.user.id}@${EMAIL_DOMAIN}`;
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (linkErr || !link.properties?.hashed_token) throw linkErr ?? new Error("Could not start session");

  return json({ token_hash: link.properties.hashed_token, type: "magiclink" });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const rp = relyingParty(req.headers.get("origin"));
    if (!rp) return json({ error: "This sign-in is not available from this address." }, 400);

    const body = await req.json();
    switch (body.action) {
      case "register-options":
        return await registerOptions(req, rp);
      case "register-verify":
        return await registerVerify(req, body, rp);
      case "login-options":
        return await loginOptions(body, rp);
      case "login-verify":
        return await loginVerify(body, rp);
      default:
        return json({ error: "Unknown request." }, 400);
    }
  } catch (err) {
    console.error("passkey function error", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});

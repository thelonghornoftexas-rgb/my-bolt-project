import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

interface ServerCredentialDescriptor {
  id: string;
  transports?: AuthenticatorTransport[];
}

interface ServerCreationOptions {
  challenge: string;
  user: { id: string; name: string; displayName: string };
  excludeCredentials?: ServerCredentialDescriptor[];
}

interface ServerRequestOptions {
  challenge: string;
  allowCredentials?: ServerCredentialDescriptor[];
}

const FAILED_MESSAGE = 'Fingerprint sign-in is unavailable right now. Please try again.';

function b64urlToBuffer(value: string): ArrayBuffer {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0)).buffer;
}

function bufferToB64url(buffer: ArrayBuffer): string {
  let s = '';
  for (const byte of new Uint8Array(buffer)) s += String.fromCharCode(byte);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function serializeCredential(cred: PublicKeyCredential): Record<string, unknown> {
  const response = cred.response;
  const base: Record<string, unknown> = {
    id: cred.id,
    rawId: bufferToB64url(cred.rawId),
    type: cred.type,
    clientExtensionResults: cred.getClientExtensionResults(),
    authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
  };
  if (response instanceof AuthenticatorAttestationResponse) {
    base.response = {
      clientDataJSON: bufferToB64url(response.clientDataJSON),
      attestationObject: bufferToB64url(response.attestationObject),
      transports: response.getTransports?.() ?? [],
    };
  } else {
    const assertion = response as AuthenticatorAssertionResponse;
    base.response = {
      clientDataJSON: bufferToB64url(assertion.clientDataJSON),
      authenticatorData: bufferToB64url(assertion.authenticatorData),
      signature: bufferToB64url(assertion.signature),
      userHandle: assertion.userHandle ? bufferToB64url(assertion.userHandle) : undefined,
    };
  }
  return base;
}

export async function isFingerprintSignInAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

async function readFunctionError(err: unknown): Promise<string> {
  if (err instanceof FunctionsHttpError) {
    try {
      const body = (await err.context.json()) as { error?: string };
      if (body.error) return body.error;
    } catch {
      return FAILED_MESSAGE;
    }
  }
  return FAILED_MESSAGE;
}

export async function registerFingerprint(): Promise<void> {
  const { data, error } = await supabase.functions.invoke('passkey', {
    body: { action: 'register-options' },
  });
  if (error) throw new Error(await readFunctionError(error));

  const { options, challengeId } = data as { options: ServerCreationOptions; challengeId: string };
  const publicKey = {
    ...options,
    challenge: b64urlToBuffer(options.challenge),
    user: { ...options.user, id: b64urlToBuffer(options.user.id) },
    excludeCredentials: (options.excludeCredentials ?? []).map(c => ({ ...c, id: b64urlToBuffer(c.id) })),
  } as unknown as PublicKeyCredentialCreationOptions;

  const cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Fingerprint setup was cancelled.');

  const { error: verifyErr } = await supabase.functions.invoke('passkey', {
    body: { action: 'register-verify', challengeId, response: serializeCredential(cred) },
  });
  if (verifyErr) throw new Error(await readFunctionError(verifyErr));
}

export async function signInWithFingerprint(username: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('passkey', {
    body: { action: 'login-options', username },
  });
  if (error) throw new Error(await readFunctionError(error));

  const { options, challengeId } = data as { options: ServerRequestOptions; challengeId: string };
  const publicKey = {
    ...options,
    challenge: b64urlToBuffer(options.challenge),
    allowCredentials: (options.allowCredentials ?? []).map(c => ({ ...c, id: b64urlToBuffer(c.id) })),
  } as unknown as PublicKeyCredentialRequestOptions;

  const cred = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Fingerprint sign-in was cancelled.');

  const { data: verified, error: verifyErr } = await supabase.functions.invoke('passkey', {
    body: { action: 'login-verify', challengeId, response: serializeCredential(cred) },
  });
  if (verifyErr) throw new Error(await readFunctionError(verifyErr));

  const { token_hash, type } = verified as { token_hash: string; type: 'magiclink' };
  const { data: session, error: sessionErr } = await supabase.auth.verifyOtp({ token_hash, type });
  if (sessionErr || !session.user) throw new Error(FAILED_MESSAGE);
  return session.user.id;
}

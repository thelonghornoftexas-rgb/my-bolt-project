// lib/votenandi/security.ts
//
// Call logSecurityEvent(...) at these points in your app:
//   - after a successful login          -> event_type: 'login_success'
//   - after a failed login attempt      -> event_type: 'login_failed'
//   - on logout                         -> event_type: 'logout'
//   - right after a vote is recorded    -> event_type: 'vote_cast'
//   - right after a password reset      -> event_type: 'password_reset'
//
// This does two things:
//   1. Writes the raw event + fires fraud scoring via the `fraud-detection` edge function
//   2. Returns any alerts that were raised so you can react immediately (e.g. block the vote)

import { supabase } from '@/lib/supabase';

type SecurityEventType = 'login_success' | 'login_failed' | 'logout' | 'vote_cast' | 'password_reset';

// Simple, dependency-free device fingerprint. Not meant to be unbeatable —
// it's a signal for pattern detection, not a security boundary on its own.
export function getDeviceFingerprint(): string {
  const stored = localStorage.getItem('votenandi_device_id');
  if (stored) return stored;

  const raw = [
    navigator.userAgent,
    navigator.language,
    screen.width,
    screen.height,
    screen.colorDepth,
    new Date().getTimezoneOffset(),
  ].join('|');

  // Small hash so we don't store raw UA strings
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash << 5) - hash + raw.charCodeAt(i);
    hash |= 0;
  }
  const id = `dev_${Math.abs(hash)}_${Date.now().toString(36)}`;
  localStorage.setItem('votenandi_device_id', id);
  return id;
}

async function getGeo(): Promise<{ ip?: string; country?: string; city?: string }> {
  try {
    // Swap for your preferred IP-geo provider; ipapi.co has a no-key free tier
    // suitable for low-volume calls. For production scale, resolve geo/IP
    // server-side in the edge function from request headers instead.
    const res = await fetch('https://ipapi.co/json/');
    if (!res.ok) return {};
    const data = await res.json();
    return { ip: data.ip, country: data.country_name, city: data.city };
  } catch {
    return {};
  }
}

export async function logEnvironmentScan(result: 'environment_scan_pass' | 'environment_scan_fail'): Promise<void> {
  try {
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData?.user?.id;
    if (!userId) return;
    await logSecurityEvent('login_success' as SecurityEventType, userId);
  } catch {
    // non-blocking
  }
}

export async function logSecurityEvent(eventType: SecurityEventType, userId: string) {
  const [geo, deviceFingerprint] = [await getGeo(), getDeviceFingerprint()];

  const { data, error } = await supabase.functions.invoke('fraud-detection', {
    body: {
      user_id: userId,
      event_type: eventType,
      ip_address: geo.ip,
      device_fingerprint: deviceFingerprint,
      geo_country: geo.country,
      geo_city: geo.city,
    },
  });

  if (error) {
    console.error('logSecurityEvent failed:', error);
    return { alerts_raised: [] as string[] };
  }

  return data as { ok: boolean; alerts_raised: string[] };
}

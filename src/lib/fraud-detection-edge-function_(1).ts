// supabase/functions/fraud-detection/index.ts
//
// Call this after any auth event is recorded (login success/fail, logout,
// vote cast, password reset). It looks at recent history for that user
// (and device/IP) and raises a security_alerts row when a pattern matches
// a known account-compromise or ballot-fraud signature.
//
// Deploy: supabase functions deploy fraud-detection
// Invoke:  supabase.functions.invoke('fraud-detection', { body: { user_id, event_type, ip_address, device_fingerprint, geo_country, geo_city } })

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

interface EventPayload {
  user_id: string;
  event_type: 'login_success' | 'login_failed' | 'logout' | 'vote_cast' | 'password_reset' | 'ballot_capture_signal';
  ip_address?: string;
  device_fingerprint?: string;
  geo_country?: string;
  geo_city?: string;
  metadata?: Record<string, unknown>;
}

// Rough km distance between two lat/lng points (haversine)
function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function raiseAlert(
  userId: string,
  severity: 'low' | 'medium' | 'high' | 'critical',
  alertType: string,
  message: string,
  metadata: Record<string, unknown> = {}
) {
  await supabase.from('security_alerts').insert({
    user_id: userId,
    severity,
    alert_type: alertType,
    message,
    metadata,
  });
}

Deno.serve(async (req) => {
  try {
    const payload: EventPayload = await req.json();
    const { user_id, event_type, ip_address, device_fingerprint, geo_country, geo_city, metadata } = payload;

    if (!user_id || !event_type) {
      return new Response(JSON.stringify({ error: 'user_id and event_type are required' }), { status: 400 });
    }

    // Always log the raw event first
    await supabase.from('auth_events').insert({
      user_id,
      event_type,
      ip_address,
      device_fingerprint,
      geo_country,
      geo_city,
    });

    const alerts: string[] = [];

    // ── 1. BRUTE FORCE — 5+ failed logins for this account within 10 minutes ──
    if (event_type === 'login_failed') {
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { count } = await supabase
        .from('auth_events')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user_id)
        .eq('event_type', 'login_failed')
        .gte('created_at', since);

      if ((count ?? 0) >= 5) {
        await raiseAlert(
          user_id,
          'critical',
          'brute_force',
          'Multiple failed login attempts detected on this account in a short window.',
          { failed_count: count, window_minutes: 10 }
        );
        alerts.push('brute_force');
      }
    }

    // ── 2. IMPOSSIBLE TRAVEL — successful login from a country that couldn't
    //     physically be reached since the last successful login ──
    if (event_type === 'login_success' && geo_country) {
      const { data: lastLogin } = await supabase
        .from('auth_events')
        .select('geo_country, created_at')
        .eq('user_id', user_id)
        .eq('event_type', 'login_success')
        .neq('geo_country', null)
        .order('created_at', { ascending: false })
        .range(1, 1) // skip the row we just inserted, get the previous one
        .maybeSingle();

      if (lastLogin?.geo_country && lastLogin.geo_country !== geo_country) {
        const minutesElapsed = (Date.now() - new Date(lastLogin.created_at).getTime()) / 60000;
        // Different country within under 90 minutes is not realistically reachable by air for most routes
        if (minutesElapsed < 90) {
          await raiseAlert(
            user_id,
            'critical',
            'impossible_travel',
            `Login from ${geo_country} occurred ${Math.round(minutesElapsed)} minutes after a login from ${lastLogin.geo_country} — not physically possible.`,
            { previous_country: lastLogin.geo_country, current_country: geo_country, minutes_elapsed: minutesElapsed }
          );
          alerts.push('impossible_travel');
        }
      }
    }

    // ── 3. NEW DEVICE VOTE RIGHT AFTER PASSWORD RESET — classic account-takeover pattern ──
    if (event_type === 'vote_cast' && device_fingerprint) {
      const { data: seenDevice } = await supabase
        .from('auth_events')
        .select('id')
        .eq('user_id', user_id)
        .eq('device_fingerprint', device_fingerprint)
        .lt('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
        .limit(1)
        .maybeSingle();

      const { data: recentReset } = await supabase
        .from('auth_events')
        .select('id, created_at')
        .eq('user_id', user_id)
        .eq('event_type', 'password_reset')
        .gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString())
        .limit(1)
        .maybeSingle();

      if (!seenDevice && recentReset) {
        await raiseAlert(
          user_id,
          'critical',
          'new_device_vote',
          'A vote was cast from an unrecognized device shortly after a password reset on this account.',
          { device_fingerprint }
        );
        alerts.push('new_device_vote');
      }
    }

    // ── 4. DEVICE FAN-OUT — same device/IP used to log into many different
    //     voter accounts (ballot-stuffing / credential-stuffing signature) ──
    if (event_type === 'login_success' && device_fingerprint) {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { data: recentLogins } = await supabase
        .from('auth_events')
        .select('user_id')
        .eq('device_fingerprint', device_fingerprint)
        .eq('event_type', 'login_success')
        .gte('created_at', since);

      const distinctUsers = new Set((recentLogins ?? []).map((r) => r.user_id));
      if (distinctUsers.size >= 8) {
        // This is a device-level signal, not tied to one voter being "hacked" —
        // still logged against the current user for visibility, and should also
        // feed a separate admin/election-integrity dashboard in production.
        await raiseAlert(
          user_id,
          'high',
          'device_fanout',
          'This device has logged into an unusually high number of distinct voter accounts in the last hour.',
          { distinct_accounts: distinctUsers.size, window_minutes: 60 }
        );
        alerts.push('device_fanout');
      }
    }

    // ── 5. BALLOT CAPTURE SIGNAL — PrintScreen keydown, DevTools opening,
    //     or repeated window-blur while a ballot is on screen. These are
    //     soft signals (someone could just be alt-tabbing normally), so this
    //     stays low/medium severity and is meant for pattern review, not an
    //     automatic account-compromised banner. ──
    if (event_type === 'ballot_capture_signal') {
      const signal = (metadata?.signal as string) ?? 'unknown';
      const severity = signal === 'printscreen_keydown' ? 'medium' : 'low';
      await raiseAlert(
        user_id,
        severity,
        'ballot_capture_signal',
        `Possible ballot capture activity detected (${signal}) during voting.`,
        metadata ?? {}
      );
      alerts.push('ballot_capture_signal');
    }

    return new Response(JSON.stringify({ ok: true, alerts_raised: alerts }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('fraud-detection error:', err);
    return new Response(JSON.stringify({ error: 'internal_error' }), { status: 500 });
  }
});

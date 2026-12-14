import { supabase } from '@/lib/supabase';

// ── Anonymous analytics & error tracking ──────────────────────────────
// Events carry no user id, no IP, no vote content — only the event name,
// the screen it happened on, and small non-personal metadata.
//
// Nothing is written until the visitor accepts on the cookie banner
// (choice stored under 'civicpulse_consent'). If they decline, tracking
// stays off for the whole visit. Error reports are gated the same way,
// since they write to the database identically.

const CONSENT_KEY = 'civicpulse_consent';

export type Consent = 'accepted' | 'declined';

export function getConsent(): Consent | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'accepted' || v === 'declined' ? v : null;
  } catch {
    return null;
  }
}

export function setConsent(value: Consent): void {
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* ignore */ }
  setTrackingEnabled(value === 'accepted');
}

let trackingEnabled = false;

export function setTrackingEnabled(enabled: boolean): void {
  trackingEnabled = enabled;
}

// Called on app start so a previously accepted choice applies immediately.
export function initTracking(): void {
  setTrackingEnabled(getConsent() === 'accepted');
}

type EventProperties = Record<string, string | number | boolean>;

export function track(eventName: string, screen?: string, properties: EventProperties = {}): void {
  if (!trackingEnabled) return;
  supabase
    .from('analytics_events')
    .insert({ event_name: eventName, screen: screen ?? null, properties })
    .then(({ error }) => {
      if (error && import.meta.env.DEV) console.warn('analytics insert failed', error.message);
    });
}

export function trackPageView(screen: string): void {
  track('page_view', screen);
}

// ── Error tracking ────────────────────────────────────────────────────

export function captureError(err: unknown, context: EventProperties = {}): void {
  if (!trackingEnabled) return;
  const message = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const stack = err instanceof Error ? err.stack?.slice(0, 2000) ?? null : null;
  supabase
    .from('error_reports')
    .insert({
      message: message.slice(0, 500),
      stack,
      url: window.location.href.slice(0, 500),
      user_agent: navigator.userAgent.slice(0, 300),
      context,
    })
    .then(({ error }) => {
      if (error && import.meta.env.DEV) console.warn('error report insert failed', error.message);
    });
}

/** Installs global handlers for uncaught errors and promise rejections. */
export function initErrorTracking(): void {
  window.addEventListener('error', event => {
    captureError(event.error ?? event.message, { kind: 'uncaught' });
  });
  window.addEventListener('unhandledrejection', event => {
    captureError(event.reason, { kind: 'unhandledrejection' });
  });
}

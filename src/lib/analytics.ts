import { supabase } from '@/lib/supabase';

// ── Anonymous analytics ───────────────────────────────────────────────
// Events carry no user id, no IP, no vote content — only the event name,
// the screen it happened on, and small non-personal metadata.

type EventProperties = Record<string, string | number | boolean>;

export function track(eventName: string, screen?: string, properties: EventProperties = {}): void {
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

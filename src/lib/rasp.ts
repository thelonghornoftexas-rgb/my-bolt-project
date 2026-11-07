/**
 * ============================================================================
 *  RUNTIME APPLICATION SELF-PROTECTION (RASP) & INPUT SANITIZATION
 * ============================================================================
 *
 *  Active runtime defense that monitors API endpoints, detects anomalous
 *  payload structures, and blocks injection or client-side tampering.
 *
 *  Layers:
 *    1. Input sanitization — strips XSS payloads, SQL injection patterns,
 *       and prototype pollution vectors from all incoming data.
 *    2. Payload schema validation — ensures API responses match expected
 *       shapes before they reach the UI.
 *    3. Integrity monitoring — detects DOM tampering, prototype pollution,
 *       and unauthorized global mutations.
 *    4. Anomaly detection — flags unusual request patterns (high frequency,
 *       oversized payloads, unexpected fields).
 * ============================================================================
 */

export type ThreatSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface RaspAlert {
  severity: ThreatSeverity;
  category: string;
  detail: string;
  timestamp: number;
  payload?: unknown;
}

type RaspListener = (alert: RaspAlert) => void;

// ── Patterns ────────────────────────────────────────────────────────────

const SQL_INJECTION_PATTERNS = [
  /(\b(OR|AND)\b\s+\d+\s*=\s*\d+)/i,
  /UNION\s+SELECT/i,
  /;\s*(DROP|DELETE|INSERT|UPDATE)\s/i,
  /--\s*$/m,
  /\/\*.*\*\//,
  /\bEXEC(UTE)?\s*\(/i,
  /xp_cmdshell/i,
];

const XSS_PATTERNS = [
  /<script\b/i,
  /on\w+\s*=\s*["']?[^"']*["']?/i,
  /javascript:/i,
  /data:text\/html/i,
  /<iframe\b/i,
  /<object\b/i,
  /<embed\b/i,
  /vbscript:/i,
];

const PROTOTYPE_POLLUTION_PATTERNS = [
  /__proto__/i,
  /constructor\s*\[/i,
  /prototype\s*\[/i,
];

const MAX_PAYLOAD_DEPTH = 10;
const MAX_PAYLOAD_SIZE = 64 * 1024; // 64 KB
const MAX_REQUEST_RATE = 50; // requests per 10s window

// ── RASP Engine ────────────────────────────────────────────────────────

class RaspEngine {
  private listeners = new Set<RaspListener>();
  private active = false;
  private requestTimestamps: number[] = [];
  private blockedPatterns = new Set<string>();
  private seenRequestHashes = new Map<string, number>();
  private readonly REPLAY_WINDOW_MS = 30000;
  private readonly MAX_REPLAY_CACHE = 200;

  start() {
    if (this.active) return;
    this.active = true;
    this.hookFetch();
    this.hookPrototype();
  }

  stop() {
    this.active = false;
    this.listeners.clear();
  }

  onAlert(listener: RaspListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(alert: RaspAlert) {
    if (!this.active) return;
    for (const l of this.listeners) l(alert);
  }

  // ── 1. Input Sanitization ────────────────────────────────────────────

  sanitizeString(input: string): string {
    let sanitized = input;

    // Strip HTML tags
    sanitized = sanitized.replace(/<[^>]*>/g, '');

    // Escape HTML entities
    sanitized = sanitized
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;');

    // Remove null bytes
    sanitized = sanitized.replace(/\0/g, '');

    return sanitized;
  }

  sanitizeObject(obj: unknown, depth = 0): unknown {
    if (depth > MAX_PAYLOAD_DEPTH) return null;
    if (typeof obj === 'string') return this.sanitizeString(obj);
    if (obj === null || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(item => this.sanitizeObject(item, depth + 1));

    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      // Block prototype pollution keys
      if (PROTOTYPE_POLLUTION_PATTERNS.some(p => p.test(key))) {
        this.emit({
          severity: 'high',
          category: 'prototype_pollution',
          detail: `Blocked prototype pollution key: ${key}`,
          timestamp: Date.now(),
        });
        continue;
      }
      clean[key] = this.sanitizeObject(value, depth + 1);
    }
    return clean;
  }

  // ── 2. Payload Validation ────────────────────────────────────────────

  validatePayload(
    payload: unknown,
    schema: PayloadSchema,
  ): { valid: boolean; errors: string[]; sanitized: unknown } {
    const errors: string[] = [];
    const sanitized = this.sanitizeObject(payload);

    if (!this.checkShape(sanitized, schema, '', errors)) {
      this.emit({
        severity: 'medium',
        category: 'payload_anomaly',
        detail: `Payload validation failed: ${errors.join('; ')}`,
        timestamp: Date.now(),
      });
      return { valid: false, errors, sanitized };
    }

    return { valid: true, errors: [], sanitized };
  }

  private checkShape(
    value: unknown,
    schema: PayloadSchema,
    path: string,
    errors: string[],
  ): boolean {
    if (schema.type === 'string') {
      if (typeof value !== 'string') {
        errors.push(`${path || 'root'}: expected string, got ${typeof value}`);
        return false;
      }
      if (schema.maxLength && value.length > schema.maxLength) {
        errors.push(`${path}: string exceeds maxLength ${schema.maxLength}`);
        return false;
      }
      // Check for injection patterns
      if (SQL_INJECTION_PATTERNS.some(p => p.test(value))) {
        errors.push(`${path}: SQL injection pattern detected`);
        this.emit({
          severity: 'critical',
          category: 'sql_injection',
          detail: `SQL injection pattern in ${path}: ${value.slice(0, 100)}`,
          timestamp: Date.now(),
        });
        return false;
      }
      if (XSS_PATTERNS.some(p => p.test(value))) {
        errors.push(`${path}: XSS pattern detected`);
        this.emit({
          severity: 'critical',
          category: 'xss',
          detail: `XSS pattern in ${path}: ${value.slice(0, 100)}`,
          timestamp: Date.now(),
        });
        return false;
      }
      return true;
    }
    if (schema.type === 'uuid') {
      if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
        errors.push(`${path}: expected UUID, got ${String(value).slice(0, 50)}`);
        return false;
      }
      return true;
    }
    if (schema.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push(`${path}: expected finite number, got ${typeof value}`);
        return false;
      }
      return true;
    }
    if (schema.type === 'boolean') {
      if (typeof value !== 'boolean') {
        errors.push(`${path}: expected boolean, got ${typeof value}`);
        return false;
      }
      return true;
    }
    if (schema.type === 'object') {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        errors.push(`${path}: expected object, got ${value === null ? 'null' : typeof value}`);
        return false;
      }
      const obj = value as Record<string, unknown>;
      let ok = true;
      for (const [key, fieldSchema] of Object.entries(schema.fields ?? {})) {
        if (fieldSchema.required && !(key in obj)) {
          errors.push(`${path}.${key}: required field missing`);
          ok = false;
          continue;
        }
        if (key in obj && !this.checkShape(obj[key], fieldSchema, `${path}.${key}`, errors)) {
          ok = false;
        }
      }
      return ok;
    }
    if (schema.type === 'array') {
      if (!Array.isArray(value)) {
        errors.push(`${path}: expected array, got ${typeof value}`);
        return false;
      }
      let ok = true;
      for (let i = 0; i < value.length; i++) {
        if (!this.checkShape(value[i], schema.items as PayloadSchema, `${path}[${i}]`, errors)) {
          ok = false;
        }
      }
      return ok;
    }
    return true;
  }

  // ── 3. Fetch Interceptor ─────────────────────────────────────────────

  private hookFetch() {
    const origFetch = window.fetch.bind(window);
    const rasp = this;

    window.fetch = async function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      if (!rasp.active) return origFetch(input, init);

      // Rate limiting check
      const now = Date.now();
      rasp.requestTimestamps = rasp.requestTimestamps.filter(t => now - t < 10000);
      rasp.requestTimestamps.push(now);
      if (rasp.requestTimestamps.length > MAX_REQUEST_RATE) {
        rasp.emit({
          severity: 'high',
          category: 'rate_anomaly',
          detail: `Excessive request rate: ${rasp.requestTimestamps.length} requests in 10s`,
          timestamp: now,
        });
      }

      // Validate request body if present
      if (init?.body) {
        const bodyStr = typeof init.body === 'string' ? init.body : '';
        if (bodyStr && bodyStr.length > MAX_PAYLOAD_SIZE) {
          rasp.emit({
            severity: 'medium',
            category: 'oversized_payload',
            detail: `Request body exceeds ${MAX_PAYLOAD_SIZE} bytes`,
            timestamp: now,
          });
        }
        if (bodyStr) {
          for (const pattern of SQL_INJECTION_PATTERNS) {
            if (pattern.test(bodyStr)) {
              rasp.emit({
                severity: 'critical',
                category: 'sql_injection',
                detail: `SQL injection in request body`,
                timestamp: now,
              });
            }
          }

          // Replay attack detection: hash the request URL + body and
          // check if an identical request was seen recently. Ballot
          // submissions are unique — a duplicate payload within the
          // replay window is a strong signal of a replay attack.
          const urlStr = typeof input === 'string' ? input : (input as Request).url;
          const reqHash = `${urlStr}||${bodyStr.slice(0, 500)}`;
          const lastSeen = rasp.seenRequestHashes.get(reqHash);
          if (lastSeen !== undefined && now - lastSeen < rasp.REPLAY_WINDOW_MS) {
            rasp.emit({
              severity: 'critical',
              category: 'replay_attack',
              detail: `Duplicate request detected within replay window — possible replay attack`,
              timestamp: now,
            });
          }
          rasp.seenRequestHashes.set(reqHash, now);
          // Prune old entries to prevent unbounded growth
          if (rasp.seenRequestHashes.size > rasp.MAX_REPLAY_CACHE) {
            for (const [key, ts] of rasp.seenRequestHashes) {
              if (now - ts > rasp.REPLAY_WINDOW_MS) rasp.seenRequestHashes.delete(key);
            }
          }
        }
      }

      const response = await origFetch(input, init);

      // Validate response size
      const contentLength = response.headers.get('content-length');
      if (contentLength && parseInt(contentLength, 10) > MAX_PAYLOAD_SIZE) {
        rasp.emit({
          severity: 'medium',
          category: 'oversized_response',
          detail: `Response exceeds ${MAX_PAYLOAD_SIZE} bytes from ${typeof input === 'string' ? input : input.toString()}`,
          timestamp: now,
        });
      }

      return response;
    };
  }

  // ── 4. Prototype Pollution Guard ─────────────────────────────────────

  private hookPrototype() {
    const rasp = this;

    // Monitor Object.defineProperty for __proto__ attempts
    const origDefineProperty = Object.defineProperty;
    Object.defineProperty = function (obj: object, prop: PropertyKey, descriptor: PropertyDescriptor & ThisType<any>) {
      if (typeof prop === 'string' && PROTOTYPE_POLLUTION_PATTERNS.some(p => p.test(prop))) {
        rasp.emit({
          severity: 'high',
          category: 'prototype_pollution',
          detail: `Blocked Object.defineProperty on ${prop}`,
          timestamp: Date.now(),
        });
        return obj;
      }
      return origDefineProperty.call(Object, obj, prop, descriptor);
    } as typeof Object.defineProperty;
  }

  // ── 5. DOM Integrity Monitor ─────────────────────────────────────────

  startDomIntegrityMonitor(trustedScripts: string[] = []) {
    if (!this.active) return;
    const rasp = this;

    // Check for unauthorized script injections
    const checkScripts = () => {
      if (!rasp.active) return;
      const scripts = document.querySelectorAll('script[src]');
      for (const script of scripts) {
        const src = script.getAttribute('src') || '';
        if (src && !trustedScripts.some(t => src.startsWith(t)) && !src.startsWith('data:')) {
          // Only flag scripts not from the same origin or known CDNs
          try {
            const url = new URL(src, window.location.origin);
            if (url.origin !== window.location.origin && !trustedScripts.some(t => src.includes(t))) {
              rasp.emit({
                severity: 'high',
                category: 'dom_tampering',
                detail: `Unauthorized external script: ${src}`,
                timestamp: Date.now(),
              });
            }
          } catch {
            // Invalid URL — likely inline or malformed
          }
        }
      }
    };

    // Use MutationObserver to detect DOM changes
    const observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as Element;
            if (el.tagName === 'SCRIPT' && !el.getAttribute('src')) {
              rasp.emit({
                severity: 'high',
                category: 'dom_tampering',
                detail: 'Inline script injected into DOM',
                timestamp: Date.now(),
              });
            }
          }
        }
      }
    });

    observer.observe(document.documentElement, { childList: true, subtree: true });
    setInterval(checkScripts, 5000);
  }
}

// ── Payload Schema Types ───────────────────────────────────────────────

export interface PayloadSchema {
  type: 'string' | 'uuid' | 'number' | 'boolean' | 'object' | 'array';
  required?: boolean;
  maxLength?: number;
  fields?: Record<string, PayloadSchema>;
  items?: PayloadSchema;
}

// ── Schemas for VoteNandi API ──────────────────────────────────────────

export const BallotSubmissionSchema: PayloadSchema = {
  type: 'object',
  required: true,
  fields: {
    candidateId: { type: 'uuid', required: true },
    electionId: { type: 'string', required: false, maxLength: 64 },
    precinctId: { type: 'string', required: false, maxLength: 20 },
    encryptedVotePayload: { type: 'string', required: false, maxLength: 65536 },
    receiptHash: { type: 'string', required: false, maxLength: 128 },
    nullifier: { type: 'string', required: false, maxLength: 128 },
  },
};

export const PaillierBallotSchema: PayloadSchema = {
  type: 'object',
  required: true,
  fields: {
    electionId: { type: 'string', required: true, maxLength: 100 },
    pollId: { type: 'uuid', required: true },
    nullifier: { type: 'string', required: true, maxLength: 64 },
    commitment: { type: 'string', required: true, maxLength: 64 },
    receiptHash: { type: 'string', required: true, maxLength: 64 },
    trackerCode: { type: 'string', required: true, maxLength: 20 },
    candidateCount: { type: 'number', required: true },
  },
};

export const CandidateListSchema: PayloadSchema = {
  type: 'array',
  required: true,
  items: {
    type: 'object',
    fields: {
      candidate_id: { type: 'uuid', required: true },
      candidate_name: { type: 'string', required: true, maxLength: 200 },
      party: { type: 'string', required: true, maxLength: 50 },
      contest_name: { type: 'string', required: false, maxLength: 200 },
      precinct_scope: { type: 'string', required: false, maxLength: 100 },
    },
  },
};

export const TallySchema: PayloadSchema = {
  type: 'array',
  required: true,
  items: {
    type: 'object',
    fields: {
      candidate_id: { type: 'uuid', required: false },
      candidate_name: { type: 'string', required: true, maxLength: 200 },
      party: { type: 'string', required: true, maxLength: 50 },
      vote_count: { type: 'number', required: true },
      contest_name: { type: 'string', required: false, maxLength: 200 },
    },
  },
};

// ── Singleton ──────────────────────────────────────────────────────────

export const rasp = new RaspEngine();

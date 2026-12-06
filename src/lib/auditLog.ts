/**
 * ============================================================================
 *  IMMUTABLE AUDIT LOGGING
 * ============================================================================
 *
 *  Logs administrative actions and encrypted tally states onto a
 *  tamper-evident, hash-chained data structure. Every log entry
 *  references the hash of the previous entry, forming an append-only
 *  chain. Tampering with any entry breaks the chain and is immediately
 *  detectable.
 *
 *  The chain is also persisted to Supabase for durability and
 *  independent verification.
 * ============================================================================
 */

import { supabase } from '@/lib/supabase';

const encoder = new TextEncoder();

async function sha256(data: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(data));
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export type AuditActionType =
  | 'admin_login'
  | 'admin_logout'
  | 'election_opened'
  | 'election_closed'
  | 'election_certified'
  | 'ballot_cast'
  | 'tally_published'
  | 'tally_verified'
  | 'config_changed'
  | 'user_banned'
  | 'user_unbanned'
  | 'security_alert'
  | 'rasp_alert'
  | 'vote_verified'
  | 'precinct_opened'
  | 'precinct_closed';

export interface AuditEntry {
  id?: string;
  action: AuditActionType;
  actor: string; // user ID or 'system'
  detail: string;
  metadata?: Record<string, unknown>;
  prevHash: string;
  entryHash: string;
  timestamp: string;
  sequenceNumber: number;
}

export interface ChainVerification {
  valid: boolean;
  brokenAt: number | null;
  totalEntries: number;
  detail: string;
}

// ── Chain Management ─────────────────────────────────────────────────

class AuditChain {
  private entries: AuditEntry[] = [];
  private lastHash = '0'.repeat(64);
  private sequence = 0;

  /**
   * Append a new audit entry to the chain.
   */
  async append(
    action: AuditActionType,
    actor: string,
    detail: string,
    metadata?: Record<string, unknown>,
  ): Promise<AuditEntry> {
    const timestamp = new Date().toISOString();
    this.sequence += 1;

    const entryHash = await sha256(
      JSON.stringify({
        action,
        actor,
        detail,
        metadata: metadata ?? {},
        prevHash: this.lastHash,
        timestamp,
        sequenceNumber: this.sequence,
      }),
    );

    const entry: AuditEntry = {
      action,
      actor,
      detail,
      metadata,
      prevHash: this.lastHash,
      entryHash,
      timestamp,
      sequenceNumber: this.sequence,
    };

    this.entries.push(entry);
    this.lastHash = entryHash;

    // Persist to Supabase (best-effort — don't block on failure)
    this.persistEntry(entry).catch(() => {});

    return entry;
  }

  /**
   * Verify the integrity of the entire chain.
   */
  async verify(): Promise<ChainVerification> {
    let prevHash = '0'.repeat(64);

    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];

      // Verify chain linkage
      if (entry.prevHash !== prevHash) {
        return {
          valid: false,
          brokenAt: entry.sequenceNumber,
          totalEntries: this.entries.length,
          detail: `Chain broken at entry ${entry.sequenceNumber}: prevHash mismatch.`,
        };
      }

      // Verify entry hash
      const recomputedHash = await sha256(
        JSON.stringify({
          action: entry.action,
          actor: entry.actor,
          detail: entry.detail,
          metadata: entry.metadata ?? {},
          prevHash: entry.prevHash,
          timestamp: entry.timestamp,
          sequenceNumber: entry.sequenceNumber,
        }),
      );

      if (recomputedHash !== entry.entryHash) {
        return {
          valid: false,
          brokenAt: entry.sequenceNumber,
          totalEntries: this.entries.length,
          detail: `Chain broken at entry ${entry.sequenceNumber}: entry hash mismatch.`,
        };
      }

      prevHash = entry.entryHash;
    }

    return {
      valid: true,
      brokenAt: null,
      totalEntries: this.entries.length,
      detail: 'Audit chain integrity verified — all entries are tamper-free.',
    };
  }

  /**
   * Load the chain from Supabase to restore state after page reload.
   * Signed-in users only — the audit log is not readable anonymously, and
   * attempting the query as a visitor produces a permission-denied error.
   */
  async loadFromDb(): Promise<void> {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) return;

      const { data, error } = await supabase
        .from('audit_log')
        .select('*')
        .order('sequence_number', { ascending: true });

      if (error || !data) return;

      this.entries = data as unknown as AuditEntry[];
      if (this.entries.length > 0) {
        this.lastHash = this.entries[this.entries.length - 1].entryHash;
        this.sequence = this.entries[this.entries.length - 1].sequenceNumber;
      }
    } catch {
      // DB not available — start fresh chain
    }
  }

  getEntries(): AuditEntry[] {
    return [...this.entries];
  }

  getLastHash(): string {
    return this.lastHash;
  }

  getSequence(): number {
    return this.sequence;
  }

  private async persistEntry(entry: AuditEntry): Promise<void> {
    await supabase.from('audit_log').insert({
      action: entry.action,
      actor: entry.actor,
      detail: entry.detail,
      metadata: entry.metadata ?? {},
      prev_hash: entry.prevHash,
      entry_hash: entry.entryHash,
      sequence_number: entry.sequenceNumber,
    });
  }
}

// ── Singleton ─────────────────────────────────────────────────────────

export const auditChain = new AuditChain();

// ── Convenience Functions ─────────────────────────────────────────────

export async function logAuditEvent(
  action: AuditActionType,
  actor: string,
  detail: string,
  metadata?: Record<string, unknown>,
): Promise<AuditEntry> {
  return auditChain.append(action, actor, detail, metadata);
}

export async function verifyAuditChain(): Promise<ChainVerification> {
  return auditChain.verify();
}

export async function initAuditChain(): Promise<void> {
  await auditChain.loadFromDb();
}

export function getAuditEntries(): AuditEntry[] {
  return auditChain.getEntries();
}

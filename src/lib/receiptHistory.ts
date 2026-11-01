const STORAGE_KEY = 'votenandi.receipts';
const MAX_SAVED = 20;

export interface SavedReceipt {
  code: string;
  savedAt: string;
}

function isSavedReceipt(value: unknown): value is SavedReceipt {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return typeof r.code === 'string' && typeof r.savedAt === 'string';
}

export function loadSavedReceipts(): SavedReceipt[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isSavedReceipt) : [];
  } catch {
    return [];
  }
}

export function saveReceipt(code: string): void {
  const next: SavedReceipt[] = [
    { code, savedAt: new Date().toISOString() },
    ...loadSavedReceipts().filter(r => r.code !== code),
  ].slice(0, MAX_SAVED);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable (private mode or full): the receipt is still shown on screen */
  }
}

export function clearSavedReceipts(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing to clear if storage is unavailable */
  }
}

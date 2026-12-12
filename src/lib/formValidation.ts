export const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

export function validateUsername(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (!v) return 'Username is required.';
  if (!USERNAME_PATTERN.test(v)) {
    return 'Usernames are 3–24 characters: lowercase letters, numbers, and underscores only.';
  }
  return null;
}

export function validatePassword(raw: string): string | null {
  if (!raw) return 'Password is required.';
  if (raw.length < 8) return 'Password must be at least 8 characters.';
  if (raw.length > 128) return 'Password is too long (128 characters maximum).';
  if (!/[a-zA-Z]/.test(raw) || !/[0-9]/.test(raw)) {
    return 'Password must contain at least one letter and one number.';
  }
  return null;
}

export function validateNickname(raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Please choose a nickname.';
  if (v.length > 40) return 'Nicknames are 40 characters maximum.';
  return null;
}

export function validateResetCode(raw: string): string | null {
  const v = raw.trim();
  if (!v) return 'Reset code is required.';
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v.toUpperCase())) {
    return 'Reset codes look like ABCD-1234 — 8 characters with a dash.';
  }
  return null;
}

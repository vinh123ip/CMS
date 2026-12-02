import type { ClientSession } from '../../api/types';

const SESSION_STORAGE_KEY = 'cms_pos_session_v1';

export function loadStoredSession(): ClientSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClientSession;
    if (
      !parsed ||
      typeof parsed.access_token !== 'string' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.branch_id !== 'number' ||
      (parsed.role !== 'staff' && parsed.role !== 'manager')
    ) {
      return null;
    }
    const expiresAtMs = parsed.issued_at_ms + parsed.expires_in * 1000;
    if (Date.now() >= expiresAtMs) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: ClientSession): void {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession(): void {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}
